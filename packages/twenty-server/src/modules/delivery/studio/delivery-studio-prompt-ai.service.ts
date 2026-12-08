import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { generateText } from 'ai';
import axios from 'axios';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import {
  AiModelRegistryService,
  type RegisteredAiModel,
} from 'src/engine/metadata-modules/ai/ai-models/services/ai-model-registry.service';
import { DeliveryHookRenderAdapter } from 'src/modules/delivery/deliverables/delivery-hook-render.adapter';
import {
  buildCastAssignmentLines,
  describeProductGroup,
  joinWithAnd,
  productGroupTokens,
  stripUrls,
  type StudioVideoCastMember,
  type StudioVideoProductGroup,
} from 'src/modules/delivery/studio/delivery-studio-video-cast';

const MAX_INLINE_IMAGE_BYTES = 4 * 1024 * 1024;
const IMAGE_DOWNSCALE_THRESHOLD_BYTES = 900 * 1024;
const MAX_DIRECT_VIDEO_FALLBACK_BYTES = 4 * 1024 * 1024;
const MAX_VIDEO_PROXY_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_INLINE_BYTES = 7 * 1024 * 1024;

type SharpPipeline = {
  rotate: () => SharpPipeline;
  resize: (opts: {
    width: number;
    height: number;
    fit: 'inside';
    withoutEnlargement: boolean;
  }) => SharpPipeline;
  jpeg: (opts: { quality: number; mozjpeg?: boolean }) => SharpPipeline;
  toBuffer: () => Promise<Buffer>;
};
type SharpFactory = (input: Buffer) => SharpPipeline;

const compactImageForGemini = async (
  bytes: Buffer,
  mimeType: string,
): Promise<{ bytes: Buffer; mimeType: string }> => {
  if (bytes.length <= IMAGE_DOWNSCALE_THRESHOLD_BYTES) {
    return { bytes, mimeType };
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sharp = require('sharp') as SharpFactory;
    const resized = await sharp(bytes)
      .rotate()
      .resize({
        width: 1536,
        height: 1536,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: 88 })
      .toBuffer();
    if (resized.length > 0 && resized.length < bytes.length) {
      return { bytes: resized, mimeType: 'image/jpeg' };
    }
  } catch {
    // Fall back to original image bytes when sharp is unavailable
  }
  return { bytes, mimeType };
};

export type StudioPromptImageInput = {
  token: string;
  role: 'CHARACTER_SHEET' | 'PRODUCT' | 'AVATAR' | 'ENVIRONMENT' | 'BRAND_LOGO';
  label: string;
  mimeType: string;
  bytes?: Buffer;
  cachedAnalysis?: string | null;
};

export type StudioPromptVideoInput = {
  token: string;
  label: string;
  mimeType: string;
  durationSec?: number | null;
  filePath?: string;
  bytes?: Buffer;
  cachedAnalysis?: string | null;
};

export type StudioVideoAnalysisResult = {
  analysisText: string;
  modelId: string;
  mode: 'VIDEO' | 'KEYFRAMES';
};

export type StudioGeneratedVideoPromptResult = {
  prompt: string;
  source: 'GEMINI' | 'FALLBACK';
  modelId: string | null;
  summary: string;
  newImageAnalyses?: Record<string, string>;
  videoAnalysisUsedCache?: boolean;
  newlyAnalyzedImagesCount?: number;
  cachedImagesCount?: number;
};

export type StudioRefinedVideoPromptResult = {
  prompt: string;
  source: 'GEMINI' | 'FALLBACK';
  modelId: string | null;
  summary: string;
};

export type StudioGeminiModelOption = {
  id: string;
  label: string;
  badge?: string;
};

export const CURATED_GEMINI_PROMPT_MODELS: StudioGeminiModelOption[] = [
  {
    id: 'gemini-flash-latest',
    label: 'Gemini Flash Latest',
    badge: 'Auto-Latest',
  },
  {
    id: 'gemini-3.1-pro-preview',
    label: 'Gemini 3.1 Pro Preview',
    badge: 'Pro',
  },
  {
    id: 'gemini-3-flash-preview',
    label: 'Gemini 3 Flash Preview',
    badge: 'Fast',
  },
  {
    id: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro',
    badge: 'Pro',
  },
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    badge: 'Balanced',
  },
  {
    id: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash-Lite',
    badge: 'Lite',
  },
];

