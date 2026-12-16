import { Injectable, Logger } from '@nestjs/common';
import { execFile, spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { type DeliverableMediaMeta } from 'src/modules/delivery/deliverables/entities/delivery-deliverable.entity';
import { type HookStyleConfig } from 'src/modules/delivery/deliverables/entities/delivery-video-hook-project.entity';
import {
  DeliveryMediaProbeService,
  execMediaBinaryWithFallback,
  resolveFirstAvailableMediaBinary,
} from 'src/modules/delivery/deliverables/delivery-media-probe.service';
import {
  buildHookOverlaySvg,
  computeSafeFadeTimings,
} from 'src/modules/delivery/deliverables/delivery-video-hooks.policy';

const execFileAsync = promisify(execFile);

const MAX_RENDER_TIMEOUT_MS = 9 * 60 * 1000; // 9 minutes (fits inside 10m BullMQ lockDuration)
const MAX_PROXY_BYTES = 6 * 1024 * 1024; // 6 MiB low-RAM proxy ceiling for Gemini multimodal analysis
const OVERLAY_FADE_FPS = 25;
const HOOK_VIDEO_CRF = '18';
const HOOK_VIDEO_PRESET = 'veryfast';

type SharpFactory = (input: Buffer) => {
  png: () => { toFile: (outputPath: string) => Promise<unknown> };
};

export type HookRenderFfmpegArgsParams = {
  inputVideoPath: string;
  overlayPngPath: string;
  outputVideoPath: string;
  width: number;
  height: number;
  overlayDimensions?: { width: number; height: number } | null;
  timing: ReturnType<typeof computeSafeFadeTimings>;
  sourceMeta: DeliverableMediaMeta;
};

// Reads PNG IHDR dimensions directly so FFmpeg can skip per-frame scaling when the canvas PNG already matches video size.
export const readPngDimensions = async (
  filePath: string,
): Promise<{ width: number; height: number } | null> => {
  try {
    const handle = await fs.open(filePath, 'r');
    try {
      const header = Buffer.alloc(24);
      const { bytesRead } = await handle.read(header, 0, 24, 0);
      if (bytesRead < 24) return null;
      if (
        header[0] !== 0x89 ||
        header[1] !== 0x50 ||
        header[2] !== 0x4e ||
        header[3] !== 0x47 ||
        header.subarray(12, 16).toString('ascii') !== 'IHDR'
      ) {
        return null;
      }
      const width = header.readUInt32BE(16);
      const height = header.readUInt32BE(20);
      if (width <= 0 || height <= 0) return null;
      return { width, height };
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
};

export const buildHookRenderFfmpegArgs = (
  params: HookRenderFfmpegArgsParams,
): string[] => {
  const { width, height, timing, sourceMeta } = params;
  const needsScale =
    !params.overlayDimensions ||
    params.overlayDimensions.width !== width ||
    params.overlayDimensions.height !== height;
  const hasFade = timing.fadeIn > 0.01 || timing.fadeOut > 0.01;

  // Prepare the static PNG once before looping so FFmpeg never re-decodes or re-scales the overlay on every video frame.
  const overlayFilters: string[] = [];
  if (needsScale) {
    overlayFilters.push(`scale=${width}:${height}:flags=lanczos`);
  }
  overlayFilters.push('format=rgba');

  let overlayInputArgs: string[];
  let overlayEofAction: 'repeat' | 'pass';

  if (hasFade) {
    // Bound the fade loop to the hook window + small buffer; eof_action=pass lets frames after timing.end bypass overlay compositing.
    const overlayWindowStartSec =
      timing.start > 0.1
        ? Number(Math.max(0, timing.start - 0.08).toFixed(2))
        : 0;
    const overlayWindowEndSec = Number((timing.end + 0.12).toFixed(2));
    const windowDurationSec = Math.max(
      0.2,
      overlayWindowEndSec - overlayWindowStartSec,
    );
    const loopCount = Math.max(
      1,
      Math.ceil(windowDurationSec * OVERLAY_FADE_FPS),
    );
    const ptsExpr =
      overlayWindowStartSec > 0
        ? `N/(${OVERLAY_FADE_FPS}*TB)+${overlayWindowStartSec}/TB`
        : `N/(${OVERLAY_FADE_FPS}*TB)`;

    overlayFilters.push(
      `loop=loop=${loopCount}:size=1:start=0`,
      `setpts=${ptsExpr}`,
    );
    if (timing.fadeIn > 0.01) {
      overlayFilters.push(
        `fade=t=in:st=${timing.start}:d=${timing.fadeIn}:alpha=1`,
      );
    }
    if (timing.fadeOut > 0.01) {
      overlayFilters.push(
        `fade=t=out:st=${timing.fadeOutStart}:d=${timing.fadeOut}:alpha=1`,
      );
    }
    overlayInputArgs = [
      '-framerate',
      String(OVERLAY_FADE_FPS),
      '-i',
      params.overlayPngPath,
    ];
    overlayEofAction = 'pass';
  } else {
    overlayInputArgs = ['-i', params.overlayPngPath];
    overlayEofAction = 'repeat';
  }

  const filterComplex = `[1:v]${overlayFilters.join(',')}[ov];[0:v][ov]overlay=0:0:enable='between(t,${timing.start},${timing.end})':eof_action=${overlayEofAction}[v]`;

  const colorArgs: string[] = [];
  if (sourceMeta.colorPrimaries === 'bt709') {
    colorArgs.push('-color_primaries', 'bt709');
  }
  if (sourceMeta.colorTransfer === 'bt709') {
    colorArgs.push('-color_trc', 'bt709');
  }
  if (sourceMeta.colorSpace === 'bt709') {
    colorArgs.push('-colorspace', 'bt709');
  }

  const hasAudio = Boolean(sourceMeta.audioCodec);
  const audioCodecLower = (sourceMeta.audioCodec ?? '').toLowerCase();
  const mp4CopyableAudio = new Set(['aac', 'mp3', 'ac3', 'eac3', 'alac']);
  const audioArgs = !hasAudio
    ? ['-an']
    : mp4CopyableAudio.has(audioCodecLower)
      ? ['-map', '0:a:0?', '-c:a', 'copy']
      : ['-map', '0:a:0?', '-c:a', 'aac', '-b:a', '192k'];

  return [
    '-nostdin',
    '-hide_banner',
    '-y',
    '-loglevel',
    'error',
    '-progress',
    'pipe:1',
    '-i',
    params.inputVideoPath,
    ...overlayInputArgs,
    '-filter_complex',
    filterComplex,
    '-map',
    '[v]',
    ...audioArgs,
    '-c:v',
    'libx264',
    '-crf',
    HOOK_VIDEO_CRF,
    '-preset',
    HOOK_VIDEO_PRESET,
    '-profile:v',
    'high',
    '-pix_fmt',
    'yuv420p',
    ...colorArgs,
    '-movflags',
    '+faststart',
    params.outputVideoPath,
  ];
};

@Injectable()
export class DeliveryHookRenderAdapter {
  private readonly logger = new Logger(DeliveryHookRenderAdapter.name);

  constructor(private readonly probe: DeliveryMediaProbeService) {}

  async renderSvgOverlayToPng(params: {
    width: number;
    height: number;
    hookText: string;
    style: HookStyleConfig;
    outputPngPath: string;
  }): Promise<void> {
    const svg = buildHookOverlaySvg(
      params.width,
      params.height,
      params.hookText,
      params.style,
    );

    // Tier 1: rsvg-convert (pre-installed in production Alpine container via librsvg + font-noto)
    try {
      const svgPath = `${params.outputPngPath}.svg`;
      await fs.writeFile(svgPath, svg, 'utf8');
      try {
        await execFileAsync(
          'rsvg-convert',
          [
            '-w',
            String(Math.round(params.width)),
            '-h',
            String(Math.round(params.height)),
            '-o',
            params.outputPngPath,
            svgPath,
          ],
          { timeout: 30_000, maxBuffer: 2 * 1024 * 1024 },
        );
        const stats = await fs.stat(params.outputPngPath).catch(() => null);
        if (stats && stats.size > 0) {
          return;
        }
      } finally {
        await fs.rm(svgPath, { force: true }).catch(() => undefined);
      }
    } catch {
      // Fall through to sharp fallback (common on macOS dev environments)
    }

    // Tier 2: sharp (libvips + librsvg in Node workspace)
    try {
      // Dynamic require so production server builds don't fail if sharp isn't hoisted
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const sharp = require('sharp') as SharpFactory;
      await sharp(Buffer.from(svg, 'utf8')).png().toFile(params.outputPngPath);
      const stats = await fs.stat(params.outputPngPath).catch(() => null);
      if (stats && stats.size > 0) {
        return;
      }
    } catch (error) {
      this.logger.warn(
        `SVG->PNG fallback failed (rsvg-convert & sharp unavailable): ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    throw new Error(
      'No SVG-to-PNG renderer available on this host. Upload the canvas overlay PNG from the Text-Hook Studio or install librsvg.',
    );
  }

  async renderHookVariationVideo(params: {
    inputVideoPath: string;
    overlayPngPath: string;
    outputVideoPath: string;
    outputThumbnailPath: string;
    startSec: number;
    endSec: number;
    fadeInSec: number;
    fadeOutSec: number;
    mediaMeta?: DeliverableMediaMeta;
    onProgress?: (percent: number) => void;
  }): Promise<{
    sizeBytes: number;
    mediaMeta: DeliverableMediaMeta;
    thumbnailCreated: boolean;
  }> {
    const [sourceMeta, overlayDimensions] = await Promise.all([
      params.mediaMeta?.width && params.mediaMeta?.height
        ? Promise.resolve(params.mediaMeta)
        : this.probe.probeMedia(params.inputVideoPath),
      readPngDimensions(params.overlayPngPath),
    ]);

    const width = sourceMeta.width ?? 1080;
    const height = sourceMeta.height ?? 1920;
    const durationSec = sourceMeta.durationSec ?? 0;

    const timing = computeSafeFadeTimings({
      startSec: params.startSec,
      endSec: params.endSec,
      fadeInSec: params.fadeInSec,
      fadeOutSec: params.fadeOutSec,
      videoDurationSec: durationSec > 0 ? durationSec : undefined,
    });

    const args = buildHookRenderFfmpegArgs({
      inputVideoPath: params.inputVideoPath,
      overlayPngPath: params.overlayPngPath,
      outputVideoPath: params.outputVideoPath,
      width,
      height,
      overlayDimensions,
      timing,
      sourceMeta,
    });

    await this.runFfmpegWithProgress(args, durationSec, params.onProgress);

    const outStats = await fs.stat(params.outputVideoPath);
    if (!outStats || outStats.size <= 0) {
      throw new Error('FFmpeg produced an empty rendered video file.');
    }

    // Extract thumbnail mid-hook in parallel with output probing so managers & clients immediately see the hook on the video card
    const thumbSeekSec = Math.min(
      Math.max(timing.start + (timing.end - timing.start) * 0.45, 0.2),
      Math.max(0.2, (durationSec > 0 ? durationSec : timing.end) - 0.1),
    );
    const [outputMediaMeta, thumbnailCreated] = await Promise.all([
      this.probe.probeMedia(params.outputVideoPath),
      this.extractHookFrameThumbnail(
        params.outputVideoPath,
        params.outputThumbnailPath,
        thumbSeekSec,
      ),
    ]);

    return {
      sizeBytes: outStats.size,
      mediaMeta: outputMediaMeta,
      thumbnailCreated,
    };
  }

  private async extractHookFrameThumbnail(
    videoPath: string,
    outputJpegPath: string,
    seekSec: number,
  ): Promise<boolean> {
    try {
      await execMediaBinaryWithFallback(
        'ffmpeg',
        [
          '-nostdin',
          '-hide_banner',
          '-y',
          '-loglevel',
          'error',
          '-ss',
          seekSec.toFixed(2),
          '-i',
          videoPath,
          '-vframes',
          '1',
          '-vf',
          'scale=640:-2',
          '-q:v',
          '3',
          outputJpegPath,
        ],
        { timeout: 30_000, maxBuffer: 1024 * 1024 },
      );
      const stats = await fs.stat(outputJpegPath).catch(() => null);
      return Boolean(stats && stats.size > 0);
    } catch {
      return false;
    }
  }

  async prepareLightweightAnalysisProxy(
    inputVideoPath: string,
    outputProxyPath: string,
    options?: {
      includeAudio?: boolean;
      maxDurationSec?: number;
      maxDimension?: number;
      fps?: number;
      maxBytes?: number;
      timeoutMs?: number;
    },
  ): Promise<Buffer> {
    const includeAudio = options?.includeAudio ?? true;
    const maxDurationSec = Math.max(
      5,
      Math.min(60, Math.round(options?.maxDurationSec ?? 30)),
    );
    const maxDim = Math.max(
      240,
      Math.min(480, Math.round(options?.maxDimension ?? 360)),
    );
    const fps = Math.max(4, Math.min(15, Math.round(options?.fps ?? 10)));
    const maxBytes = Math.min(
      MAX_PROXY_BYTES,
      Math.max(512 * 1024, Math.round(options?.maxBytes ?? MAX_PROXY_BYTES)),
    );
    const timeoutMs = Math.max(
      10_000,
      Math.min(45_000, Math.round(options?.timeoutMs ?? 30_000)),
    );

    const args = [
      '-nostdin',
      '-hide_banner',
      '-y',
      '-loglevel',
      'error',
      '-threads',
      '2',
      '-t',
      String(maxDurationSec),
      '-i',
      inputVideoPath,
      '-map',
      '0:v:0',
      ...(includeAudio ? ['-map', '0:a?'] : []),
      '-vf',
      `scale=${maxDim}:${maxDim}:force_original_aspect_ratio=decrease:force_divisible_by=2,fps=${fps}`,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '30',
      '-maxrate',
      '280k',
      '-bufsize',
      '560k',
      '-pix_fmt',
      'yuv420p',
      ...(includeAudio
        ? ['-c:a', 'aac', '-ac', '1', '-ar', '22050', '-b:a', '32k']
        : ['-an']),
      '-movflags',
      '+faststart',
      '-fs',
      String(maxBytes),
      outputProxyPath,
    ];

    // Transcode a compact low-RAM proxy (360p, capped threads & bitrate) so API containers never OOM or hit gateway timeouts.
    await execMediaBinaryWithFallback('ffmpeg', args, {
      timeout: timeoutMs,
      maxBuffer: 1024 * 1024,
    });

    const stats = await fs.stat(outputProxyPath);
    if (!stats || stats.size <= 0 || stats.size > maxBytes) {
      throw new Error('Could not build bounded analysis proxy for video.');
    }
    return fs.readFile(outputProxyPath);
  }

  async extractAnalysisKeyframes(
    inputVideoPath: string,
    outputDir: string,
    options?: { maxFrames?: number; durationSec?: number | null },
  ): Promise<Array<{ label: string; bytes: Buffer; mimeType: 'image/jpeg' }>> {
    const maxFrames = Math.max(2, Math.min(8, options?.maxFrames ?? 6));
    const effectiveDuration =
      typeof options?.durationSec === 'number' &&
      Number.isFinite(options.durationSec) &&
      options.durationSec > 0.5
        ? Math.min(options.durationSec, 30)
        : 10;
    const sampleFps = Math.max(
      0.15,
      Math.min(2, Number((maxFrames / effectiveDuration).toFixed(3))),
    );
    const framePattern = path.join(outputDir, 'keyframe-%02d.jpg');

    await execMediaBinaryWithFallback(
      'ffmpeg',
      [
        '-nostdin',
        '-hide_banner',
        '-y',
        '-loglevel',
        'error',
        '-threads',
        '1',
        '-t',
        String(Math.ceil(effectiveDuration)),
        '-i',
        inputVideoPath,
        '-vf',
        `fps=${sampleFps},scale=360:360:force_original_aspect_ratio=decrease`,
        '-frames:v',
        String(maxFrames),
        '-q:v',
        '6',
        framePattern,
      ],
      { timeout: 15_000, maxBuffer: 1024 * 1024 },
    );

    const files = (await fs.readdir(outputDir))
      .filter((name) => /^keyframe-\d+\.jpg$/i.test(name))
      .sort()
      .slice(0, maxFrames);

    const frames: Array<{
      label: string;
      bytes: Buffer;
      mimeType: 'image/jpeg';
    }> = [];
    for (let i = 0; i < files.length; i += 1) {
      const fullPath = path.join(outputDir, files[i]);
      const stat = await fs.stat(fullPath).catch(() => null);
      if (!stat || stat.size <= 0 || stat.size > 350 * 1024) continue;
      const bytes = await fs.readFile(fullPath);
      const approxSec = (
        ((i + 0.5) / Math.max(1, files.length)) *
        effectiveDuration
      ).toFixed(1);
      frames.push({
        label: `frame ${i + 1}/${files.length} (~${approxSec}s)`,
        bytes,
        mimeType: 'image/jpeg',
      });
    }
    return frames;
  }

  private async runFfmpegWithProgress(
    args: string[],
    durationSec: number,
    onProgress?: (percent: number) => void,
  ): Promise<void> {
    const ffmpegBin = await resolveFirstAvailableMediaBinary('ffmpeg');
    return new Promise((resolve, reject) => {
      const child = spawn(ffmpegBin, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let stderr = '';
      let lastReported = 5;
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error('FFmpeg render timed out after 9 minutes.'));
      }, MAX_RENDER_TIMEOUT_MS);

      child.stdout.on('data', (chunk: Buffer) => {
        if (!onProgress || durationSec <= 0) return;
        const text = chunk.toString('utf8');
        const match = text.match(/out_time_us=(\d+)/);
        if (!match) return;
        const outSec = Number(match[1]) / 1_000_000;
        if (!Number.isFinite(outSec)) return;
        const pct = Math.min(
          95,
          Math.max(10, Math.round((outSec / durationSec) * 90) + 5),
        );
        if (pct >= lastReported + 10) {
          lastReported = pct;
          onProgress(pct);
        }
      });

      child.stderr.on('data', (chunk: Buffer) => {
        if (stderr.length < 4000) {
          stderr += chunk.toString('utf8');
        }
      });

      child.on('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) {
          resolve();
        } else {
          reject(
            new Error(
              `FFmpeg exited with code ${code ?? 'unknown'}: ${stderr.trim().slice(0, 400)}`,
            ),
          );
        }
      });
    });
  }
}
