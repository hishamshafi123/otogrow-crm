import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { type Request, type Response } from 'express';
import { FileTypeParser } from 'file-type';
import { mkdirSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { getWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { FileStorageDriverFactory } from 'src/engine/core-modules/file-storage/file-storage-driver.factory';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import { CustomPermissionGuard } from 'src/engine/guards/custom-permission.guard';
import { NoPermissionGuard } from 'src/engine/guards/no-permission.guard';
import { PublicEndpointGuard } from 'src/engine/guards/public-endpoint.guard';
import { RequireAccessTokenGuard } from 'src/engine/guards/require-access-token.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';
import { parseByteRangeHeader } from 'src/modules/delivery/deliverables/delivery-deliverables.policy';
import {
  STUDIO_ALLOWED_IMAGE_MIMES,
  STUDIO_ALLOWED_VIDEO_MIMES,
  STUDIO_MAX_IMAGE_UPLOAD_BYTES,
  STUDIO_MAX_VIDEO_UPLOAD_BYTES,
  verifyStudioMediaToken,
} from 'src/modules/delivery/studio/delivery-studio.policy';
import {
  DeliveryStudioFontsService,
  STUDIO_MAX_FONT_UPLOAD_BYTES,
} from 'src/modules/delivery/studio/delivery-studio-fonts.service';
import { DeliveryStudioService } from 'src/modules/delivery/studio/delivery-studio.service';

const STUDIO_UPLOAD_TMP = path.join(os.tmpdir(), 'otogrow-studio-uploads');
mkdirSync(STUDIO_UPLOAD_TMP, { recursive: true });

const detectFileMime = async (filePath: string): Promise<string | null> => {
  const handle = await fs.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(8192);
    const { bytesRead } = await handle.read(buf, 0, buf.length, 0);
    if (bytesRead <= 0) return null;
    const detected = await new FileTypeParser().fromBuffer(
      buf.subarray(0, bytesRead),
    );
    return detected?.mime ?? null;
  } finally {
    await handle.close();
  }
};

const normalizeImageMime = (mime: string | null | undefined): string => {
  const lowered = (mime ?? '').trim().toLowerCase();
  if (lowered === 'image/jpg' || lowered === 'image/pjpeg') {
    return 'image/jpeg';
  }
  return lowered;
};

type StudioUploadedFile = {
  path: string;
  originalname: string;
  mimetype: string;
  size: number;
};

@Controller('portal/delivery-studio')
@UseGuards(WorkspaceAuthGuard, RequireAccessTokenGuard, CustomPermissionGuard)
export class DeliveryStudioFilesController {
  constructor(
    private readonly studio: DeliveryStudioService,
    private readonly fonts: DeliveryStudioFontsService,
  ) {}

  @Post('reference-videos/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      dest: STUDIO_UPLOAD_TMP,
      limits: {
        fileSize: STUDIO_MAX_VIDEO_UPLOAD_BYTES,
        files: 1,
        fields: 16,
      },
    }),
  )
  async uploadReferenceVideo(
    @UploadedFile() file: StudioUploadedFile | undefined,
    @Body() body: Record<string, string | undefined>,
  ) {
    if (!file) {
      throw new BadRequestException('Attach a reference video file (MP4, MOV, or WebM).');
    }
    try {
      const detected = (await detectFileMime(file.path)) ?? file.mimetype;
      if (!STUDIO_ALLOWED_VIDEO_MIMES.has(detected)) {
        throw new BadRequestException(
          `Unsupported video format "${detected}". Upload MP4, MOV, or WebM.`,
        );
      }
      const tags = (body.tags ?? '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const parsedClientDuration = Number(body.durationSec);
      const parsedClientWidth = Number(body.width);
      const parsedClientHeight = Number(body.height);
      const parsedTrimStart =
        body.trimStartSec !== undefined && body.trimStartSec.trim() !== ''
          ? Number(body.trimStartSec)
          : undefined;
      const parsedTrimEnd =
        body.trimEndSec !== undefined && body.trimEndSec.trim() !== ''
          ? Number(body.trimEndSec)
          : undefined;

      return await this.studio.registerReferenceVideo(
        getWorkspaceAuthContext(),
        {
          companyId: body.companyId?.trim() || null,
          projectId: body.projectId?.trim() || null,
          title: body.title?.trim() || file.originalname.replace(/\.[^.]+$/, ''),
          notes: body.notes?.trim() || '',
          tags,
          tempFilePath: file.path,
          originalFileName: file.originalname,
          mimeType: detected,
          sizeBytes: file.size,
          clientDurationSec:
            Number.isFinite(parsedClientDuration) &&
            parsedClientDuration > 0 &&
            parsedClientDuration <= 600
              ? Math.round(parsedClientDuration * 100) / 100
              : undefined,
          clientWidth:
            Number.isFinite(parsedClientWidth) &&
            parsedClientWidth > 0 &&
            parsedClientWidth <= 10000
              ? Math.round(parsedClientWidth)
              : undefined,
          clientHeight:
            Number.isFinite(parsedClientHeight) &&
            parsedClientHeight > 0 &&
            parsedClientHeight <= 10000
              ? Math.round(parsedClientHeight)
              : undefined,
          trimStartSec:
            parsedTrimStart !== undefined &&
            Number.isFinite(parsedTrimStart) &&
            parsedTrimStart >= 0 &&
            parsedTrimStart <= 600
              ? Math.round(parsedTrimStart * 1000) / 1000
              : undefined,
          trimEndSec:
            parsedTrimEnd !== undefined &&
            Number.isFinite(parsedTrimEnd) &&
            parsedTrimEnd > 0 &&
            parsedTrimEnd <= 600
              ? Math.round(parsedTrimEnd * 1000) / 1000
              : undefined,
        },
      );
    } finally {
      await fs.rm(file.path, { force: true }).catch(() => undefined);
    }
  }

  @Post('videos/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      dest: STUDIO_UPLOAD_TMP,
      limits: {
        fileSize: STUDIO_MAX_VIDEO_UPLOAD_BYTES,
        files: 1,
        fields: 8,
      },
    }),
  )
  async uploadStudioVideo(
    @UploadedFile() file: StudioUploadedFile | undefined,
    @Body() body: Record<string, string | undefined>,
  ) {
    if (!file) {
      throw new BadRequestException(
        'Attach a video file (MP4, MOV, or WebM).',
      );
    }
    try {
      const detected = (await detectFileMime(file.path)) ?? file.mimetype;
      if (!STUDIO_ALLOWED_VIDEO_MIMES.has(detected)) {
        throw new BadRequestException(
          `Unsupported video format "${detected}". Upload MP4, MOV, or WebM.`,
        );
      }

      const companyId = body.companyId?.trim() || '';
      if (!companyId) {
        throw new BadRequestException(
          'Select a client before uploading a video.',
        );
      }

      const parsedClientDuration = Number(body.durationSec);
      const parsedClientWidth = Number(body.width);
      const parsedClientHeight = Number(body.height);

      return await this.studio.uploadStudioVideoAsset(
        getWorkspaceAuthContext(),
        {
          companyId,
          projectId: body.projectId?.trim() || null,
          title:
            body.title?.trim() || file.originalname.replace(/\.[^.]+$/, ''),
          tempFilePath: file.path,
          originalFileName: file.originalname,
          mimeType: detected,
          sizeBytes: file.size,
          clientDurationSec:
            Number.isFinite(parsedClientDuration) &&
            parsedClientDuration > 0 &&
            parsedClientDuration <= 600
              ? Math.round(parsedClientDuration * 100) / 100
              : undefined,
          clientWidth:
            Number.isFinite(parsedClientWidth) &&
            parsedClientWidth > 0 &&
            parsedClientWidth <= 10000
              ? Math.round(parsedClientWidth)
              : undefined,
          clientHeight:
            Number.isFinite(parsedClientHeight) &&
            parsedClientHeight > 0 &&
            parsedClientHeight <= 10000
              ? Math.round(parsedClientHeight)
              : undefined,
        },
      );
    } finally {
      await fs.rm(file.path, { force: true }).catch(() => undefined);
    }
  }

  @Post('videos/compose')
  @UseInterceptors(
    FilesInterceptor('files', 8, {
      dest: STUDIO_UPLOAD_TMP,
      limits: {
        fileSize: STUDIO_MAX_VIDEO_UPLOAD_BYTES,
        files: 8,
        fields: 12,
      },
    }),
  )
  async composeStudioVideo(
    @UploadedFiles() files: StudioUploadedFile[] | undefined,
    @Body() body: Record<string, string | undefined>,
  ) {
    const uploadedList = Array.isArray(files) ? files : [];
    try {
      const companyId = body.companyId?.trim() || '';
      if (!companyId) {
        throw new BadRequestException(
          'Select a client before saving an edited video.',
        );
      }

      if (!body.clipsJson?.trim()) {
        throw new BadRequestException('Provide clipsJson describing the cut.');
      }

      let rawClips: unknown;
      try {
        rawClips = JSON.parse(body.clipsJson);
      } catch {
        throw new BadRequestException('Invalid clipsJson payload.');
      }
      if (!Array.isArray(rawClips) || rawClips.length === 0) {
        throw new BadRequestException(
          'Add at least one clip before rendering.',
        );
      }

      const verifiedFiles: Array<{
        tempFilePath: string;
        originalFileName: string;
        mimeType: string;
        sizeBytes: number;
      }> = [];
      for (const f of uploadedList) {
        const detected = (await detectFileMime(f.path)) ?? f.mimetype;
        if (!STUDIO_ALLOWED_VIDEO_MIMES.has(detected)) {
          throw new BadRequestException(
            `Unsupported video format "${detected}" for "${f.originalname}". Upload MP4, MOV, or WebM.`,
          );
        }
        verifiedFiles.push({
          tempFilePath: f.path,
          originalFileName: f.originalname,
          mimeType: detected,
          sizeBytes: f.size,
        });
      }

      const clips = rawClips.map((item, idx) => {
        if (!item || typeof item !== 'object') {
          throw new BadRequestException(`Clip #${idx + 1} is invalid.`);
        }
        const rec = item as Record<string, unknown>;
        const sourceType: 'ASSET' | 'UPLOAD' | null =
          rec.sourceType === 'ASSET'
            ? 'ASSET'
            : rec.sourceType === 'UPLOAD'
              ? 'UPLOAD'
              : null;
        if (!sourceType) {
          throw new BadRequestException(
            `Clip #${idx + 1} must have sourceType ASSET or UPLOAD.`,
          );
        }
        const rawStart =
          typeof rec.trimStartSec === 'number'
            ? rec.trimStartSec
            : undefined;
        const rawEnd =
          typeof rec.trimEndSec === 'number' ? rec.trimEndSec : undefined;

        return {
          sourceType,
          assetId: typeof rec.assetId === 'string' ? rec.assetId.trim() : undefined,
          uploadIndex:
            typeof rec.uploadIndex === 'number' ? rec.uploadIndex : undefined,
          trimStartSec:
            rawStart !== undefined &&
            Number.isFinite(rawStart) &&
            rawStart >= 0 &&
            rawStart <= 600
              ? Math.round(rawStart * 1000) / 1000
              : undefined,
          trimEndSec:
            rawEnd !== undefined &&
            Number.isFinite(rawEnd) &&
            rawEnd > 0 &&
            rawEnd <= 600
              ? Math.round(rawEnd * 1000) / 1000
              : undefined,
          muted: Boolean(rec.muted),
        };
      });

      return await this.studio.composeStudioVideoAsset(
        getWorkspaceAuthContext(),
        {
          companyId,
          projectId: body.projectId?.trim() || null,
          title: body.title?.trim() || undefined,
          clips,
          uploadedFiles: verifiedFiles,
        },
      );
    } finally {
      await Promise.all(
        uploadedList.map((f) =>
          fs.rm(f.path, { force: true }).catch(() => undefined),
        ),
      );
    }
  }

  @Post('product-kits/:productKitId/assets/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      dest: STUDIO_UPLOAD_TMP,
      limits: {
        fileSize: STUDIO_MAX_IMAGE_UPLOAD_BYTES,
        files: 1,
        fields: 6,
      },
    }),
  )
  async uploadProductKitAsset(
    @Param('productKitId') productKitId: string,
    @UploadedFile() file: StudioUploadedFile | undefined,
    @Body() body: Record<string, string | undefined>,
  ) {
    if (!file) {
      throw new BadRequestException('Attach a product image (PNG, JPG, or WebP).');
    }
    try {
      const detected = normalizeImageMime(
        (await detectFileMime(file.path)) ?? file.mimetype,
      );
      if (!STUDIO_ALLOWED_IMAGE_MIMES.has(detected)) {
        throw new BadRequestException(
          `Unsupported image format "${detected}". Upload PNG, JPG, or WebP.`,
        );
      }
      return await this.studio.addProductKitAsset(getWorkspaceAuthContext(), {
        productKitId,
        role: body.role?.trim() || 'FRONT',
        label: body.label?.trim() || body.role?.trim() || 'Front',
        tempFilePath: file.path,
        originalFileName: file.originalname,
        mimeType: detected,
        sizeBytes: file.size,
      });
    } finally {
      await fs.rm(file.path, { force: true }).catch(() => undefined);
    }
  }

  @Post('presets/:presetId/image/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      dest: STUDIO_UPLOAD_TMP,
      limits: {
        fileSize: STUDIO_MAX_IMAGE_UPLOAD_BYTES,
        files: 1,
        fields: 4,
      },
    }),
  )
  async uploadPresetReferenceImage(
    @Param('presetId') presetId: string,
    @UploadedFile() file: StudioUploadedFile | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('Attach an image (PNG, JPG, or WebP).');
    }
    try {
      const detected = normalizeImageMime(
        (await detectFileMime(file.path)) ?? file.mimetype,
      );
      if (!STUDIO_ALLOWED_IMAGE_MIMES.has(detected)) {
        throw new BadRequestException(
          `Unsupported image format "${detected}". Upload PNG, JPG, or WebP.`,
        );
      }
      return await this.studio.setPresetReferenceImage(
        getWorkspaceAuthContext(),
        {
          presetId,
          tempFilePath: file.path,
          originalFileName: file.originalname,
          mimeType: detected,
          sizeBytes: file.size,
        },
      );
    } finally {
      await fs.rm(file.path, { force: true }).catch(() => undefined);
    }
  }

  @Post('brand-logo/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      dest: STUDIO_UPLOAD_TMP,
      limits: {
        fileSize: STUDIO_MAX_IMAGE_UPLOAD_BYTES,
        files: 1,
        fields: 4,
      },
    }),
  )
  async uploadBrandLogo(
    @UploadedFile() file: StudioUploadedFile | undefined,
    @Body() body: Record<string, string | undefined>,
  ) {
    if (!file) {
      throw new BadRequestException(
        'Attach a brand logo image (PNG, JPG, or WebP).',
      );
    }
    try {
      const companyId = body.companyId?.trim() || '';
      if (!companyId) {
        throw new BadRequestException('Select a brand before uploading a logo.');
      }
      const detected = normalizeImageMime(
        (await detectFileMime(file.path)) ?? file.mimetype,
      );
      if (!STUDIO_ALLOWED_IMAGE_MIMES.has(detected)) {
        throw new BadRequestException(
          `Unsupported image format "${detected}". Upload PNG, JPG, or WebP.`,
        );
      }
      return await this.studio.saveClientBrandLogo(getWorkspaceAuthContext(), {
        companyId,
        tempFilePath: file.path,
        originalFileName: file.originalname,
        mimeType: detected,
        sizeBytes: file.size,
      });
    } finally {
      await fs.rm(file.path, { force: true }).catch(() => undefined);
    }
  }

  @Post('fonts/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      dest: STUDIO_UPLOAD_TMP,
      limits: {
        fileSize: STUDIO_MAX_FONT_UPLOAD_BYTES,
        files: 1,
        fields: 8,
      },
    }),
  )
  async uploadCustomFont(
    @UploadedFile() file: StudioUploadedFile | undefined,
    @Body() body: Record<string, string | undefined>,
  ) {
    if (!file) {
      throw new BadRequestException(
        'Attach a font file (.ttf, .otf, .woff2, or .woff).',
      );
    }
    try {
      return await this.fonts.uploadCustomFont(getWorkspaceAuthContext(), {
        tempFilePath: file.path,
        originalFileName: file.originalname,
        sizeBytes: file.size,
        family: body.family,
        category: body.category,
        setAsDefault: body.setAsDefault === 'true',
      });
    } finally {
      await fs.rm(file.path, { force: true }).catch(() => undefined);
    }
  }
}