export const normalizeGeminiModelId = (raw?: string | null): string | null => {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const cleaned = trimmed
    .replace(/^models\//i, '')
    .replace(/^google\//i, '')
    .trim();
  return cleaned.length > 0 ? cleaned : null;
};

export type StudioGeminiStatus = {
  configured: boolean;
  modelId: string | null;
  source: 'STUDIO_KEY' | 'ADMIN_CONFIG' | 'ENV' | null;
};

export type StudioFallbackVideoPromptParams = {
  usesAtMentionTokens: boolean;
  characterToken: string | null;
  productTokens: Array<{ token: string; label: string; view?: string | null }>;
  videoToken: string;
  productName: string;
  productNotes?: string;
  environmentPrompt?: string;
  brandNotes?: string;
  customNotes?: string;
  productGroups?: StudioVideoProductGroup[];
  cast?: StudioVideoCastMember[];
};

const buildExtraNotes = (params: StudioFallbackVideoPromptParams): string =>
  [params.productNotes, params.brandNotes, params.customNotes]
    .map((note) => stripUrls(note ?? ''))
    .filter(Boolean)
    .join(' ');

const GRAPHIC_LOCK =
  'Do not center, shrink, or mirror any graphic, and do not redraw, move, or resize any design.';

const buildCastVideoPrompt = (
  params: StudioFallbackVideoPromptParams & { cast: StudioVideoCastMember[] },
): string => {
  const vidTok = params.videoToken;
  const products = params.productGroups ?? [];
  const cast = params.cast;
  const avatars = cast.filter((member) => member.source === 'AVATAR');
  const sheets = cast.filter((member) => member.source === 'CHARACTER_SHEET');
  const count = cast.length;
  const people = count === 1 ? '1 person' : `exactly ${count} people`;

  const declarations = [
    ...products.map(describeProductGroup),
    ...cast.map(
      (member, index) =>
        `${member.token} is Person ${index + 1} (${member.name})${member.source === 'CHARACTER_SHEET' ? ', shown in a character sheet' : ''}.`,
    ),
    `${vidTok} is the reference video.`,
  ].join(' ');

  const identityRule =
    avatars.length > 0
      ? `Use ${joinWithAnd(avatars.map((member) => member.token))} only for each person's face, hair, skin tone, and build. Ignore the clothes they wear in those photos; never copy those garments or prints.`
      : '';
  const sheetRule =
    sheets.length > 0
      ? `Match the face, hair, skin tone, and build of ${joinWithAnd(sheets.map((member) => member.token))} exactly.`
      : '';

  const staging =
    count === 1
      ? `Replace the original person in ${vidTok} with Person 1 in every shot.`
      : `Replace the original person or people in ${vidTok} with ${people}: ${joinWithAnd(cast.map((_, index) => `Person ${index + 1}`))}. In every shot of ${vidTok} that shows one person, show exactly one cast member, taking turns in order at each cut (${cast.map((_, index) => `Person ${index + 1}`).join(', then ')}, then repeat), so every person gets similar screen time. In shots that show several people, replace them from left to right with Person 1, Person 2, and so on. Each person keeps the same face and the same full outfit in every shot they appear in.`;

  const originalPersonRule = `The original person from ${vidTok} must never appear in any frame, including wide, full-body, and back-facing shots; every shot shows a cast member instead. Do not copy any clothing, skirt, trousers, shoes, bag, jewelry, or accessories from the original person in ${vidTok}.`;

  const productRules =
    products.length > 1
      ? `These are ${products.length} separate garments. Never merge, swap, blend, or mix their colors, fabrics, or prints, and never put one garment's graphic on another. Keep each garment's color, fabric texture, fit, drape, and every graphic or logo exactly as in its own images and in the same position. ${GRAPHIC_LOCK}`
      : products.length === 1
        ? `Keep the garment's color, fabric texture, fit, drape, and every graphic or logo exactly as in ${productGroupTokens(products[0])} and in the same position. ${GRAPHIC_LOCK}`
        : '';

  const envLine = params.environmentPrompt?.trim()
    ? `Change the environment from the original setting in ${vidTok} to: ${params.environmentPrompt.trim()}. Keep the background sharp.`
    : `Keep the exact environment, background, camera lighting, and color grade from ${vidTok}, keeping the background sharp and natural.`;

  const extraNotes = buildExtraNotes(params);

  return [
    declarations,
    `Follow the shot order, cuts and timing, framing, camera moves, and transitions of ${vidTok}, with natural poses and movement like the original. ${staging}`,
    originalPersonRule,
    [identityRule, sheetRule].filter(Boolean).join(' '),
    buildCastAssignmentLines({ cast, products }).join('\n'),
    productRules,
    `${envLine} Keep every garment and print in its true colors with realistic fabric folds, motion physics, and shadows matching the scene.${extraNotes ? ` ${extraNotes}` : ''}`,
    `No captions or on-screen text in any frame. Do not show the original garment design or original logos from ${vidTok} anywhere in the output video.`,
  ]
    .filter((paragraph) => paragraph.trim().length > 0)
    .join('\n\n');
};

const buildMultiProductVideoPrompt = (
  params: StudioFallbackVideoPromptParams & {
    productGroups: StudioVideoProductGroup[];
  },
): string => {
  const vidTok = params.videoToken;
  const charTok = params.characterToken;
  const products = params.productGroups;
  const sequence = products
    .map((group) => `the ${group.name} (${productGroupTokens(group)})`)
    .join(', then ');

  const declarations = [
    ...(charTok ? [`${charTok} is the character sheet of the model.`] : []),
    ...products.map(describeProductGroup),
    `${vidTok} is the reference video.`,
  ].join(' ');

  const subject = charTok
    ? `Replace the original person in ${vidTok} with the model from ${charTok}. Match their face, hair, skin tone, and build exactly across every shot.`
    : `Keep the person, framing, and natural motion from ${vidTok}.`;

  const envLine = params.environmentPrompt?.trim()
    ? `Change the environment from the original setting in ${vidTok} to: ${params.environmentPrompt.trim()}. Keep the background sharp.`
    : `Keep the exact environment, background, camera lighting, and color grade from ${vidTok}, keeping the background sharp and natural.`;

  const extraNotes = buildExtraNotes(params);

  return [
    declarations,
    `Recreate ${vidTok} exactly: the same shots, the same cuts and timing, the same camera moves, the same transitions, and the same poses. ${subject}`,
    `Showcase all ${products.length} products, one at a time: the person wears ${sequence}, switching garments at the existing cuts so each product gets a similar amount of screen time. These are ${products.length} separate garments. Never merge, swap, blend, or mix their colors, fabrics, or prints, and never put one garment's graphic on another.`,
    `Keep each garment's color, fabric texture, fit, drape, and every graphic or logo exactly as in its own images and in the same position. ${GRAPHIC_LOCK}`,
    `${envLine} Keep every garment and print in its true colors with realistic fabric folds, motion physics, and shadows matching the scene.${extraNotes ? ` ${extraNotes}` : ''}`,
    `No captions or on-screen text in any frame. Do not show the original garment design or original logos from ${vidTok} anywhere in the output video.`,
  ].join('\n\n');
};

export const buildStructuredFallbackVideoPrompt = (
  params: StudioFallbackVideoPromptParams,
): string => {
  if (params.cast && params.cast.length > 0) {
    return buildCastVideoPrompt({ ...params, cast: params.cast });
  }
  if (params.productGroups && params.productGroups.length > 1) {
    return buildMultiProductVideoPrompt({
      ...params,
      productGroups: params.productGroups,
    });
  }

  const hasCharacter = Boolean(params.characterToken);
  const charTok = params.characterToken;
  const vidTok = params.videoToken;

  const assetDeclarations: string[] = [];
  if (charTok) {
    assetDeclarations.push(
      `${charTok} is the character sheet of the model wearing the full outfit.`,
    );
  }
  const hasBackPhoto = params.productTokens.some(
    (p) => /back/i.test(p.label) || /back/i.test(p.view ?? ''),
  );
  for (const prod of params.productTokens) {
    const meaningfulLabel = /^(product\s+)?image\s*\d+$/i.test(
      prod.label.trim(),
    )
      ? ''
      : prod.label.trim();
    const description =
      [prod.view, meaningfulLabel].filter(Boolean).join(' ') ||
      'product reference';
    assetDeclarations.push(
      `${prod.token} is the ${description} of "${params.productName}".`,
    );
  }
  if (params.productTokens.length > 0 && !hasBackPhoto) {
    assetDeclarations.push(
      hasCharacter
        ? 'No back print is shown in the product references; keep the back of the garment plain and blank unless shown in the character sheet.'
        : 'No back print is shown in the product references; keep the back of the garment plain and blank.',
    );
  }
  assetDeclarations.push(`${vidTok} is the reference video.`);

  const prodRefText =
    params.productTokens.length > 0
      ? params.productTokens.map((p) => p.token).join(' and ')
      : (charTok ?? (params.usesAtMentionTokens ? '@image1' : 'Image 1'));

  const extraNotes = buildExtraNotes(params);

  if (!hasCharacter) {
    const envLine = params.environmentPrompt?.trim()
      ? `Change the environment from the original setting in ${vidTok} to: ${params.environmentPrompt.trim()}. Remove original background clutter and keep the background sharp.`
      : `Keep the exact environment, background, camera lighting, and color grade from ${vidTok}, keeping the background sharp and natural.`;

    return [
      assetDeclarations.join(' '),
      `Recreate ${vidTok} exactly: the same shots, the same cuts and timing, the same camera moves, the same transitions, and the same subject poses and actions.`,
      `Keep the person, framing, and natural motion from ${vidTok}, but completely replace the featured garment/product in ${vidTok} with the exact ${params.productName} shown in ${prodRefText}.`,
      `Keep the garment color, fabric texture, fit, drape, neckline/silhouette, and graphic/logo placement 100% identical to ${prodRefText}. Do not center, shrink, or mirror the graphic, and do not redraw, move, or resize the design.`,
      envLine,
      `Keep the ${params.productName} and its print in their true colors with realistic fabric folds, motion physics, and shadows matching the scene.${extraNotes ? ` ${extraNotes}` : ''}`,
      `No captions or on-screen text in any frame. Do not show the original garment design or original logos from ${vidTok} anywhere in the output video. Remake ${vidTok} seamlessly with the exact ${params.productName} from ${prodRefText} while keeping the edit, shots, timing, and motion identical.`,
    ].join('\n\n');
  }

  const envLine = params.environmentPrompt?.trim()
    ? `Change the environment from the original setting in ${vidTok} to: ${params.environmentPrompt.trim()}. Remove original background clutter and keep the background sharp.`
    : `Change the environment from the original setting in ${vidTok} to match the exact environment shown in ${charTok}. Keep the background sharp.`;

  return [
    assetDeclarations.join(' '),
    `Recreate ${vidTok} exactly: the same shots, the same cuts and timing, the same camera moves, the same transitions, and the same poses.`,
    `Replace the original person in ${vidTok} with the model from ${charTok}. Match their face, hair, skin tone, and build exactly across every shot.`,
    `They wear the exact outfit from ${charTok} in every shot, featuring the exact ${params.productName} from ${prodRefText}. Keep the garment color, fit, drape, and graphic placement 100% identical to ${prodRefText}. Do not center, shrink, or mirror the graphic, and do not redraw, move, or resize the design.`,
    envLine,
    `Match the color tone and lighting to ${charTok} and the target environment while keeping the garment and print in their true colors. The background stays sharp.${extraNotes ? ` ${extraNotes}` : ''}`,
    `No captions or on-screen text in any frame. Do not show the original garment design or the original person from ${vidTok} in the output video. Remake the exact same reference video with the inputted model, garment, environment, and color tone while keeping the edit, shots, timing, and poses identical.`,
  ].join('\n\n');
};

@Injectable()
export class DeliveryStudioPromptAiService {
  private readonly logger = new Logger(DeliveryStudioPromptAiService.name);
  private readonly modelListCache = new Map<
    string,
    { expiresAt: number; models: StudioGeminiModelOption[] }
  >();

  constructor(
    private readonly modelRegistry: AiModelRegistryService,
    private readonly renderAdapter: DeliveryHookRenderAdapter,
    @Optional() private readonly twentyConfig?: TwentyConfigService,
  ) {}

  private resolveGeminiApiKey(overrideApiKey?: string | null): {
    apiKey: string;
    source: 'STUDIO_KEY' | 'ADMIN_CONFIG' | 'ENV';
  } | null {
    const cleanOverride = overrideApiKey?.trim();
    if (cleanOverride && cleanOverride !== '__configured__') {
      return { apiKey: cleanOverride, source: 'STUDIO_KEY' };
    }

    let configGoogleKey = '';
    try {
      configGoogleKey =
        (this.twentyConfig?.get('GOOGLE_API_KEY') as string | undefined)
          ?.trim() ?? '';
    } catch {
      configGoogleKey = '';
    }
    if (configGoogleKey) {
      return { apiKey: configGoogleKey, source: 'ADMIN_CONFIG' };
    }

    const envKey =
      process.env.GOOGLE_API_KEY?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
    if (envKey) {
      return { apiKey: envKey, source: 'ENV' };
    }

    return null;
  }

  private pickGeminiModel(
    overrideApiKey?: string | null,
    preferredModelId?: string | null,
  ): {
    model: RegisteredAiModel['model'];
    modelId: string;
    source: 'STUDIO_KEY' | 'ADMIN_CONFIG' | 'ENV';
  } | null {
    const preferred = normalizeGeminiModelId(preferredModelId);
    const cleanOverride = overrideApiKey?.trim();
    if (cleanOverride) {
      const google = createGoogleGenerativeAI({ apiKey: cleanOverride });
      const modelId = preferred ?? 'gemini-2.5-flash';
      return { model: google(modelId), modelId, source: 'STUDIO_KEY' };
    }

    try {
      const models = this.modelRegistry.getAdminFilteredModels();
      const googleModels = models.filter(
        (m) => m.sdkPackage === '@ai-sdk/google',
      );
      if (googleModels.length > 0) {
        if (preferred) {
          const exact = googleModels.find(
            (m) => normalizeGeminiModelId(m.modelId) === preferred,
          );
          if (exact) {
            return {
              model: exact.model,
              modelId: normalizeGeminiModelId(exact.modelId) ?? exact.modelId,
              source: 'ADMIN_CONFIG',
            };
          }
          // Fall through to direct API key check so newly-released or custom Gemini model IDs still work
        } else {
          const picked =
            googleModels.find((m) => /gemini-2\.5-flash/i.test(m.modelId)) ??
            googleModels.find((m) => /gemini-flash-latest/i.test(m.modelId)) ??
            googleModels.find((m) => /gemini-3-flash/i.test(m.modelId)) ??
            googleModels.find((m) => /gemini-2\.5-pro/i.test(m.modelId)) ??
            googleModels.find((m) => /flash|pro/i.test(m.modelId)) ??
            googleModels[0];
          if (picked) {
            return {
              model: picked.model,
              modelId: normalizeGeminiModelId(picked.modelId) ?? picked.modelId,
              source: 'ADMIN_CONFIG',
            };
          }
        }
      }
    } catch {
      // Fall through to direct API key check
    }

    const resolvedKey = this.resolveGeminiApiKey(null);
    if (resolvedKey) {
      const google = createGoogleGenerativeAI({ apiKey: resolvedKey.apiKey });
      const modelId = preferred ?? 'gemini-2.5-flash';
      return { model: google(modelId), modelId, source: resolvedKey.source };
    }

    // If preferred wasn't in registry and no direct key was readable, fall back to first registry Google model
    if (preferred) {
      try {
        const models = this.modelRegistry.getAdminFilteredModels();
        const fallback = models.find((m) => m.sdkPackage === '@ai-sdk/google');
        if (fallback) {
          return {
            model: fallback.model,
            modelId:
              normalizeGeminiModelId(fallback.modelId) ?? fallback.modelId,
            source: 'ADMIN_CONFIG',
          };
        }
      } catch {
        // ignore
      }
    }

    return null;
  }

  getGeminiStatus(
    overrideApiKey?: string | null,
    preferredModelId?: string | null,
  ): StudioGeminiStatus {
    const picked = this.pickGeminiModel(overrideApiKey, preferredModelId);
    if (!picked) {
      return { configured: false, modelId: null, source: null };
    }
    return {
      configured: true,
      modelId: picked.modelId,
      source: picked.source,
    };
  }

  async listAvailableGeminiModels(
    overrideApiKey?: string | null,
  ): Promise<StudioGeminiModelOption[]> {
    const resolved = this.resolveGeminiApiKey(overrideApiKey);
    const cacheKey = resolved
      ? `${resolved.source}:${resolved.apiKey.slice(-6)}`
      : 'no-key';
    const cached = this.modelListCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.models;
    }

    const byId = new Map<string, StudioGeminiModelOption>();
    for (const item of CURATED_GEMINI_PROMPT_MODELS) {
      byId.set(item.id, item);
    }

    const isEligiblePromptModel = (id: string): boolean => {
      if (!/^gemini-/i.test(id)) return false;
      if (
        /(embedding|imagen|veo|aqa|tts|audio|image|live|robotics|computer-use|deep-research|customtools|bisect|001$|exp-)/i.test(
          id,
        )
      ) {
        return false;
      }
      return true;
    };

    try {
      const registryModels = this.modelRegistry.getAdminFilteredModels();
      for (const m of registryModels) {
        if (m.sdkPackage !== '@ai-sdk/google') continue;
        const cleanId = normalizeGeminiModelId(m.modelId);
        if (!cleanId || !isEligiblePromptModel(cleanId) || byId.has(cleanId)) {
          continue;
        }
        byId.set(cleanId, {
          id: cleanId,
          label: cleanId
            .replace(/^gemini-/i, 'Gemini ')
            .replace(/-/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase()),
          badge: /latest/i.test(cleanId)
            ? 'Auto-Latest'
            : /pro/i.test(cleanId)
              ? 'Pro'
              : /lite/i.test(cleanId)
                ? 'Lite'
                : 'Fast',
        });
      }
    } catch {
      // ignore registry errors
    }

    if (resolved?.apiKey) {
      try {
        const res = await axios.get<{
          models?: Array<{
            name?: string;
            displayName?: string;
            supportedGenerationMethods?: string[];
          }>;
        }>('https://generativelanguage.googleapis.com/v1beta/models', {
          params: { key: resolved.apiKey, pageSize: 100 },
          timeout: 3_500,
        });
        for (const entry of res.data?.models ?? []) {
          const methods = entry.supportedGenerationMethods ?? [];
          if (!methods.includes('generateContent')) continue;
          const cleanId = normalizeGeminiModelId(entry.name);
          if (!cleanId || !isEligiblePromptModel(cleanId)) continue;
          const existing = byId.get(cleanId);
          byId.set(cleanId, {
            id: cleanId,
            label:
              existing?.label ||
              entry.displayName?.trim() ||
              cleanId
                .replace(/^gemini-/i, 'Gemini ')
                .replace(/-/g, ' ')
                .replace(/\b\w/g, (c) => c.toUpperCase()),
            badge:
              existing?.badge ??
              (/latest/i.test(cleanId)
                ? 'Auto-Latest'
                : /pro/i.test(cleanId)
                  ? 'Pro'
                  : /lite/i.test(cleanId)
                    ? 'Lite'
                    : 'Live'),
          });
        }
      } catch {
        // Best-effort live discovery; silently fall back to curated + registry models
      }
    }

    const scoreModel = (id: string): number => {
      if (id === 'gemini-flash-latest') return 10_000;
      if (id === 'gemini-pro-latest') return 9_900;
      if (id === 'gemini-flash-lite-latest') return 9_800;
      const versionMatch = /^gemini-(\d+)(?:\.(\d+))?/i.exec(id);
      const major = versionMatch ? Number(versionMatch[1]) : 0;
      const minor = versionMatch && versionMatch[2] ? Number(versionMatch[2]) : 0;
      const tier = /pro/i.test(id) ? 30 : /lite/i.test(id) ? 10 : 20;
      const stabilityBonus = /preview|exp/i.test(id) ? 0 : 5;
      return major * 1000 + minor * 100 + tier + stabilityBonus;
    };

    const sorted = Array.from(byId.values()).sort(
      (a, b) => scoreModel(b.id) - scoreModel(a.id) || a.id.localeCompare(b.id),
    );

    this.modelListCache.set(cacheKey, {
      expiresAt: Date.now() + 15 * 60 * 1000,
      models: sorted,
    });
    return sorted;
  }

  async testGeminiApiKey(
    apiKey: string,
    preferredModelId?: string | null,
  ): Promise<{ ok: boolean; message: string }> {
    const clean = apiKey.trim();
    if (!clean) {
      return { ok: false, message: 'Enter a Google Gemini API key first.' };
    }
    const targetModel = normalizeGeminiModelId(preferredModelId) ?? 'gemini-2.5-flash';
    try {
      const res = await axios.get<{
        models?: Array<{ name?: string }>;
      }>('https://generativelanguage.googleapis.com/v1beta/models', {
        params: { key: clean, pageSize: 5 },
        timeout: 12_000,
      });
      const count = res.data?.models?.length ?? 0;
      return {
        ok: true,
        message: `Connected to Google Gemini API (${count > 0 ? `${targetModel} ready` : 'verified'}).`,
      };
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const msg =
          (error.response?.data as { error?: { message?: string } } | undefined)
            ?.error?.message || error.message;
        return {
          ok: false,
          message: `Gemini API rejected key${status ? ` (HTTP ${status})` : ''}: ${msg}`,
        };
      }
      return {
        ok: false,
        message: `Gemini API check failed: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  async analyzeReferenceVideo(params: {
    label: string;
    mimeType: string;
    durationSec?: number | null;
    filePath?: string;
    bytes?: Buffer;
    overrideApiKey?: string | null;
    preferredModelId?: string | null;
  }): Promise<StudioVideoAnalysisResult | null> {
    const gemini = this.pickGeminiModel(
      params.overrideApiKey,
      params.preferredModelId,
    );
    if (!gemini) {
      return null;
    }

    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), 'otogrow-studio-vid-analyze-'),
    );
    try {
      const rawExt =
        params.mimeType === 'video/quicktime'
          ? 'mov'
          : params.mimeType === 'video/webm'
            ? 'webm'
            : 'mp4';
      let rawVideoPath = params.filePath ?? '';
      if (!rawVideoPath) {
        if (!params.bytes || params.bytes.length === 0) {
          return null;
        }
        rawVideoPath = path.join(tempDir, `ref.${rawExt}`);
        await fs.writeFile(rawVideoPath, params.bytes);
      }

      const proxyPath = path.join(tempDir, 'proxy.mp4');
      let videoBytesForGemini: Buffer | null = null;
      let videoMimeForGemini = 'video/mp4';
      let fallbackKeyframes: Array<{
        label: string;
        bytes: Buffer;
        mimeType: 'image/jpeg';
      }> = [];

      try {
        videoBytesForGemini =
          await this.renderAdapter.prepareLightweightAnalysisProxy(
            rawVideoPath,
            proxyPath,
            {
              includeAudio: false,
              maxDurationSec: 25,
              maxDimension: 360,
              fps: 8,
              maxBytes: MAX_VIDEO_PROXY_BYTES,
              timeoutMs: 25_000,
            },
          );
      } catch (proxyError) {
        this.logger.warn(
          `Video proxy transcode failed during reference video analysis; checking lightweight fallback: ${proxyError instanceof Error ? proxyError.message : String(proxyError)}`,
        );
        const rawStat = await fs.stat(rawVideoPath).catch(() => null);
        if (
          rawStat &&
          rawStat.size > 0 &&
          rawStat.size <= MAX_DIRECT_VIDEO_FALLBACK_BYTES
        ) {
          videoBytesForGemini = await fs.readFile(rawVideoPath);
          videoMimeForGemini = params.mimeType || 'video/mp4';
        } else {
          try {
            const keyframesDir = path.join(tempDir, 'keyframes');
            await fs.mkdir(keyframesDir, { recursive: true });
            fallbackKeyframes =
              await this.renderAdapter.extractAnalysisKeyframes(
                rawVideoPath,
                keyframesDir,
                {
                  maxFrames: 6,
                  durationSec: params.durationSec,
                },
              );
          } catch (keyframeError) {
            this.logger.warn(
              `Keyframe extraction fallback also failed: ${keyframeError instanceof Error ? keyframeError.message : String(keyframeError)}`,
            );
          }
        }
      }

      if (!videoBytesForGemini && fallbackKeyframes.length === 0) {
        return null;
      }

      const contentParts: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; image: Buffer; mediaType?: string }
        | { type: 'file'; data: Buffer; mediaType: string }
      > = [];

      if (videoBytesForGemini) {
        contentParts.push({
          type: 'text',
          text: `Reference video "${params.label}" (Duration: ${params.durationSec ? `${params.durationSec.toFixed(1)}s` : 'unknown'}):`,
        });
        contentParts.push({
          type: 'file',
          data: videoBytesForGemini,
          mediaType: videoMimeForGemini,
        });
      } else {
        contentParts.push({
          type: 'text',
          text: `Reference video "${params.label}" (Duration: ${params.durationSec ? `${params.durationSec.toFixed(1)}s` : 'unknown'} — ${fallbackKeyframes.length} sequential keyframes):`,
        });
        for (const frame of fallbackKeyframes) {
          contentParts.push({
            type: 'text',
            text: frame.label,
          });
          contentParts.push({
            type: 'image',
            image: frame.bytes,
            mediaType: frame.mimeType,
          });
        }
      }

      contentParts.push({
        type: 'text',
        text: [
          'Analyze this reference video thoroughly so it can be stored in our library and reused to generate exact reference-to-video remake prompts with any new model or product.',
          'Provide a crisp, structured visual breakdown with these exact sections:',
          '1. SHOTS & TIMING: Every shot/cut in order with approximate timestamps, framing (wide/medium/close-up), and transitions.',
          '2. CAMERA MOTION: Exact camera movement (handheld walk-back, slow push-in, whip pan, static tripod, orbit, low angle, etc.) and pacing.',
          '3. SUBJECT & POSES: Who is in the video (e.g., young woman / man), exact actions, body language, hand movements, head turns, and any accessories or handheld props (e.g., sunglasses, phone, fan, bag) that should be kept or removed.',
          '4. ORIGINAL GARMENT / PRODUCT TO REPLACE: Exact clothing/product currently shown in the video (colors, graphics, logos) so downstream prompts can forbid leaking it.',
          '5. ENVIRONMENT & BACKGROUND: Setting, surfaces, architecture, clutter, graffiti, vehicles, people in background.',
          '6. LIGHTING & COLOR GRADE: Daylight/overcast/golden hour/studio, shadows, contrast, color tone, depth of field, and whether any on-screen captions/text appear.',
          '',
          'Keep it concise, concrete, and purely factual (160-260 words). Plain text only.',
        ].join('\n'),
      });

      const response = await generateText({
        model: gemini.model,
        system:
          'You are a precision video cinematography analyst for an AI fashion & ecommerce video studio. Write factual, reusable visual analyses of reference videos.',
        messages: [
          {
            role: 'user',
            content: contentParts,
          },
        ],
        maxOutputTokens: 700,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(35_000),
      });

      const analysisText = response.text.trim();
      if (analysisText.length < 40) {
        return null;
      }

      return {
        analysisText,
        modelId: gemini.modelId,
        mode: videoBytesForGemini ? 'VIDEO' : 'KEYFRAMES',
      };
    } catch (error) {
      this.logger.warn(
        `Reference video analysis failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    } finally {
      await fs
        .rm(tempDir, { recursive: true, force: true })
        .catch(() => undefined);
    }
  }

  private parsePromptAndImageAnalyses(
    rawText: string,
    expectedTokens: string[],
  ): { prompt: string; imageAnalyses: Record<string, string> } {
    const cleaned = rawText
      .trim()
      .replace(/^```(?:text|markdown)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();

    const promptMarkerMatch = cleaned.match(/===\s*PROMPT\s*===/i);
    if (!promptMarkerMatch || promptMarkerMatch.index === undefined) {
      return { prompt: cleaned, imageAnalyses: {} };
    }

    const headerPart = cleaned.slice(0, promptMarkerMatch.index).trim();
    const promptPart = cleaned
      .slice(promptMarkerMatch.index + promptMarkerMatch[0].length)
      .trim();

    const imageAnalyses: Record<string, string> = {};
    const analysisSection = headerPart.replace(
      /^[\s\S]*?===\s*IMAGE_ANALYSIS\s*===/i,
      '',
    );

    const tokenLookup = new Map<string, string>();
    for (const tok of expectedTokens) {
      tokenLookup.set(tok.toLowerCase().replace(/\s+/g, ''), tok);
    }

    for (const rawLine of analysisSection.split('\n')) {
      const line = rawLine.replace(/^\s*[-*•]\s*/, '').trim();
      if (!line) continue;
      const match = line.match(/^(@?image\s*\d+)\s*[:\-–—]\s*(.+)$/i);
      if (!match) continue;
      const normalizedKey = match[1].toLowerCase().replace(/\s+/g, '');
      const canonicalToken =
        tokenLookup.get(normalizedKey) ??
        tokenLookup.get(
          normalizedKey.startsWith('@')
            ? normalizedKey.slice(1)
            : `@${normalizedKey}`,
        );
      const description = match[2].trim();
      if (canonicalToken && description.length >= 12) {
        imageAnalyses[canonicalToken] = description.slice(0, 900);
      }
    }

    return {
      prompt: promptPart || cleaned,
      imageAnalyses,
    };
  }

  async generateVideoPromptFromMedia(params: {
    usesAtMentionTokens: boolean;
    images: StudioPromptImageInput[];
    video: StudioPromptVideoInput;
    productName: string;
    productNotes?: string;
    environmentPrompt?: string;
    brandNotes?: string;
    customNotes?: string;
    overrideApiKey?: string | null;
    preferredModelId?: string | null;
    productGroups?: StudioVideoProductGroup[];
    cast?: StudioVideoCastMember[];
  }): Promise<StudioGeneratedVideoPromptResult> {
    const characterImage =
      params.images.find((img) => img.role === 'CHARACTER_SHEET') ?? null;
    const productImages = params.images.filter((img) => img.role === 'PRODUCT');
    const hasCharacterSheet = Boolean(characterImage);
    const cast = params.cast ?? [];
    const productGroups = params.productGroups ?? [];
    const isCastMode = cast.length > 0;

    const fallbackPrompt = buildStructuredFallbackVideoPrompt({
      usesAtMentionTokens: params.usesAtMentionTokens,
      characterToken: characterImage?.token ?? null,
      productTokens: productImages.map((img) => ({
        token: img.token,
        label: img.label,
      })),
      productGroups,
      cast,
      videoToken: params.video.token,
      productName: params.productName,
      productNotes: params.productNotes,
      environmentPrompt: params.environmentPrompt,
      brandNotes: params.brandNotes,
      customNotes: params.customNotes,
    });

    const gemini = this.pickGeminiModel(
      params.overrideApiKey,
      params.preferredModelId,
    );
    if (!gemini) {
      return {
        prompt: fallbackPrompt,
        source: 'FALLBACK',
        modelId: null,
        summary:
          'No Gemini API key configured yet — add it in AI Studio Settings → Provider API Keys (or GOOGLE_API_KEY env). Using structured default prompt.',
      };
    }

    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), 'otogrow-studio-prompt-ai-'),
    );
    try {
      const hasCachedVideoAnalysis = Boolean(
        params.video.cachedAnalysis?.trim(),
      );
      let videoBytesForGemini: Buffer | null = null;
      let videoMimeForGemini = 'video/mp4';
      let fallbackKeyframes: Array<{
        label: string;
        bytes: Buffer;
        mimeType: 'image/jpeg';
      }> = [];

      // Only touch the raw video file if no cached video analysis was supplied
      if (!hasCachedVideoAnalysis) {
        const rawExt =
          params.video.mimeType === 'video/quicktime'
            ? 'mov'
            : params.video.mimeType === 'video/webm'
              ? 'webm'
              : 'mp4';
        let rawVideoPath = params.video.filePath ?? '';
        if (!rawVideoPath && params.video.bytes && params.video.bytes.length > 0) {
          rawVideoPath = path.join(tempDir, `ref.${rawExt}`);
          await fs.writeFile(rawVideoPath, params.video.bytes);
        }

        if (rawVideoPath) {
          const proxyPath = path.join(tempDir, 'proxy.mp4');
          try {
            videoBytesForGemini =
              await this.renderAdapter.prepareLightweightAnalysisProxy(
                rawVideoPath,
                proxyPath,
                {
                  includeAudio: false,
                  maxDurationSec: 25,
                  maxDimension: 360,
                  fps: 8,
                  maxBytes: MAX_VIDEO_PROXY_BYTES,
                  timeoutMs: 25_000,
                },
              );
          } catch (proxyError) {
            this.logger.warn(
              `Video proxy transcode failed; checking lightweight fallback: ${proxyError instanceof Error ? proxyError.message : String(proxyError)}`,
            );
            const rawStat = await fs.stat(rawVideoPath).catch(() => null);
            if (
              rawStat &&
              rawStat.size > 0 &&
              rawStat.size <= MAX_DIRECT_VIDEO_FALLBACK_BYTES
            ) {
              videoBytesForGemini = await fs.readFile(rawVideoPath);
              videoMimeForGemini = params.video.mimeType || 'video/mp4';
            } else {
              try {
                const keyframesDir = path.join(tempDir, 'keyframes');
                await fs.mkdir(keyframesDir, { recursive: true });
                fallbackKeyframes =
                  await this.renderAdapter.extractAnalysisKeyframes(
                    rawVideoPath,
                    keyframesDir,
                    {
                      maxFrames: 6,
                      durationSec: params.video.durationSec,
                    },
                  );
              } catch (keyframeError) {
                this.logger.warn(
                  `Keyframe extraction fallback also failed: ${keyframeError instanceof Error ? keyframeError.message : String(keyframeError)}`,
                );
              }
            }
          }
        }
      }

      const contentParts: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; image: Buffer; mediaType?: string }
        | { type: 'file'; data: Buffer; mediaType: string }
      > = [];

      let inlineBytesBudget = MAX_TOTAL_INLINE_BYTES;
      if (videoBytesForGemini) {
        inlineBytesBudget = Math.max(
          1024 * 1024,
          inlineBytesBudget - videoBytesForGemini.length,
        );
      }

      const unanalyzedImageTokens: string[] = [];
      let cachedImagesCount = 0;

      // Attach bytes ONLY for unanalyzed images; pass saved visual descriptions for already-analyzed ones
      for (const img of params.images) {
        if (img.cachedAnalysis?.trim()) {
          cachedImagesCount += 1;
          contentParts.push({
            type: 'text',
            text: `Reference ${img.token} (Role: ${img.role}, Label: "${img.label}" — SAVED VISUAL ANALYSIS): ${img.cachedAnalysis.trim()}`,
          });
          continue;
        }
        if (!img.bytes || img.bytes.length === 0) {
          continue;
        }
        const compacted = await compactImageForGemini(img.bytes, img.mimeType);
        if (
          compacted.bytes.length > MAX_INLINE_IMAGE_BYTES ||
          compacted.bytes.length > inlineBytesBudget
        ) {
          continue;
        }
        inlineBytesBudget -= compacted.bytes.length;
        unanalyzedImageTokens.push(img.token);
        contentParts.push({
          type: 'text',
          text: `Reference ${img.token} (Role: ${img.role}, Label: "${img.label}" — INSPECT CAREFULLY: identify exact view/angle such as front/back/side/3-quarter/close-up/grid, garment color, fabric, fit, every graphic/logo/text & exact placement, or blank/plain back):`,
        });
        contentParts.push({
          type: 'image',
          image: compacted.bytes,
          mediaType: compacted.mimeType,
        });
      }

      if (hasCachedVideoAnalysis) {
        contentParts.push({
          type: 'text',
          text: [
            `Reference ${params.video.token} (Role: REFERENCE_VIDEO, Title: "${params.video.label}", Duration: ${params.video.durationSec ? `${params.video.durationSec.toFixed(1)}s` : 'unknown'} — SAVED VIDEO ANALYSIS):`,
            params.video.cachedAnalysis!.trim(),
          ].join('\n'),
        });
      } else if (videoBytesForGemini) {
        contentParts.push({
          type: 'text',
          text: `Reference ${params.video.token} (Role: REFERENCE_VIDEO, Title: "${params.video.label}", Duration: ${params.video.durationSec ? `${params.video.durationSec.toFixed(1)}s` : 'unknown'}):`,
        });
        contentParts.push({
          type: 'file',
          data: videoBytesForGemini,
          mediaType: videoMimeForGemini,
        });
      } else if (fallbackKeyframes.length > 0) {
        contentParts.push({
          type: 'text',
          text: `Reference ${params.video.token} (Role: REFERENCE_VIDEO, Title: "${params.video.label}", Duration: ${params.video.durationSec ? `${params.video.durationSec.toFixed(1)}s` : 'unknown'} — sampled sequentially as ${fallbackKeyframes.length} keyframes):`,
        });
        for (const frame of fallbackKeyframes) {
          if (frame.bytes.length > inlineBytesBudget) break;
          inlineBytesBudget -= frame.bytes.length;
          contentParts.push({
            type: 'text',
            text: `${params.video.token} ${frame.label}:`,
          });
          contentParts.push({
            type: 'image',
            image: frame.bytes,
            mediaType: frame.mimeType,
          });
        }
      }

      const tokenMappingSummary = [
        ...params.images.map(
          (img) => `- ${img.token}: ${img.role} (${img.label})`,
        ),
        `- ${params.video.token}: REFERENCE_VIDEO (${params.video.label})`,
      ].join('\n');

      const requestImageBreakdown = unanalyzedImageTokens.length > 0;

      contentParts.push({
        type: 'text',
        text: [
          hasCachedVideoAnalysis
            ? 'Step 1: Read the SAVED VIDEO ANALYSIS carefully to understand every shot, cut, timing, camera move, lighting, setting, subject, and original garment in the reference video.'
            : 'Step 1: Watch the ENTIRE reference video carefully to understand its shots, cuts, timing, camera motion, lighting, setting, subject, and the original product/garment being shown.',
          requestImageBreakdown
            ? `Step 2: Deeply inspect EVERY newly attached image (${unanalyzedImageTokens.join(', ')}). Determine each image's EXACT angle/view (front view, back view, left/right side view, 3/4 view, flat-lay, close-up detail, or multi-angle character sheet), exact base color & fabric texture, silhouette/fit, and every graphic, print, embroidery, or text (exact wording if readable, exact position, scale, ink colors, or explicitly note if a side/back is plain and blank). Also honor any SAVED VISUAL ANALYSIS entries.`
            : 'Step 2: Use the SAVED VISUAL ANALYSIS for each input image so exact colors, view angles (front/back/side), textures, logos, print placement, fit, and styling are locked accurately.',
          'Step 3: Write ONE final, copy-ready reference-to-video prompt.',
          '',
          `Mode: ${isCastMode ? 'CAST_REPLACEMENT_WITH_OUTFIT_ASSIGNMENT' : hasCharacterSheet ? 'CHARACTER_SHEET_PLUS_PRODUCT_SWAP' : 'DIRECT_PRODUCT_SWAP_NO_CHARACTER_SHEET'}`,
          '',
          'EXACT TOKEN MAPPING (YOU MUST USE THESE EXACT TOKENS — DO NOT SWAP NUMBERS):',
          tokenMappingSummary,
          '',
          productGroups.length > 1
            ? [
                'SEPARATE PRODUCTS (never merge their designs):',
                ...productGroups.map(
                  (group) => `- ${describeProductGroup(group)}`,
                ),
                ...(isCastMode
                  ? []
                  : [
                      "Show the products one at a time on the person, switching garments at existing cuts so each gets similar screen time. Never put one product's graphic on another.",
                    ]),
                '',
              ].join('\n')
            : '',
          isCastMode
            ? [
                'CAST & OUTFIT ASSIGNMENT (MUST FOLLOW EXACTLY):',
                ...buildCastAssignmentLines({
                  cast,
                  products: productGroups,
                }).map((line) => `- ${line}`),
                '',
              ].join('\n')
            : '',
          `Product Name: ${params.productName}`,
          params.productNotes?.trim()
            ? `Product Notes: ${params.productNotes.trim()}`
            : '',
          params.environmentPrompt?.trim()
            ? `Target Environment / Setting: ${params.environmentPrompt.trim()}`
            : hasCharacterSheet
              ? 'Target Environment / Setting: Match the environment shown in the Character Sheet image.'
              : 'Target Environment / Setting: Keep the exact environment and lighting shown in the reference video.',
          params.brandNotes?.trim()
            ? `Brand Notes: ${params.brandNotes.trim()}`
            : '',
          params.customNotes?.trim()
            ? `Extra User Direction: ${params.customNotes.trim()}`
            : '',
          '',
          requestImageBreakdown
            ? [
                'OUTPUT FORMAT (follow these exact delimiters, plain text only, no markdown code fences):',
                '===IMAGE_ANALYSIS===',
                ...unanalyzedImageTokens.map(
                  (tok) =>
                    `${tok}: [View/Angle e.g. Front view / Back view / Side profile / Detail close-up / Multi-angle Character Sheet] — concise 1-2 sentence factual description of colors, fabric, fit, graphics/logos/placement, and any model/outfit/environment details visible.`,
                ),
                '===PROMPT===',
                '<final prompt paragraphs with blank lines between paragraphs, no markdown headings, no bullets, no quotes>',
              ].join('\n')
            : 'Write ONLY the final prompt paragraphs (plain text, no markdown headings, no bullet points, no quotes, no preamble).',
        ]
          .filter(Boolean)
          .join('\n'),
      });

      const castSystemPrompt = [
        'You are an elite AI video director writing reference-to-video prompts (Seedance 2.5 / MAGI-2 / Wan 3.0) for fashion & streetwear brands.',
        'This request REPLACES the person in the reference video with a cast of specific people and dresses each person in an assigned product. Inspect every product image (identify front/back/side/detail views regardless of filename), every AVATAR/CHARACTER_SHEET image, and the reference video, then write ONE prompt following this blueprint:',
        '',
        'Paragraph 1 — Asset Role Declarations:',
        'Declare every token exactly as mapped: each product with its true views, each person (AVATAR or CHARACTER_SHEET) as "Person N", and the reference video. Every image token in the mapping must be mentioned.',
        '',
        'Paragraph 2 — Shot Recreation & Staging:',
        'Open with: "Follow the shot order, cuts and timing, framing, camera moves, and transitions of [video token]." Describe the original person in the reference video by their visible appearance (for example "the woman with a black bob") and replace them with the cast. In shots that show one person, show exactly one cast member, taking turns in order at each cut so every person gets similar screen time; in shots with several people, replace them left to right with Person 1, Person 2, and so on. Say the original person must never appear in any frame, including wide, full-body, and back-facing shots.',
        '',
        'Paragraph 3 — Identity Lock:',
        'For AVATAR images, use them ONLY for face, hair, skin tone, and build, and explicitly say to ignore and never copy the clothes worn in those photos. For CHARACTER_SHEET images, match the person exactly.',
        '',
        'Paragraph 4 — Outfit Assignment:',
        'One sentence per person stating their full outfit exactly as written in CAST & OUTFIT ASSIGNMENT, including the product with its image tokens and the listed trousers and shoes. Each person wears that same full outfit in every shot. Never reassign garments.',
        '',
        'Paragraph 5 — Garment Lock:',
        'Describe each product separately (color, fabric, fit, every graphic and its exact placement, plain back if it has none). State that the products are separate garments that must never be merged, blended, or swapped. End with: "Do not center it, shrink it or mirror it, and do not redraw, move or resize the design."',
        '',
        'Paragraph 6 — Environment, Lighting & Anti-Leakage:',
        'Keep or change the environment as instructed, keep garments in true colors, forbid captions/on-screen text, and forbid any trace of the original garment or person from the reference video. Name the original person\'s visible clothing and accessories (skirt, trousers, shoes, bag, jewelry) and forbid copying any of them onto the cast.',
        '',
        'Rules:',
        '- Keep the final prompt focused and crisp (around 220–380 words).',
        '- NEVER invent print details that are not visible in the product images.',
        '- NEVER swap the token numbers provided in the EXACT TOKEN MAPPING.',
        '- NEVER tell the model to keep the original person from the reference video.',
        '- NEVER ask for cast members to be added side by side into shots where the reference shows one person.',
        '- NEVER include URLs.',
      ].join('\n');

      const systemPrompt = isCastMode
        ? castSystemPrompt
        : hasCharacterSheet
          ? [
              'You are an elite AI video director writing reference-to-video prompts (Seedance 2.5 / MAGI-2 / Wan 3.0) for fashion & streetwear brands.',
              'Inspect every detail of the product images (recognizing front view, back view, side view, and close-up details accurately regardless of filename), character sheet image, and the reference video analysis, and output an ultra-precise prompt following this EXACT 7-paragraph blueprint:',
              '',
              'Paragraph 1 — Asset Role Declarations:',
              'State clearly what each @imageN (or Image N) shows using the EXACT tokens provided AND the true visual view you observed (e.g., front view, back view, side profile, detail close-up, character sheet). Explicitly state if no back print exists ("This garment has no back print; the back is plain and blank.") OR describe both front and back accurately if a back view is provided. Declare @video1 as the reference video.',
              '',
              'Paragraph 2 — Exact Video Recreation:',
              'Open with: "Recreate [video token] exactly: the same shots, the same cuts and timing, the same camera moves, the same transitions and the same poses." Briefly reinforce key camera motion / pacing observed in the video.',
              '',
              'Paragraph 3 — Subject Replacement & Prop Rules:',
              'Explicitly state who is currently in the reference video (e.g., "Replace the woman in [video token] with the man from [character token]. Match his face, hair and build exactly."). Note accessories to keep (e.g., sunglasses if worn in the video or character sheet) and unwanted props from the reference video to remove.',
              '',
              'Paragraph 4 — Exact Outfit & Graphic Placement Lock:',
              'List the EXACT full outfit visible on the Character Sheet (top fit/untucked/boxy, bottoms/shorts/pants, socks, sneakers/shoes). Then describe the EXACT garment color, fabric, and print/graphic layout observed across the front/back/side product image(s) — exact placement (off-center vs centered, chest vs back vs sleeve), scale, and ink colors. End with: "Do not center it, shrink it or mirror it, and do not redraw, move or resize the design."',
              '',
              'Paragraph 5 — Environment Swap:',
              'Explicitly state what environment is currently in the reference video and change it to the target environment with concrete visual details (textures, architecture, surfaces) and explicit exclusions of elements from the reference video background.',
              '',
              'Paragraph 6 — Color Tone, Lighting & True Garment Color:',
              'Specify the exact lighting and color tone matching the Character Sheet / target environment and explicitly state that the garment keeps its true colors and print vibrancy, and the background stays sharp.',
              '',
              'Paragraph 7 — Strict Anti-Leakage Closing:',
              'Explicitly forbid captions/on-screen text in any frame, forbid showing the original clothing design or original person from the reference video, and close by reiterating: remake the exact same reference video with the inputted model, garment, environment, and color tone while keeping everything else (edit, shots, timing, poses) identical.',
              '',
              'Rules:',
              '- Keep the final prompt focused and crisp (around 220–360 words).',
              '- NEVER invent print details that are not visible in the product images.',
              '- NEVER swap the token numbers provided in the EXACT TOKEN MAPPING.',
            ].join('\n')
          : [
              'You are an elite AI video director writing direct product-swap reference-to-video prompts (Seedance 2.5 / MAGI-2 / Wan 3.0) when NO separate Character Sheet is provided.',
              'Use the reference video analysis to understand every shot (subject, action, camera movement, cuts, timing, setting, and original product), inspect the product image(s) (accurately identifying front view, back view, side view, or close-up detail regardless of filename), and write ONE crisp, copy-ready prompt following this blueprint:',
              '',
              'Paragraph 1 — Asset Role Declarations:',
              'Declare what each provided @imageN (or Image N) is using the EXACT tokens provided AND the true visual angle observed (front view, back view, side profile, close-up detail). NEVER mention a Character Sheet. Explicitly state if no back print exists ("This garment has no back print; the back is plain and blank.") OR describe both front and back if shown. Declare @video1 as the reference video.',
              '',
              'Paragraph 2 — Exact Video Recreation:',
              'Open with: "Recreate [video token] exactly: the same shots, the same cuts and timing, the same camera moves, the same transitions and the same poses." Briefly describe the key action/camera pacing observed in [video token].',
              '',
              'Paragraph 3 — Subject & Direct Product Replacement:',
              'Describe what is currently worn or featured in [video token] and instruct the model to keep the person/hands/motion/framing from [video token] while completely replacing the original garment/product with the exact product shown in the product image token(s). Remove any distracting props or unrelated branding from [video token] if needed.',
              '',
              'Paragraph 4 — Exact Product & Graphic Placement Lock:',
              'Describe the EXACT product color, fabric/material, fit/drape, neckline/silhouette, and print/logo layout observed across front/back/side image(s) — exact placement (centered vs off-center, chest vs back vs sleeve, scale, ink colors). End with: "Do not center it, shrink it or mirror it, and do not redraw, move or resize the design."',
              '',
              'Paragraph 5 — Environment & Lighting Continuity:',
              'If a Target Environment override was given, swap the setting in [video token] to that exact environment with concrete textures/lighting. Otherwise, explicitly keep the exact environment, background details, lighting direction, and color grade from [video token] while keeping the product in its true colors and the background sharp.',
              '',
              'Paragraph 6 — Strict Anti-Leakage Closing:',
              'Explicitly forbid captions or on-screen text in any frame, forbid any trace of the original garment design or logos from [video token], and close by reiterating: remake [video token] identically while seamlessly featuring the exact inputted product.',
              '',
              'Rules:',
              '- Keep the final prompt focused and crisp (around 180–320 words).',
              '- NEVER mention a Character Sheet since none was provided.',
              '- NEVER invent print/logo details that are not visible in the input images.',
              '- NEVER swap the token numbers provided in the EXACT TOKEN MAPPING.',
            ].join('\n');

      const response = await generateText({
        model: gemini.model,
        system: systemPrompt,
        messages: [
          {
            role: 'user',
            content: contentParts,
          },
        ],
        maxOutputTokens: requestImageBreakdown ? 1600 : 1200,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(35_000),
      });

      const parsed = requestImageBreakdown
        ? this.parsePromptAndImageAnalyses(response.text, unanalyzedImageTokens)
        : { prompt: response.text.trim(), imageAnalyses: {} };

      if (parsed.prompt.length >= 60) {
        const videoNote = hasCachedVideoAnalysis
          ? 'saved video analysis'
          : videoBytesForGemini
            ? 'reference video'
            : fallbackKeyframes.length > 0
              ? `${fallbackKeyframes.length} video keyframes`
              : 'reference metadata';
        const imgNote =
          unanalyzedImageTokens.length > 0
            ? `${unanalyzedImageTokens.length} new image${unanalyzedImageTokens.length === 1 ? '' : 's'}${cachedImagesCount > 0 ? ` + ${cachedImagesCount} cached` : ''}`
            : cachedImagesCount > 0
              ? `${cachedImagesCount} cached image${cachedImagesCount === 1 ? '' : 's'}`
              : 'no images';

        return {
          prompt: parsed.prompt,
          source: 'GEMINI',
          modelId: gemini.modelId,
          summary: `Built with ${gemini.modelId} (${imgNote}, ${videoNote}).`,
          newImageAnalyses: parsed.imageAnalyses,
          videoAnalysisUsedCache: hasCachedVideoAnalysis,
          newlyAnalyzedImagesCount: unanalyzedImageTokens.length,
          cachedImagesCount,
        };
      }

      return {
        prompt: fallbackPrompt,
        source: 'FALLBACK',
        modelId: gemini.modelId,
        summary:
          'Gemini returned an empty prompt; used the default structured recreation prompt.',
        videoAnalysisUsedCache: hasCachedVideoAnalysis,
        newlyAnalyzedImagesCount: 0,
        cachedImagesCount,
      };
    } catch (error) {
      this.logger.warn(
        `Gemini studio prompt analysis failed; falling back to default template: ${error instanceof Error ? error.message : String(error)}`,
      );
      return {
        prompt: fallbackPrompt,
        source: 'FALLBACK',
        modelId: gemini.modelId,
        summary: `Gemini analysis unavailable (${error instanceof Error ? error.message.slice(0, 120) : 'error'}); used the default structured prompt.`,
      };
    } finally {
      await fs
        .rm(tempDir, { recursive: true, force: true })
        .catch(() => undefined);
    }
  }

  async refineVideoPrompt(params: {
    currentPrompt: string;
    editInstruction: string;
    usesAtMentionTokens: boolean;
    overrideApiKey?: string | null;
    preferredModelId?: string | null;
  }): Promise<StudioRefinedVideoPromptResult> {
    const gemini = this.pickGeminiModel(
      params.overrideApiKey,
      params.preferredModelId,
    );
    if (!gemini) {
      return {
        prompt: params.currentPrompt,
        source: 'FALLBACK',
        modelId: null,
        summary:
          'No Gemini API key configured yet — add it in AI Studio Settings to use AI prompt editing.',
      };
    }

    try {
      const response = await generateText({
        model: gemini.model,
        system: [
          'You are an expert AI video prompt editor for fashion & ecommerce reference-to-video models (Seedance 2.5 / MAGI-2 / Wan 3.0).',
          'Apply the user edit instruction cleanly to the existing prompt.',
          'Rules:',
          `- Keep ALL existing asset reference tokens (${params.usesAtMentionTokens ? '@image1, @image2, @video1' : 'Image 1, Image 2, Video 1'}) intact and accurately mapped.`,
          '- Preserve the clean multi-paragraph structure, graphic placement lock, and anti-leakage rules unless the user explicitly asks to change them.',
          '- Only modify the aspects requested by the user.',
          '- Output ONLY the updated plain-text prompt (no markdown headings, no preamble, no quotes, no code fences).',
        ].join('\n'),
        prompt: [
          'CURRENT PROMPT:',
          params.currentPrompt.trim(),
          '',
          'REQUESTED EDIT:',
          params.editInstruction.trim(),
          '',
          'Return the updated prompt:',
        ].join('\n'),
        maxOutputTokens: 1200,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(25_000),
      });

      const updated = response.text
        .trim()
        .replace(/^```(?:text|markdown)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();

      if (updated.length >= 40) {
        return {
          prompt: updated,
          source: 'GEMINI',
          modelId: gemini.modelId,
          summary: `Prompt updated with ${gemini.modelId}.`,
        };
      }

      return {
        prompt: params.currentPrompt,
        source: 'FALLBACK',
        modelId: gemini.modelId,
        summary: 'Gemini returned an empty edit; kept the current prompt.',
      };
    } catch (error) {
      this.logger.warn(
        `Gemini prompt refinement failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return {
        prompt: params.currentPrompt,
        source: 'FALLBACK',
        modelId: gemini.modelId,
        summary: `Prompt edit failed (${error instanceof Error ? error.message.slice(0, 120) : 'error'}).`,
      };
    }
  }

  async analyzeEnvironmentPhoto(params: {
    imageBytes: Buffer;
    mimeType: string;
    customNotes?: string;
    overrideApiKey?: string | null;
    preferredModelId?: string | null;
  }): Promise<{
    environmentPrompt: string;
    description: string;
    hasPeople: boolean;
    peopleSummary: string;
    suggestedCategory: string;
    modelId: string | null;
    source: 'GEMINI' | 'FALLBACK';
  }> {
    const gemini = this.pickGeminiModel(
      params.overrideApiKey,
      params.preferredModelId,
    );
    const fallbackPrompt =
      params.customNotes?.trim() ||
      'Clean architectural editorial setting matching the uploaded reference photo with authentic natural lighting, refined material textures, uncluttered background, and zero people or bystanders.';

    if (!gemini) {
      return {
        environmentPrompt: fallbackPrompt,
        description: 'Reference environment setting.',
        hasPeople: true,
        peopleSummary: 'Gemini unavailable — running cleanup pass if requested.',
        suggestedCategory: 'Indoor',
        modelId: null,
        source: 'FALLBACK',
      };
    }

    try {
      const compacted = await compactImageForGemini(
        params.imageBytes,
        params.mimeType,
      );
      const response = await generateText({
        model: gemini.model,
        system: [
          'You are an expert location scout, architectural cinematographer, and visual prompt director for commercial fashion & ecommerce shoots.',
          'Analyze the uploaded location/environment photograph in rich visual detail.',
          'CRITICAL: You must accurately detect if ANY humans, people, pedestrians, reflections of people, or partial body parts appear anywhere in the image.',
          'Return STRICT JSON ONLY (no markdown fences) matching this exact shape:',
          '{',
          '  "environmentPrompt": "Detailed 2-4 sentence cinematic location description covering architecture, wall/floor materials, furniture/props, lighting direction & color temperature, depth of field, and atmosphere — NEVER mentioning any people or clothing models.",',
          '  "description": "Concise 8-14 word summary card subtitle",',
          '  "hasPeople": true or false,',
          '  "peopleSummary": "Short note on where people appear, or None",',
          '  "suggestedCategory": "Indoor" | "Outdoor" | "Studio" | "Street" | "Retail"',
          '}',
        ].join('\n'),
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image',
                image: compacted.bytes,
                mediaType: compacted.mimeType,
              },
              {
                type: 'text',
                text: params.customNotes?.trim()
                  ? `Inspect this environment carefully. Extra direction: ${params.customNotes.trim()}`
                  : 'Inspect this environment carefully and return the JSON breakdown.',
              },
            ],
          },
        ],
        maxOutputTokens: 700,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(25_000),
      });

      const raw = response.text
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
        const environmentPrompt =
          typeof parsed.environmentPrompt === 'string' &&
          parsed.environmentPrompt.trim().length > 12
            ? parsed.environmentPrompt.trim()
            : fallbackPrompt;
        const description =
          typeof parsed.description === 'string' && parsed.description.trim()
            ? parsed.description.trim().slice(0, 220)
            : 'Analyzed clean environment backdrop.';
        const hasPeople = Boolean(parsed.hasPeople);
        const peopleSummary =
          typeof parsed.peopleSummary === 'string'
            ? parsed.peopleSummary.trim().slice(0, 240)
            : hasPeople
              ? 'People detected in scene'
              : 'None';
        const suggestedCategory =
          typeof parsed.suggestedCategory === 'string' &&
          parsed.suggestedCategory.trim()
            ? parsed.suggestedCategory.trim().slice(0, 60)
            : 'Indoor';
        return {
          environmentPrompt,
          description,
          hasPeople,
          peopleSummary,
          suggestedCategory,
          modelId: gemini.modelId,
          source: 'GEMINI',
        };
      }
    } catch (error) {
      this.logger.warn(
        `Gemini environment photo analysis failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    return {
      environmentPrompt: fallbackPrompt,
      description: 'Reference environment setting.',
      hasPeople: true,
      peopleSummary: 'Fallback mode — cleanup pass ready.',
      suggestedCategory: 'Indoor',
      modelId: gemini.modelId,
      source: 'FALLBACK',
    };
  }

  async generateEndScreenPromptFromMedia(params: {
    usesAtMentionTokens: boolean;
    brandName: string;
    logoToken: string | null;
    productTokens: Array<{ token: string; label: string }>;
    productName: string;
    videoToken: string | null;
    sampleVideoAnalysis?: string | null;
    styleDirection?: string | null;
    promoPrompt?: string | null;
    durationSec: number;
    brandNotes?: string | null;
    images: StudioPromptImageInput[];
    overrideApiKey?: string | null;
    preferredModelId?: string | null;
  }): Promise<StudioGeneratedVideoPromptResult> {
    const fallback = buildStructuredFallbackEndScreenPrompt({
      usesAtMentionTokens: params.usesAtMentionTokens,
      brandName: params.brandName,
      logoToken: params.logoToken,
      productTokens: params.productTokens,
      productName: params.productName,
      videoToken: params.videoToken,
      styleDirection: params.styleDirection,
      promoPrompt: params.promoPrompt,
      durationSec: params.durationSec,
      brandNotes: params.brandNotes,
    });

    const gemini = this.pickGeminiModel(
      params.overrideApiKey,
      params.preferredModelId,
    );
    if (!gemini) {
      return {
        prompt: fallback,
        source: 'FALLBACK',
        modelId: null,
        summary: 'Structured end-screen prompt built from your selected inputs.',
      };
    }

    try {
      const userParts: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; image: Buffer; mediaType: string }
      > = [];

      let totalInlineBytes = 0;
      for (const img of params.images) {
        if (img.bytes && totalInlineBytes + img.bytes.length < MAX_TOTAL_INLINE_BYTES) {
          const compacted = await compactImageForGemini(img.bytes, img.mimeType);
          totalInlineBytes += compacted.bytes.length;
          userParts.push({
            type: 'text',
            text: `Asset ${img.token} (${img.role}): ${img.label}`,
          });
          userParts.push({
            type: 'image',
            image: compacted.bytes,
            mediaType: compacted.mimeType,
          });
        } else if (img.cachedAnalysis) {
          userParts.push({
            type: 'text',
            text: `Asset ${img.token} (${img.role} - ${img.label}): ${img.cachedAnalysis}`,
          });
        }
      }

      const contextLines: string[] = [
        `Brand: ${params.brandName}`,
        `Target End Screen Length: ${params.durationSec}s`,
        params.logoToken
          ? `Brand Logo Token: ${params.logoToken} (MUST preserve exact logo shape, typography, and color cleanly without redrawing or distorting)`
          : 'Brand Logo: None attached (display brand name cleanly in typography if needed)',
        params.productTokens.length > 0
          ? `Product "${params.productName}" Tokens: ${params.productTokens.map((p) => `${p.token} (${p.label})`).join(', ')}`
          : 'Product: None attached',
        params.videoToken
          ? `Sample Reference End Screen Video Token: ${params.videoToken}`
          : 'Sample Reference Video: None (generate original clean motion graphics matching the chosen style)',
      ];
      if (params.sampleVideoAnalysis?.trim()) {
        contextLines.push(
          `Sample Video Motion & Layout Breakdown:\n${params.sampleVideoAnalysis.trim()}`,
        );
      }
      if (params.styleDirection?.trim()) {
        contextLines.push(`Visual & Motion Style Direction: ${params.styleDirection.trim()}`);
      }
      if (params.promoPrompt?.trim()) {
        contextLines.push(
          `Exact Promo / Offer / CTA Requested by Operator (preserve EVERY number, code, URL, and CTA word faithfully):\n${params.promoPrompt.trim()}`,
        );
      }
      if (params.brandNotes?.trim()) {
        contextLines.push(`Brand Notes: ${params.brandNotes.trim()}`);
      }

      userParts.push({
        type: 'text',
        text: `${contextLines.join('\n\n')}\n\nWrite the final plain-text video generation prompt now:`,
      });

      const response = await generateText({
        model: gemini.model,
        system: [
          'You are an elite commercial motion-graphics director writing prompts for reference-to-video AI models (Seedance 2.5 / Kling / Wan) to create high-converting ecommerce social ad END SCREENS.',
          'Rules:',
          '- Start with concise 1-line declarations mapping EVERY provided token accurately (@image1, @image2, @video1, etc.).',
          '- If a sample video token (@video1) is provided, instruct the model to recreate the exact motion choreography, transitions, layout composition, pacing, and energy of @video1 while completely replacing any old brand, old logo, old product, and old text with the new brand logo, new product images, and new promo/CTA copy.',
          '- Lock exact fidelity on the brand logo and exact product graphics/colors/silhouette. Never redraw, mirror, or distort the logo or product.',
          '- Render every promotion number, discount percentage, promo code, website URL, and CTA phrase from the operator cleanly, razor-sharp, centered inside vertical 9:16 mobile safe zones, with zero spelling mistakes, zero extra gibberish text, and rock-steady legibility.',
          `- Pace the reveal, hero hold, and CTA lockup cleanly to fit ${params.durationSec} seconds.`,
          '- Keep it crisp and actionable (3–4 short paragraphs max). Output ONLY the plain-text prompt (no markdown headings, no code fences, no preamble).',
        ].join('\n'),
        messages: [{ role: 'user', content: userParts }],
        maxOutputTokens: 900,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(25_000),
      });

      const cleaned = response.text
        .trim()
        .replace(/^```(?:text|markdown)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();

      if (cleaned.length >= 60) {
        return {
          prompt: cleaned,
          source: 'GEMINI',
          modelId: gemini.modelId,
          summary: `Drafted with ${gemini.modelId} using your logo, product, style & promo.`,
        };
      }
    } catch (error) {
      this.logger.warn(
        `Gemini end screen prompt drafting failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    return {
      prompt: fallback,
      source: 'FALLBACK',
      modelId: gemini.modelId,
      summary: 'Used structured end-screen prompt template.',
    };
  }
}

export const buildStructuredFallbackEndScreenPrompt = (params: {
  usesAtMentionTokens: boolean;
  brandName: string;
  logoToken: string | null;
  productTokens: Array<{ token: string; label: string }>;
  productName: string;
  videoToken: string | null;
  styleDirection?: string | null;
  promoPrompt?: string | null;
  durationSec: number;
  brandNotes?: string | null;
}): string => {
  const declarations: string[] = [];
  if (params.logoToken) {
    declarations.push(
      `${params.logoToken} is the exact official brand logo of ${params.brandName}.`,
    );
  }
  for (const prod of params.productTokens) {
    declarations.push(
      `${prod.token} is the ${prod.label || 'product photo'} of "${params.productName}".`,
    );
  }
  if (params.videoToken) {
    declarations.push(
      `${params.videoToken} is the sample end-screen reference video.`,
    );
  }

  const prodRefText =
    params.productTokens.length > 0
      ? params.productTokens.map((p) => p.token).join(' and ')
      : null;

  const paragraphs: string[] = [];
  if (declarations.length > 0) {
    paragraphs.push(declarations.join(' '));
  }

  if (params.videoToken) {
    paragraphs.push(
      `Create a sleek ${params.durationSec}-second commercial ad end-screen video for ${params.brandName} that faithfully recreates the layout structure, camera moves, animation timing, transitions, and motion-graphics energy of ${params.videoToken}. Completely replace any original brand, logo, product, and text from ${params.videoToken} — do not leave any old logos or old text behind.`,
    );
  } else {
    const styleCopy =
      params.styleDirection?.trim() ||
      `Create a sleek, studio-polished ${params.durationSec}-second commercial ad end-screen video for ${params.brandName} with smooth luxury motion graphics, soft studio lighting, subtle drifting sheen, and clean modern pacing.`;
    paragraphs.push(styleCopy);
  }

  const visualLocks: string[] = [];
  if (params.logoToken) {
    visualLocks.push(
      `Feature the exact ${params.brandName} logo from ${params.logoToken} locked crisp and legible in the brand header area with zero distortion, warping, or redrawing.`,
    );
  }
  if (prodRefText) {
    visualLocks.push(
      `Showcase the exact ${params.productName} from ${prodRefText} as the hero visual — preserve 100% of its true colors, fabric/material texture, silhouette, and graphic print placement without altering or redrawing any details.`,
    );
  }
  if (visualLocks.length > 0) {
    paragraphs.push(visualLocks.join(' '));
  }

  const promoCopy = params.promoPrompt?.trim();
  if (promoCopy) {
    paragraphs.push(
      `Display the following promotional offer and call-to-action cleanly and legibly inside mobile safe zones: ${promoCopy}. Render every number, discount percentage, promo code, URL, and CTA word razor-sharp, rock-steady, and accurately spelled with zero gibberish or extra watermark text.`,
    );
  } else {
    paragraphs.push(
      `Display a crisp, minimal "${params.brandName}" brand lockup and clean "Shop Now" call-to-action pill centered inside mobile safe zones, razor-sharp and completely legible with zero gibberish text.`,
    );
  }

  if (params.brandNotes?.trim()) {
    paragraphs.push(`Brand aesthetic notes: ${params.brandNotes.trim()}`);
  }

  return paragraphs.join('\n\n');
};