@Controller('delivery-studio/media')
@UseGuards(PublicEndpointGuard, NoPermissionGuard)
export class DeliveryStudioMediaController {
  constructor(
    private readonly studio: DeliveryStudioService,
    private readonly fonts: DeliveryStudioFontsService,
    private readonly storage: FileStorageDriverFactory,
    private readonly config: TwentyConfigService,
  ) {}

  @Get(':kind/:id')
  async streamMedia(
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Query('token') token: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    return this.handleStream(kind, id, undefined, token, req, res);
  }

  @Get(':kind/:id/:subId')
  async streamSubMedia(
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Param('subId') subId: string,
    @Query('token') token: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    return this.handleStream(kind, id, subId, token, req, res);
  }

  private async handleStream(
    kind: string,
    id: string,
    subId: string | undefined,
    token: string | undefined,
    req: Request,
    res: Response,
  ) {
    const secret = this.config.get('APP_SECRET') || '';
    const verified = token ? verifyStudioMediaToken(secret, token) : null;
    if (
      !verified ||
      verified.t !== kind ||
      verified.id !== id ||
      (subId && verified.subId !== subId)
    ) {
      throw new UnauthorizedException('Invalid or expired studio media token.');
    }

    const target =
      verified.t === 'studio-font'
        ? await this.fonts.resolveFontMediaTarget(verified.w, verified.id)
        : await this.studio.resolveMediaStreamTarget(
            verified.w,
            verified.t,
            verified.id,
            verified.subId,
          );
    if (!target) {
      throw new NotFoundException('Studio media file not found.');
    }

    const driver = this.storage.getCurrentDriver();
    const rangeHeader = req.headers.range;
    const parsedRange =
      rangeHeader && target.sizeBytes > 0
        ? parseByteRangeHeader(rangeHeader, target.sizeBytes)
        : null;

    res.setHeader('Content-Type', target.mimeType);
    res.setHeader(
      'Cache-Control',
      verified.t === 'studio-font'
        ? 'public, max-age=31536000, immutable'
        : 'private, max-age=3600',
    );
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (verified.t === 'studio-font') {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }

    if (parsedRange === 'INVALID') {
      res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
      res.setHeader('Content-Range', `bytes */${target.sizeBytes}`);
      res.end();
      return;
    }

    if (parsedRange && typeof driver.readFileRange === 'function') {
      res.status(HttpStatus.PARTIAL_CONTENT);
      res.setHeader(
        'Content-Range',
        `bytes ${parsedRange.start}-${parsedRange.end}/${target.sizeBytes}`,
      );
      res.setHeader(
        'Content-Length',
        String(parsedRange.end - parsedRange.start + 1),
      );
      const stream = await driver.readFileRange({
        filePath: target.storageKey,
        start: parsedRange.start,
        end: parsedRange.end,
      });
      await pipeline(stream, res);
      return;
    }

    if (target.sizeBytes > 0) {
      res.setHeader('Content-Length', String(target.sizeBytes));
    }
    const stream = await driver.readFile({ filePath: target.storageKey });
    await pipeline(stream, res);
  }
}
