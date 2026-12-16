import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { DataSource, type EntityManager, In } from 'typeorm';
import { v4 } from 'uuid';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { FileStorageDriverFactory } from 'src/engine/core-modules/file-storage/file-storage-driver.factory';
import { InjectMessageQueue } from 'src/engine/core-modules/message-queue/decorators/message-queue.decorator';
import { MessageQueue } from 'src/engine/core-modules/message-queue/message-queue.constants';
import { MessageQueueService } from 'src/engine/core-modules/message-queue/services/message-queue.service';
import { type EncryptedString } from 'src/engine/core-modules/secret-encryption/branded-strings/encrypted-string.type';
import { type PlaintextString } from 'src/engine/core-modules/secret-encryption/branded-strings/plaintext-string.type';
import { SecretEncryptionService } from 'src/engine/core-modules/secret-encryption/secret-encryption.service';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { DeliveryService } from 'src/modules/delivery/delivery.service';
import {
  currentMonthKey,
  isUuidString,
} from 'src/modules/delivery/deliverables/delivery-deliverables.policy';
import { DeliveryDeliverablesService } from 'src/modules/delivery/deliverables/delivery-deliverables.service';
import { DeliveryDriveService } from 'src/modules/delivery/deliverables/delivery-drive.service';
import {
  DeliveryMediaProbeService,
  normalizeTrimRange,
  type VideoComposeClipInput,
} from 'src/modules/delivery/deliverables/delivery-media-probe.service';
import {
  DeliveryVideoHooksService,
  type HookProjectDTO,
} from 'src/modules/delivery/deliverables/delivery-video-hooks.service';
import {
  DEFAULT_HOOK_STYLE,
  HOOK_STYLE_PRESETS,
  hookStyleConfigSchema,
} from 'src/modules/delivery/deliverables/delivery-video-hooks.policy';
import {
  DeliveryDeliverableEntity,
  type DeliverableMediaMeta,
  type StudioCachedImageAnalysis,
  type StudioCachedVideoAnalysis,
} from 'src/modules/delivery/deliverables/entities/delivery-deliverable.entity';
import { type HookStyleConfig } from 'src/modules/delivery/deliverables/entities/delivery-video-hook-project.entity';
import {
  normalizeClientRoster,
  normalizeClientTags,
  resolveEffectiveClientCompanyIds,
} from 'src/modules/delivery/clients/delivery-client-hub.policy';
import { DeliveryOperationsEntity } from 'src/modules/delivery/entities/delivery-operations.entity';
import { DeliveryProjectEntity } from 'src/modules/delivery/entities/delivery-project.entity';
import { readDeliveryKnowledgeContext } from 'src/modules/delivery/knowledge/delivery-knowledge-context';
import { DeliveryClientSetupSourceService } from 'src/modules/delivery/onboarding/delivery-client-setup-source.service';
import {
  type ClientBrandLogoSetting,
  newDeliveryOperations,
  type StudioGeminiConfigSetting,
  type StudioHookDefaultSetting,
} from 'src/modules/delivery/operations/delivery-operations.types';
import { recordOtogrowActivity } from 'src/modules/otogrow-activity/record-otogrow-activity';
import {
  DeliveryStudioCreditsService,
  usdToStudioCredits,
} from 'src/modules/delivery/studio/delivery-studio-credits.service';
import {
  compileStudioPromptTemplate,
  estimateStudioJobCostUsd,
  getStudioModelSpec,
  STARTER_STUDIO_PRESETS,
  STUDIO_MODEL_CATALOG,
} from 'src/modules/delivery/studio/delivery-studio-catalog';
import {
  analyzeVideoPromptSchema,
  animateEndScreenSchema,
  appendEndScreenToVideoSchema,
  batchGenerateVideosSchema,
  createAutomatedAvatarSchema,
  createAutomatedEnvironmentSchema,
  draftEndScreenPromptSchema,
  generateCharacterSheetSchema,
  generateEndScreenImageSchema,
  generateEndScreenVideoSchema,
  generateVideoSchema,
  importProductFromUrlSchema,
  importProductsFromUrlsSchema,
  refineVideoPromptSchema,
  renderSelectedHooksForStudioAssetSchema,
  saveProviderConfigSchema,
  saveStudioHookDefaultSchema,
  saveStudioVideoToDriveSchema,
  signStudioMediaToken,
  suggestHooksForStudioAssetSchema,
  trimReferenceVideoSchema,
  updateProductAssetsSchema,
  updateReferenceVideoSchema,
  updateStudioAssetSchema,
  upsertProductKitSchema,
  upsertStudioPresetSchema,
} from 'src/modules/delivery/studio/delivery-studio.policy';
import { scrapeProductImagesFromUrl } from 'src/modules/delivery/studio/studio-product-url-scraper';
import {
  buildCastAssignmentLines,
  convertPromptTokenStyle,
  describeProductImageView,
  pickKitAssetsForStaging,
  resolveCastOutfits,
  shouldStageAvatarReferences,
  type StudioCastOutfitAssignment,
  type StudioVideoCastMember,
  type StudioVideoProductGroup,
} from 'src/modules/delivery/studio/delivery-studio-video-cast';
import {
  buildStructuredFallbackEndScreenPrompt,
  buildStructuredFallbackVideoPrompt,
  CURATED_GEMINI_PROMPT_MODELS,
  DeliveryStudioPromptAiService,
  normalizeGeminiModelId,
  type StudioGeminiModelOption,
  type StudioGeminiStatus,
  type StudioPromptImageInput,
} from 'src/modules/delivery/studio/delivery-studio-prompt-ai.service';
import {
  DeliveryStudioProviderRouterService,
  StudioProviderCallError,
  type StudioProviderCredentials,
  type StudioProviderId,
  type StudioRouterExecutionResult,
  type StudioStageableMediaFile,
} from 'src/modules/delivery/studio/delivery-studio-provider-router.service';
import {
  DeliveryStudioAssetEntity,
  type StudioAssetKind,
} from 'src/modules/delivery/studio/entities/delivery-studio-asset.entity';
import {
  DeliveryStudioJobEntity,
  type StudioProviderAttemptRecord,
} from 'src/modules/delivery/studio/entities/delivery-studio-job.entity';
import {
  DeliveryStudioPresetEntity,
  type StudioPresetConfig,
  type StudioPresetKind,
} from 'src/modules/delivery/studio/entities/delivery-studio-preset.entity';
import {
  DeliveryStudioProductKitEntity,
  type StudioProductAssetItem,
} from 'src/modules/delivery/studio/entities/delivery-studio-product-kit.entity';
import {
  DeliveryStudioProviderConfigEntity,
  type StudioRoutingMode,
} from 'src/modules/delivery/studio/entities/delivery-studio-provider-config.entity';
import {
  DeliveryStudioReferenceVideoEntity,
  type StagedProviderUrlMap,
} from 'src/modules/delivery/studio/entities/delivery-studio-reference-video.entity';

export const DELIVERY_STUDIO_JOB = 'delivery-ai-studio-generation';

const readStreamToBuffer = async (stream: Readable): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(
      Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array),
    );
  }
  return Buffer.concat(chunks);
};

const hashFileSha256 = async (filePath: string): Promise<string> => {
  const hash = createHash('sha256');
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve());
  });
  return hash.digest('hex');
};

const isFreshStagedUrl = (
  staged: StagedProviderUrlMap | undefined,
  provider: StudioProviderId,
): string | null => {
  const entry = staged?.[provider];
  if (!entry?.url || !entry.expiresAt) return null;
  const expiresMs = Date.parse(entry.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now() + 60_000) {
    return null;
  }
  return entry.url;
};

const extensionForMime = (mimeType: string): string => {
  if (mimeType === 'video/quicktime') return 'mov';
  if (mimeType === 'video/webm') return 'webm';
  if (mimeType.startsWith('video/')) return 'mp4';
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/webp') return 'webp';
  return 'png';
};

export type StudioApiInputMediaRef = {
  mediaKind:
    | 'ref-video'
    | 'ref-thumb'
    | 'product-asset'
    | 'studio-asset'
    | 'studio-thumb'
    | 'preset-thumb'
    | 'brand-logo';
  id: string;
  subId?: string;
};

export type StudioApiInputImageRef = {
  index: number;
  token: string;
  role: 'CHARACTER_SHEET' | 'PRODUCT' | 'AVATAR' | 'ENVIRONMENT' | 'BRAND_LOGO';
  label: string;
  fileName: string;
  mimeType: string;
  mediaPath: string | null;
  stagedUrl: string | null;
  sourceRef?: StudioApiInputMediaRef;
};

export type StudioApiInputVideoRef = {
  index: number;
  token: string;
  role: 'REFERENCE_VIDEO';
  label: string;
  fileName: string;
  mimeType: string;
  durationSec?: number | null;
  mediaPath: string | null;
  thumbnailPath: string | null;
  stagedUrl: string | null;
  sourceRef?: StudioApiInputMediaRef;
  thumbRef?: StudioApiInputMediaRef | null;
};

export type StudioApiRequestSnapshot = {
  capturedAt: string;
  provider: StudioProviderId | null;
  endpoint: string | null;
  modelKey: string;
  modelLabel: string;
  routingMode: StudioRoutingMode;
  failoverTriggered: boolean;
  externalTaskId: string | null;
  prompt: string;
  images: StudioApiInputImageRef[];
  videos: StudioApiInputVideoRef[];
  rawPayload: Record<string, unknown> | null;
};

const buildVideoReferenceMappingNote = (params: {
  usesAtMentionTokens: boolean;
  hasCharacterSheet: boolean;
  productImageCount: number;
  productName: string;
  hasReferenceVideo: boolean;
  existingPrompt: string;
}): string => {
  const imgPrefix = params.usesAtMentionTokens ? '@image' : 'Image ';
  const vidPrefix = params.usesAtMentionTokens ? '@video' : 'Video ';

  // Skip if prompt already explicitly maps Image 2 / @image2 or higher
  if (/(?:@?image\s*2\b)/i.test(params.existingPrompt)) {
    return '';
  }
  // Also skip if there are no separate product images and the prompt already maps @image1 + @video1
  if (
    params.productImageCount === 0 &&
    /(?:@?image\s*1\b)/i.test(params.existingPrompt) &&
    /(?:@?video\s*1\b)/i.test(params.existingPrompt)
  ) {
    return '';
  }

  const parts: string[] = [];
  let nextIdx = 1;

  if (params.hasCharacterSheet) {
    parts.push(
      `${imgPrefix}${nextIdx} is the character sheet of the model wearing the full outfit`,
    );
    nextIdx += 1;
  }

  if (params.productImageCount > 0) {
    const tokens: string[] = [];
    for (let i = 0; i < params.productImageCount; i += 1) {
      tokens.push(`${imgPrefix}${nextIdx + i}`);
    }
    parts.push(
      `${tokens.join(', ')} ${tokens.length === 1 ? 'is the exact product photo' : 'are exact product photos'} of "${params.productName}" (match every front/back graphic, logo, placement, neckline, and fabric detail)`,
    );
  }

  if (params.hasReferenceVideo) {
    parts.push(
      `${vidPrefix}1 is the reference video (preserve exact camera angles, subject motion, shot transitions, and pacing)`,
    );
  }

  if (parts.length === 0) return '';
  return `Reference inputs: ${parts.join('; ')}.`;
};

type StudioKitAssetItem = DeliveryStudioProductKitEntity['assetsJson'][number];

const selectKitAssetsForRequest = (
  kit: DeliveryStudioProductKitEntity,
  requestedAssetIds: string[] | null,
): StudioKitAssetItem[] => {
  const all = kit.assetsJson ?? [];
  const filtered = requestedAssetIds
    ? all.filter((asset) => requestedAssetIds.includes(asset.id))
    : all;
  return filtered.length > 0 ? filtered : all.slice(0, 3);
};

export const describeKitAssetLabel = (params: {
  kitName: string;
  item: StudioKitAssetItem;
  isMultiProduct: boolean;
  fallbackIndex: number;
}): string => {
  const base =
    params.item.label ||
    params.item.role ||
    `${params.isMultiProduct ? 'Image' : 'Product Image'} ${params.fallbackIndex}`;
  return params.isMultiProduct ? `${params.kitName} - ${base}` : base;
};

// Token order must mirror job processing: character sheets (plus any extra
// reference assets), product photos, then avatar photos. Avatar slots are
// reserved before products so a cast member is never silently dropped by the
// model's reference-image limit.
export const planStudioVideoReferences = (params: {
  imgPrefix: string;
  maxRefImages: number;
  characterAssets: DeliveryStudioAssetEntity[];
  extraReferenceAssets?: DeliveryStudioAssetEntity[];
  castingPresets: DeliveryStudioPresetEntity[];
  productKits: DeliveryStudioProductKitEntity[];
  requestedAssetIds: string[] | null;
  castOutfitAssignments?: StudioCastOutfitAssignment[] | null;
}) => {
  const seenShas = new Set<string>();
  const takeUnique = (assets: DeliveryStudioAssetEntity[], limit: number) => {
    const taken: DeliveryStudioAssetEntity[] = [];
    for (const asset of assets) {
      if (taken.length >= limit) break;
      if (asset.sha256 && seenShas.has(asset.sha256)) continue;
      if (asset.sha256) seenShas.add(asset.sha256);
      taken.push(asset);
    }
    return taken;
  };

  const plannedChars = takeUnique(params.characterAssets, params.maxRefImages);
  const plannedExtras = takeUnique(
    params.extraReferenceAssets ?? [],
    params.maxRefImages - plannedChars.length,
  );
  const leadingCount = plannedChars.length + plannedExtras.length;

  const avatarCandidates = shouldStageAvatarReferences({
    characterSheetCount: leadingCount,
    avatarCount: params.castingPresets.length,
  })
    ? params.castingPresets.filter((preset) => {
        const config = preset.configJson;
        return Boolean(
          config?.referenceImageStorageKey &&
          config.referenceImageMimeType &&
          config.referenceImageSha256,
        );
      })
    : [];
  const avatarCandidateShas = new Set<string>();
  const uniqueAvatars = avatarCandidates.filter((preset) => {
    const sha = preset.configJson?.referenceImageSha256 ?? '';
    if (avatarCandidateShas.has(sha)) return false;
    avatarCandidateShas.add(sha);
    return true;
  });
  const reservedAvatarSlots = Math.min(
    uniqueAvatars.length,
    Math.max(0, params.maxRefImages - leadingCount),
  );

  const pickedPerKit = pickKitAssetsForStaging({
    kitAssetLists: params.productKits.map((kit) =>
      selectKitAssetsForRequest(kit, params.requestedAssetIds),
    ),
    budget: params.maxRefImages - leadingCount - reservedAvatarSlots,
    seenShas,
    balanced: true,
  });
  const productCount = pickedPerKit.flat().length;

  const stagedAvatars: DeliveryStudioPresetEntity[] = [];
  for (const preset of uniqueAvatars) {
    if (
      leadingCount + productCount + stagedAvatars.length >=
      params.maxRefImages
    ) {
      break;
    }
    const sha = preset.configJson?.referenceImageSha256 ?? '';
    if (seenShas.has(sha)) continue;
    seenShas.add(sha);
    stagedAvatars.push(preset);
  }

  const isMultiProduct = params.productKits.length > 1;
  let nextIndex = leadingCount;
  const plannedKitAssets: Array<
    StudioKitAssetItem & {
      productKitId: string;
      kitName: string;
      token: string;
    }
  > = [];
  const productGroups: StudioVideoProductGroup[] = [];
  params.productKits.forEach((kit, kitIndex) => {
    const images: StudioVideoProductGroup['images'] = [];
    for (const item of pickedPerKit[kitIndex]) {
      nextIndex += 1;
      const token = `${params.imgPrefix}${nextIndex}`;
      plannedKitAssets.push({
        ...item,
        productKitId: kit.id,
        kitName: kit.name,
        token,
      });
      images.push({ token, view: describeProductImageView(item.role) });
    }
    if (images.length > 0) productGroups.push({ name: kit.name, images });
  });

  const avatarTokens = stagedAvatars.map(() => {
    nextIndex += 1;
    return `${params.imgPrefix}${nextIndex}`;
  });

  const isCastMode = stagedAvatars.length > 0 || plannedChars.length > 1;
  const castMembers = isCastMode
    ? [
        ...plannedChars.map((asset, index) => ({
          id: asset.id,
          token: `${params.imgPrefix}${index + 1}`,
          name: asset.title || `Character ${index + 1}`,
          source: 'CHARACTER_SHEET' as const,
        })),
        ...stagedAvatars.map((preset, index) => ({
          id: preset.id,
          token: avatarTokens[index],
          name: preset.name || `Avatar ${index + 1}`,
          source: 'AVATAR' as const,
        })),
      ]
    : [];

  const wornKits = params.productKits.filter(
    (_, kitIndex) => pickedPerKit[kitIndex].length > 0,
  );
  const kitNameById = new Map(wornKits.map((kit) => [kit.id, kit.name]));
  const outfits = resolveCastOutfits({
    castIds: castMembers.map((member) => member.id),
    productKitIds: wornKits.map((kit) => kit.id),
    assignments: params.castOutfitAssignments,
  });
  const cast: StudioVideoCastMember[] = castMembers.map((member) => ({
    token: member.token,
    name: member.name,
    source: member.source,
    wears: (outfits.get(member.id) ?? [])
      .map((kitId) => kitNameById.get(kitId))
      .filter((name): name is string => Boolean(name)),
  }));

  return {
    plannedChars,
    plannedExtras,
    plannedKitAssets,
    stagedAvatars,
    avatarTokens,
    productGroups,
    cast,
    isMultiProduct,
    castAssignmentLines: isCastMode
      ? buildCastAssignmentLines({ cast, products: productGroups })
      : [],
  };
};

export type StudioProviderConfigDTO = {
  wavespeedConfigured: boolean;
  wavespeedKeyLast4: string | null;
  wavespeedEnabled: boolean;
  wavespeedVerifiedAt: string | null;
  wavespeedLastError: string | null;
  kieConfigured: boolean;
  kieKeyLast4: string | null;
  kieEnabled: boolean;
  kieVerifiedAt: string | null;
  kieLastError: string | null;
  geminiConfigured: boolean;
  geminiKeyLast4: string | null;
  geminiModelId: string | null;
  geminiAvailableModels: StudioGeminiModelOption[];
  geminiSource: 'STUDIO_KEY' | 'ADMIN_CONFIG' | 'ENV' | null;
  geminiVerifiedAt: string | null;
  geminiLastError: string | null;
  defaultRoutingMode: StudioRoutingMode;
  defaultImageModel: string;
  defaultVideoModel: string;
  maxConcurrentJobs: number;
  updatedAt: string | null;
};

@Injectable()
export class DeliveryStudioService {
  private readonly logger = new Logger(DeliveryStudioService.name);
  private readonly activeJobExecutions = new Set<string>();

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly delivery: DeliveryService,
    private readonly companies: DeliveryClientSetupSourceService,
    private readonly encryption: SecretEncryptionService,
    private readonly twentyConfig: TwentyConfigService,
    private readonly storage: FileStorageDriverFactory,
    private readonly probe: DeliveryMediaProbeService,
    private readonly router: DeliveryStudioProviderRouterService,
    private readonly deliverables: DeliveryDeliverablesService,
    private readonly videoHooks: DeliveryVideoHooksService,
    @InjectMessageQueue(MessageQueue.aiQueue)
    private readonly aiQueue: MessageQueueService,
    @Optional() private readonly driveService?: DeliveryDriveService,
    @Optional() private readonly promptAi?: DeliveryStudioPromptAiService,
    @Optional() private readonly credits?: DeliveryStudioCreditsService,
  ) {}

  private resolvePrimaryProviderForPricing(
    routingMode: StudioRoutingMode,
    providerConfig: DeliveryStudioProviderConfigEntity | null,
  ): StudioProviderId {
    if (routingMode === 'KIE_ONLY') return 'kie';
    if (routingMode === 'WAVESPEED_ONLY') return 'wavespeed';
    const hasWaveSpeed = Boolean(
      (providerConfig?.wavespeedEnabled ?? true) &&
      providerConfig?.wavespeedKeyLast4,
    );
    const hasKie = Boolean(
      (providerConfig?.kieEnabled ?? true) && providerConfig?.kieKeyLast4,
    );
    if (!hasWaveSpeed && hasKie) return 'kie';
    return 'wavespeed';
  }

  private identity(auth: WorkspaceAuthContext) {
    if (auth.type !== 'user' || !auth.workspaceMemberId) {
      throw new ForbiddenException('Sign in to access AI Studio.');
    }
    return {
      workspaceId: auth.workspace.id,
      memberId: auth.workspaceMemberId,
      userWorkspaceId: auth.userWorkspaceId,
    };
  }

  private async resolveActor(
    manager: EntityManager,
    id: { workspaceId: string; memberId: string; userWorkspaceId: string },
  ) {
    const workspace = await manager
      .getRepository(WorkspaceEntity)
      .findOneByOrFail({ id: id.workspaceId });
    return this.delivery.actor(
      workspace,
      id.memberId,
      id.userWorkspaceId,
      manager,
    );
  }

  private signedMediaPath(
    workspaceId: string,
    kind:
      | 'ref-video'
      | 'ref-thumb'
      | 'product-asset'
      | 'studio-asset'
      | 'studio-thumb'
      | 'preset-thumb'
      | 'brand-logo',
    id: string,
    subId?: string,
    cacheVersion?: string | null,
  ): string {
    const secret = this.twentyConfig.get('APP_SECRET') || '';
    const token = signStudioMediaToken(secret, {
      w: workspaceId,
      t: kind,
      id,
      ...(subId ? { subId } : {}),
    });
    const base = `/delivery-studio/media/${kind}/${encodeURIComponent(id)}`;
    const versionSuffix = cacheVersion
      ? `&v=${encodeURIComponent(cacheVersion)}`
      : '';
    return subId
      ? `${base}/${encodeURIComponent(subId)}?token=${encodeURIComponent(token)}${versionSuffix}`
      : `${base}?token=${encodeURIComponent(token)}${versionSuffix}`;
  }

  private readDecryptedGeminiKeyFromConfig(
    workspaceId: string,
    geminiCfg: StudioGeminiConfigSetting | null | undefined,
  ): string | null {
    const encrypted = geminiCfg?.encryptedApiKey;
    if (!encrypted) return null;
    try {
      return this.encryption.decryptVersionedOrThrow(
        encrypted as EncryptedString,
        { workspaceId },
      );
    } catch (err) {
      this.logger.warn(
        `Failed to decrypt studio Gemini API key for workspace ${workspaceId}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  private async listGeminiPromptModels(
    decryptedGeminiKey?: string | null,
  ): Promise<StudioGeminiModelOption[]> {
    if (typeof this.promptAi?.listAvailableGeminiModels === 'function') {
      try {
        return await this.promptAi.listAvailableGeminiModels(
          decryptedGeminiKey,
        );
      } catch {
        // fall back to curated list
      }
    }
    return CURATED_GEMINI_PROMPT_MODELS;
  }

  private mapProviderConfig(
    row: DeliveryStudioProviderConfigEntity | null,
    geminiCfg?: StudioGeminiConfigSetting | null,
    geminiStatus?: StudioGeminiStatus | null,
    geminiAvailableModels?: StudioGeminiModelOption[] | null,
  ): StudioProviderConfigDTO {
    const preferredModelId = normalizeGeminiModelId(geminiCfg?.modelId);
    const status = geminiStatus ??
      this.promptAi?.getGeminiStatus(
        geminiCfg?.encryptedApiKey ? '__configured__' : null,
        preferredModelId,
      ) ?? {
        configured: Boolean(geminiCfg?.keyLast4),
        modelId: geminiCfg?.keyLast4
          ? (preferredModelId ?? 'gemini-2.5-flash')
          : preferredModelId,
        source: geminiCfg?.keyLast4 ? ('STUDIO_KEY' as const) : null,
      };
    return {
      wavespeedConfigured: Boolean(row?.wavespeedKeyLast4),
      wavespeedKeyLast4: row?.wavespeedKeyLast4 ?? null,
      wavespeedEnabled: row?.wavespeedEnabled ?? true,
      wavespeedVerifiedAt: row?.wavespeedVerifiedAt
        ? row.wavespeedVerifiedAt.toISOString()
        : null,
      wavespeedLastError: row?.wavespeedLastError ?? null,
      kieConfigured: Boolean(row?.kieKeyLast4),
      kieKeyLast4: row?.kieKeyLast4 ?? null,
      kieEnabled: row?.kieEnabled ?? true,
      kieVerifiedAt: row?.kieVerifiedAt
        ? row.kieVerifiedAt.toISOString()
        : null,
      kieLastError: row?.kieLastError ?? null,
      geminiConfigured: status.configured,
      geminiKeyLast4: geminiCfg?.keyLast4 ?? null,
      geminiModelId: status.modelId ?? preferredModelId,
      geminiAvailableModels:
        geminiAvailableModels && geminiAvailableModels.length > 0
          ? geminiAvailableModels
          : CURATED_GEMINI_PROMPT_MODELS,
      geminiSource: status.source,
      geminiVerifiedAt: geminiCfg?.verifiedAt ?? null,
      geminiLastError: geminiCfg?.lastError ?? null,
      defaultRoutingMode: row?.defaultRoutingMode ?? 'AUTO_FAILOVER',
      defaultImageModel: row?.defaultImageModel ?? 'nano-banana-2.1',
      defaultVideoModel: row?.defaultVideoModel ?? 'seedance-2.5',
      maxConcurrentJobs: row?.maxConcurrentJobs ?? 4,
      updatedAt: row?.updatedAt ? row.updatedAt.toISOString() : null,
    };
  }

  private mapReferenceVideo(
    row: DeliveryStudioReferenceVideoEntity,
    usageCounts?: { totalCount: number; clientCount: number },
  ) {
    const versionTag = row.sha256 ? row.sha256.slice(0, 12) : undefined;
    const savedAnalysis = row.mediaMeta?.aiVideoAnalysis;
    const validAnalysis =
      savedAnalysis &&
      savedAnalysis.analysisText &&
      (!row.sha256 || savedAnalysis.sha256 === row.sha256)
        ? {
            analysisText: savedAnalysis.analysisText,
            modelId: savedAnalysis.modelId,
            analyzedAt: savedAnalysis.analyzedAt,
            mode: savedAnalysis.mode,
          }
        : null;
    return {
      id: row.id,
      companyId: row.companyId,
      projectId: row.projectId,
      title: row.title,
      notes: row.notes,
      tags: row.tagsJson ?? [],
      originalFileName: row.originalFileName,
      mimeType: row.mimeType,
      sizeBytes: Number(row.sizeBytes ?? 0),
      mediaMeta: row.mediaMeta ?? {},
      aiVideoAnalysis: validAnalysis,
      streamPath: this.signedMediaPath(
        row.workspaceId,
        'ref-video',
        row.id,
        undefined,
        versionTag,
      ),
      thumbnailPath: row.thumbnailKey
        ? this.signedMediaPath(
            row.workspaceId,
            'ref-thumb',
            row.id,
            undefined,
            versionTag,
          )
        : null,
      usageCount: usageCounts?.totalCount ?? 0,
      clientUsageCount: usageCounts?.clientCount ?? 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private mapProductKit(row: DeliveryStudioProductKitEntity) {
    return {
      id: row.id,
      companyId: row.companyId,
      projectId: row.projectId,
      name: row.name,
      sku: row.sku,
      category: row.category,
      notes: row.notes,
      tags: row.tagsJson ?? [],
      assets: (row.assetsJson ?? []).map((item) => {
        const cached = item.aiVisualAnalysis;
        const validCached =
          cached &&
          cached.description &&
          (!item.sha256 || cached.sha256 === item.sha256)
            ? cached
            : null;
        return {
          id: item.id,
          role: item.role,
          label: item.label,
          originalFileName: item.originalFileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          imagePath: this.signedMediaPath(
            row.workspaceId,
            'product-asset',
            row.id,
            item.id,
          ),
          hasAiAnalysis: Boolean(validCached),
          aiAnalysisDescription: validCached?.description ?? null,
          createdAt: item.createdAt,
        };
      }),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private mapPreset(row: DeliveryStudioPresetEntity) {
    const hasRefImg =
      typeof row.configJson?.referenceImageStorageKey === 'string' &&
      row.configJson.referenceImageStorageKey.length > 0;
    return {
      id: row.id,
      companyId: row.companyId,
      projectId: row.projectId,
      kind: row.kind,
      name: row.name,
      description: row.description,
      masterPrompt: row.masterPrompt,
      configJson: row.configJson ?? {},
      examplesJson: row.examplesJson ?? [],
      tags: row.tagsJson ?? [],
      isDefault: row.isDefault,
      thumbnailPath: hasRefImg
        ? this.signedMediaPath(row.workspaceId, 'preset-thumb', row.id)
        : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private hydrateApiRequestSnapshot(
    workspaceId: string,
    raw: unknown,
  ): StudioApiRequestSnapshot | null {
    if (!raw || typeof raw !== 'object') return null;
    const snap = raw as StudioApiRequestSnapshot;
    const images: StudioApiInputImageRef[] = Array.isArray(snap.images)
      ? snap.images.map((img) => ({
          ...img,
          mediaPath: img.sourceRef
            ? this.signedMediaPath(
                workspaceId,
                img.sourceRef.mediaKind,
                img.sourceRef.id,
                img.sourceRef.subId,
              )
            : (img.mediaPath ?? null),
        }))
      : [];
    const videos: StudioApiInputVideoRef[] = Array.isArray(snap.videos)
      ? snap.videos.map((vid) => ({
          ...vid,
          mediaPath: vid.sourceRef
            ? this.signedMediaPath(
                workspaceId,
                vid.sourceRef.mediaKind,
                vid.sourceRef.id,
                vid.sourceRef.subId,
              )
            : (vid.mediaPath ?? null),
          thumbnailPath: vid.thumbRef
            ? this.signedMediaPath(
                workspaceId,
                vid.thumbRef.mediaKind,
                vid.thumbRef.id,
                vid.thumbRef.subId,
              )
            : (vid.thumbnailPath ?? null),
        }))
      : [];

    return {
      ...snap,
      images,
      videos,
    };
  }

  private mapAsset(row: DeliveryStudioAssetEntity) {
    const rawMeta = (row.metadataJson ?? {}) as Record<string, unknown>;
    const hydratedApiRequest = this.hydrateApiRequestSnapshot(
      row.workspaceId,
      rawMeta.apiRequest,
    );
    const metadata = hydratedApiRequest
      ? { ...rawMeta, apiRequest: hydratedApiRequest }
      : rawMeta;
    const rawCached = rawMeta.aiVisualAnalysis as
      | StudioCachedImageAnalysis
      | undefined
      | null;
    const validCached =
      rawCached &&
      typeof rawCached.description === 'string' &&
      rawCached.description.length > 0 &&
      (!row.sha256 || rawCached.sha256 === row.sha256)
        ? rawCached
        : null;
    return {
      id: row.id,
      companyId: row.companyId,
      projectId: row.projectId,
      kind: row.kind,
      productKitId: row.productKitId,
      referenceVideoId: row.referenceVideoId,
      characterAssetId: row.characterAssetId,
      presetId: row.presetId,
      jobId: row.jobId,
      title: row.title,
      promptUsed: row.promptUsed,
      modelKey: row.modelKey,
      providerUsed: row.providerUsed,
      mimeType: row.mimeType,
      sizeBytes: Number(row.sizeBytes ?? 0),
      mediaMeta: row.mediaMeta ?? {},
      approved: row.approved,
      deliverableId: row.deliverableId,
      hookProjectId: row.hookProjectId,
      tags: row.tagsJson ?? [],
      metadata,
      hasAiAnalysis: Boolean(validCached),
      aiAnalysisDescription: validCached?.description ?? null,
      mediaPath: this.signedMediaPath(row.workspaceId, 'studio-asset', row.id),
      thumbnailPath: row.thumbnailKey
        ? this.signedMediaPath(row.workspaceId, 'studio-thumb', row.id)
        : row.kind === 'CHARACTER_SHEET'
          ? this.signedMediaPath(row.workspaceId, 'studio-asset', row.id)
          : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private mapProviderRatesToCredits(rates?: {
    perImage?: Record<string, number>;
    perSecWithoutRefVideo?: Record<string, number>;
    perSecWithRefVideo?: Record<string, number>;
  }) {
    if (!rates) return undefined;
    const convertMap = (m?: Record<string, number>) => {
      if (!m) return undefined;
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(m)) {
        out[k] = usdToStudioCredits(v);
      }
      return out;
    };
    return {
      perImage: convertMap(rates.perImage),
      perSecWithoutRefVideo: convertMap(rates.perSecWithoutRefVideo),
      perSecWithRefVideo: convertMap(rates.perSecWithRefVideo),
    };
  }

  private sanitizeCatalogForRole(isAdmin: boolean) {
    return STUDIO_MODEL_CATALOG.map((model) => {
      const providerCreditRates = model.pricing.providerRates
        ? {
            wavespeed: this.mapProviderRatesToCredits(
              model.pricing.providerRates.wavespeed,
            ),
            kie: this.mapProviderRatesToCredits(
              model.pricing.providerRates.kie,
            ),
          }
        : undefined;

      return {
        ...model,
        pricing: {
          unit: model.pricing.unit,
          baseRateCredits: usdToStudioCredits(model.pricing.baseRateUsd),
          resolutionMultipliers: model.pricing.resolutionMultipliers,
          billsInputVideoDuration: model.pricing.billsInputVideoDuration,
          inputVideoDurationWeight: model.pricing.inputVideoDurationWeight,
          minRefVideoRatioOfOutput: model.pricing.minRefVideoRatioOfOutput,
          providerCreditRates,
          ...(isAdmin
            ? {
                baseRateUsd: model.pricing.baseRateUsd,
                providerRates: model.pricing.providerRates,
              }
            : {}),
        },
      };
    });
  }

  private mapJob(row: DeliveryStudioJobEntity, includeUsd = false) {
    const payload = (row.inputPayloadJson ?? {}) as Record<string, unknown>;
    const apiRequest = this.hydrateApiRequestSnapshot(
      row.workspaceId,
      payload.apiRequest,
    );
    const estimatedUsdNum = Number(row.estimatedCostUsd ?? 0);
    const actualUsdNum =
      row.actualCostUsd != null ? Number(row.actualCostUsd) : null;
    return {
      id: row.id,
      batchId: row.batchId,
      companyId: row.companyId,
      projectId: row.projectId,
      jobKind: row.jobKind,
      title: row.title,
      modelKey: row.modelKey,
      routingMode: row.routingMode,
      providerUsed: row.providerUsed,
      failoverTriggered: row.failoverTriggered,
      status: row.status,
      progress: row.progress,
      estimatedCredits: usdToStudioCredits(estimatedUsdNum),
      actualCredits:
        actualUsdNum != null ? usdToStudioCredits(actualUsdNum) : null,
      estimatedCostUsd: includeUsd ? row.estimatedCostUsd : null,
      actualCostUsd: includeUsd ? row.actualCostUsd : null,
      attempts: row.attemptsJson ?? [],
      outputAssetIds: row.outputAssetIdsJson ?? [],
      externalTaskId: row.externalTaskId,
      errorMessage: row.errorMessage,
      apiRequest,
      startedAt: row.startedAt ? row.startedAt.toISOString() : null,
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async ensureStarterPresets(
    manager: EntityManager,
    workspaceId: string,
    memberId: string,
  ) {
    if (typeof manager.query === 'function') {
      await manager
        .query('SELECT pg_advisory_xact_lock(hashtext($1))', [
          `studio-starter-presets:${workspaceId}`,
        ])
        .catch(() => undefined);
    }
    const repo = manager.getRepository(DeliveryStudioPresetEntity);
    const existing = await repo.find({
      where: { workspaceId },
      select: { id: true, kind: true, name: true },
    });

    const existingKinds = new Set(existing.map((row) => row.kind));
    const existingNamesByKind = new Set(
      existing.map((row) => `${row.kind}::${row.name.toLowerCase()}`),
    );

    const missingSeeds = STARTER_STUDIO_PRESETS.filter((seed) => {
      if (existing.length === 0) return true;
      // Seed ENVIRONMENT library and starter Avatar presets for existing workspaces seamlessly
      if (seed.kind === 'ENVIRONMENT' && !existingKinds.has('ENVIRONMENT')) {
        return true;
      }
      if (
        seed.kind === 'CASTING_PERSONA' &&
        existing.filter((r) => r.kind === 'CASTING_PERSONA').length <= 1 &&
        !existingNamesByKind.has(`${seed.kind}::${seed.name.toLowerCase()}`)
      ) {
        return true;
      }
      if (
        seed.kind === 'END_SCREEN' &&
        existing.filter((r) => r.kind === 'END_SCREEN').length < 4 &&
        !existingNamesByKind.has(`${seed.kind}::${seed.name.toLowerCase()}`)
      ) {
        return true;
      }
      return false;
    });

    if (missingSeeds.length === 0) return;

    const entities = missingSeeds.map((seed) =>
      repo.create({
        workspaceId,
        companyId: null,
        projectId: null,
        kind: seed.kind,
        name: seed.name,
        description: seed.description,
        masterPrompt: seed.masterPrompt,
        configJson: seed.configJson,
        examplesJson: seed.examplesJson,
        tagsJson: seed.tagsJson,
        isDefault: seed.isDefault && !existingKinds.has(seed.kind),
        archived: false,
        createdById: memberId,
      }),
    );
    await repo.save(entities);
  }

  private async readBrandNotesSnippet(
    manager: EntityManager,
    workspaceId: string,
    projectId: string | null | undefined,
  ): Promise<string> {
    if (!projectId) return '';
    try {
      const ctx = await readDeliveryKnowledgeContext(
        manager,
        workspaceId,
        projectId,
      );
      if (!ctx.sources.length) return '';
      return ctx.sources
        .slice(0, 3)
        .map((s) => `${s.title}: ${s.knowledge.slice(0, 400)}`)
        .join(' | ');
    } catch {
      return '';
    }
  }

  // =========================================================================
  // 1. Provider & API Key Configuration (Encrypted in DB)
  // =========================================================================

  async getProviderConfig(
    auth: WorkspaceAuthContext,
  ): Promise<StudioProviderConfigDTO> {
    const id = this.identity(auth);
    const { row, ops } = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const [configRow, opsRow] = await Promise.all([
        manager
          .getRepository(DeliveryStudioProviderConfigEntity)
          .findOne({ where: { workspaceId: id.workspaceId } }),
        manager
          .getRepository(DeliveryOperationsEntity)
          .findOneBy({ workspaceId: id.workspaceId }),
      ]);
      return { row: configRow, ops: opsRow };
    });
    const geminiCfg = ops?.state?.studioGeminiConfig ?? null;
    const decryptedGeminiKey = this.readDecryptedGeminiKeyFromConfig(
      id.workspaceId,
      geminiCfg,
    );
    const geminiStatus = this.promptAi?.getGeminiStatus(
      decryptedGeminiKey,
      geminiCfg?.modelId ?? null,
    );
    const geminiAvailableModels =
      await this.listGeminiPromptModels(decryptedGeminiKey);
    return this.mapProviderConfig(
      row,
      geminiCfg,
      geminiStatus,
      geminiAvailableModels,
    );
  }

  async saveProviderConfig(
    auth: WorkspaceAuthContext,
    rawInput: unknown,
  ): Promise<StudioProviderConfigDTO> {
    const parsed = saveProviderConfigSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid provider settings.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);

    const { saved, geminiCfg } = await this.dataSource.transaction(
      async (manager) => {
        const actor = await this.resolveActor(manager, id);
        if (!actor.isManager && !actor.isAdmin) {
          throw new ForbiddenException(
            'Only workspace managers or admins can configure AI Studio API keys.',
          );
        }

        const repo = manager.getRepository(DeliveryStudioProviderConfigEntity);
        let row = await repo
          .createQueryBuilder('cfg')
          .addSelect('cfg.encryptedWavespeedKey')
          .addSelect('cfg.encryptedKieKey')
          .where('cfg."workspaceId" = :workspaceId', {
            workspaceId: id.workspaceId,
          })
          .getOne();

        if (!row) {
          row = repo.create({
            workspaceId: id.workspaceId,
            defaultRoutingMode: 'AUTO_FAILOVER',
            defaultImageModel: 'nano-banana-2.1',
            defaultVideoModel: 'seedance-2.5',
            maxConcurrentJobs: 4,
          });
        }

        if (input.clearWavespeedKey) {
          row.encryptedWavespeedKey = null;
          row.wavespeedKeyLast4 = null;
          row.wavespeedVerifiedAt = null;
          row.wavespeedLastError = null;
        } else if (input.wavespeedApiKey && input.wavespeedApiKey.trim()) {
          const clean = input.wavespeedApiKey.trim();
          row.encryptedWavespeedKey = this.encryption.encryptVersioned(
            clean as PlaintextString,
            { workspaceId: id.workspaceId },
          );
          row.wavespeedKeyLast4 = clean.slice(-4);
          row.wavespeedVerifiedAt = null;
          row.wavespeedLastError = null;
        }

        if (input.clearKieKey) {
          row.encryptedKieKey = null;
          row.kieKeyLast4 = null;
          row.kieVerifiedAt = null;
          row.kieLastError = null;
        } else if (input.kieApiKey && input.kieApiKey.trim()) {
          const clean = input.kieApiKey.trim();
          row.encryptedKieKey = this.encryption.encryptVersioned(
            clean as PlaintextString,
            { workspaceId: id.workspaceId },
          );
          row.kieKeyLast4 = clean.slice(-4);
          row.kieVerifiedAt = null;
          row.kieLastError = null;
        }

        if (input.wavespeedEnabled !== undefined) {
          row.wavespeedEnabled = input.wavespeedEnabled;
        }
        if (input.kieEnabled !== undefined) {
          row.kieEnabled = input.kieEnabled;
        }
        if (input.defaultRoutingMode !== undefined) {
          row.defaultRoutingMode = input.defaultRoutingMode;
        }
        if (input.defaultImageModel !== undefined) {
          row.defaultImageModel = input.defaultImageModel;
        }
        if (input.defaultVideoModel !== undefined) {
          row.defaultVideoModel = input.defaultVideoModel;
        }
        if (input.maxConcurrentJobs !== undefined) {
          row.maxConcurrentJobs = input.maxConcurrentJobs;
        }
        row.updatedById = id.memberId;

        const persisted = await repo.save(row);

        const opsRepo = manager.getRepository(DeliveryOperationsEntity);
        let ops = await opsRepo.findOne({
          where: { workspaceId: id.workspaceId },
        });
        let nextGeminiCfg: StudioGeminiConfigSetting | null =
          ops?.state?.studioGeminiConfig ?? null;

        const wantsGeminiUpdate =
          Boolean(input.clearGeminiKey) ||
          Boolean(input.geminiApiKey && input.geminiApiKey.trim()) ||
          input.geminiModelId !== undefined;

        if (wantsGeminiUpdate) {
          if (!ops) {
            ops = opsRepo.create({
              workspaceId: id.workspaceId,
              state: newDeliveryOperations(),
            });
          }
          const existingModelId = nextGeminiCfg?.modelId ?? null;
          const resolvedModelId =
            input.geminiModelId !== undefined
              ? normalizeGeminiModelId(input.geminiModelId)
              : existingModelId;

          if (input.clearGeminiKey) {
            nextGeminiCfg = {
              encryptedApiKey: null,
              keyLast4: null,
              modelId: resolvedModelId,
              verifiedAt: null,
              lastError: null,
              updatedAt: new Date().toISOString(),
            };
          } else if (input.geminiApiKey && input.geminiApiKey.trim()) {
            const clean = input.geminiApiKey.trim();
            nextGeminiCfg = {
              encryptedApiKey: this.encryption.encryptVersioned(
                clean as PlaintextString,
                { workspaceId: id.workspaceId },
              ),
              keyLast4: clean.slice(-4),
              modelId: resolvedModelId,
              verifiedAt: null,
              lastError: null,
              updatedAt: new Date().toISOString(),
            };
          } else {
            nextGeminiCfg = {
              encryptedApiKey: nextGeminiCfg?.encryptedApiKey ?? null,
              keyLast4: nextGeminiCfg?.keyLast4 ?? null,
              modelId: resolvedModelId,
              verifiedAt: nextGeminiCfg?.verifiedAt ?? null,
              lastError: nextGeminiCfg?.lastError ?? null,
              updatedAt: new Date().toISOString(),
            };
          }
          ops.state = {
            ...newDeliveryOperations(),
            ...(ops.state ?? {}),
            studioGeminiConfig: nextGeminiCfg ?? undefined,
          };
          await opsRepo.save(ops);
        }

        await recordOtogrowActivity(manager, {
          workspaceId: id.workspaceId,
          actorId: id.memberId,
          category: 'CREATIVE',
          action: 'STUDIO_PROVIDER_CONFIG_UPDATED',
          outcome: 'RECORDED',
          summary: `Updated AI Studio provider settings (routing: ${persisted.defaultRoutingMode}).`,
          sourceType: 'settings',
          sourceId: persisted.id,
          changes: [],
        });

        return { saved: persisted, geminiCfg: nextGeminiCfg };
      },
    );

    const decryptedGeminiKey = this.readDecryptedGeminiKeyFromConfig(
      id.workspaceId,
      geminiCfg,
    );
    const geminiStatus = this.promptAi?.getGeminiStatus(
      decryptedGeminiKey,
      geminiCfg?.modelId ?? null,
    );
    const geminiAvailableModels =
      await this.listGeminiPromptModels(decryptedGeminiKey);
    return this.mapProviderConfig(
      saved,
      geminiCfg,
      geminiStatus,
      geminiAvailableModels,
    );
  }

  async testProviderConnection(
    auth: WorkspaceAuthContext,
    provider: StudioProviderId | 'gemini',
    rawApiKey?: string | null,
  ): Promise<{
    ok: boolean;
    message: string;
    config: StudioProviderConfigDTO;
  }> {
    const id = this.identity(auth);
    if (
      provider !== 'wavespeed' &&
      provider !== 'kie' &&
      provider !== 'gemini'
    ) {
      throw new BadRequestException(
        'Provider must be "wavespeed", "kie", or "gemini".',
      );
    }

    if (provider === 'gemini') {
      const { keyToTest, hadStoredKey, preferredModelId } =
        await this.dataSource.transaction(async (manager) => {
          await this.resolveActor(manager, id);
          const ops = await manager
            .getRepository(DeliveryOperationsEntity)
            .findOneBy({ workspaceId: id.workspaceId });
          const savedModelId = ops?.state?.studioGeminiConfig?.modelId ?? null;
          if (rawApiKey && rawApiKey.trim()) {
            return {
              keyToTest: rawApiKey.trim(),
              hadStoredKey: false,
              preferredModelId: savedModelId,
            };
          }
          const decrypted = this.readDecryptedGeminiKeyFromConfig(
            id.workspaceId,
            ops?.state?.studioGeminiConfig,
          );
          if (decrypted) {
            return {
              keyToTest: decrypted,
              hadStoredKey: true,
              preferredModelId: savedModelId,
            };
          }
          const fallbackEnvKey =
            this.twentyConfig.get('GOOGLE_API_KEY')?.trim() ||
            process.env.GOOGLE_API_KEY?.trim() ||
            process.env.GEMINI_API_KEY?.trim() ||
            process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
            null;
          return {
            keyToTest: fallbackEnvKey,
            hadStoredKey: false,
            preferredModelId: savedModelId,
          };
        });

      if (!keyToTest) {
        return {
          ok: false,
          message:
            'No Google Gemini API key configured yet. Paste an AIza… key from Google AI Studio and click Test Key.',
          config: await this.getProviderConfig(auth),
        };
      }

      const check = this.promptAi
        ? await this.promptAi.testGeminiApiKey(keyToTest, preferredModelId)
        : { ok: false, message: 'Prompt AI service is unavailable.' };

      if (hadStoredKey || (rawApiKey && rawApiKey.trim())) {
        await this.dataSource.transaction(async (manager) => {
          const opsRepo = manager.getRepository(DeliveryOperationsEntity);
          const ops = await opsRepo.findOne({
            where: { workspaceId: id.workspaceId },
          });
          if (!ops?.state?.studioGeminiConfig?.encryptedApiKey) return;
          ops.state = {
            ...newDeliveryOperations(),
            ...(ops.state ?? {}),
            studioGeminiConfig: {
              ...ops.state.studioGeminiConfig,
              verifiedAt: check.ok ? new Date().toISOString() : null,
              lastError: check.ok ? null : check.message,
              updatedAt: new Date().toISOString(),
            },
          };
          await opsRepo.save(ops);
        });
      }

      return {
        ok: check.ok,
        message: check.message,
        config: await this.getProviderConfig(auth),
      };
    }

    const keyToTest = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      if (rawApiKey && rawApiKey.trim()) {
        return rawApiKey.trim();
      }
      const row = await manager
        .getRepository(DeliveryStudioProviderConfigEntity)
        .createQueryBuilder('cfg')
        .addSelect('cfg.encryptedWavespeedKey')
        .addSelect('cfg.encryptedKieKey')
        .where('cfg."workspaceId" = :workspaceId', {
          workspaceId: id.workspaceId,
        })
        .getOne();
      const encrypted =
        provider === 'wavespeed'
          ? row?.encryptedWavespeedKey
          : row?.encryptedKieKey;
      if (!encrypted) return null;
      return this.encryption.decryptVersionedOrThrow(
        encrypted as EncryptedString,
        { workspaceId: id.workspaceId },
      );
    });

    if (!keyToTest) {
      return {
        ok: false,
        message: `No ${provider === 'wavespeed' ? 'WaveSpeedAI' : 'Kie.ai'} API key configured yet.`,
        config: await this.getProviderConfig(auth),
      };
    }

    const check = await this.router.verifyProviderKey(provider, keyToTest);

    const { updated, ops } = await this.dataSource.transaction(
      async (manager) => {
        const repo = manager.getRepository(DeliveryStudioProviderConfigEntity);
        const [row, opsRow] = await Promise.all([
          repo.findOne({ where: { workspaceId: id.workspaceId } }),
          manager
            .getRepository(DeliveryOperationsEntity)
            .findOneBy({ workspaceId: id.workspaceId }),
        ]);
        if (!row) return { updated: null, ops: opsRow };
        if (provider === 'wavespeed') {
          row.wavespeedVerifiedAt = check.ok ? new Date() : null;
          row.wavespeedLastError = check.ok ? null : check.message;
        } else {
          row.kieVerifiedAt = check.ok ? new Date() : null;
          row.kieLastError = check.ok ? null : check.message;
        }
        return { updated: await repo.save(row), ops: opsRow };
      },
    );

    const geminiCfg = ops?.state?.studioGeminiConfig ?? null;
    const decryptedGeminiKey = this.readDecryptedGeminiKeyFromConfig(
      id.workspaceId,
      geminiCfg,
    );
    const geminiStatus = this.promptAi?.getGeminiStatus(
      decryptedGeminiKey,
      geminiCfg?.modelId ?? null,
    );
    const geminiAvailableModels =
      await this.listGeminiPromptModels(decryptedGeminiKey);

    return {
      ok: check.ok,
      message: check.message,
      config: this.mapProviderConfig(
        updated,
        geminiCfg,
        geminiStatus,
        geminiAvailableModels,
      ),
    };
  }

  // =========================================================================
  // 2. Full Studio Workspace Read (Multi-Client Tabs + Global Render Queue)
  // =========================================================================

  async getStudioWorkspace(
    auth: WorkspaceAuthContext,
    filter?: { companyId?: string | null; projectId?: string | null },
  ) {
    const id = this.identity(auth);
    const companyId =
      filter?.companyId && isUuidString(filter.companyId)
        ? filter.companyId
        : null;
    const projectId =
      filter?.projectId && isUuidString(filter.projectId)
        ? filter.projectId
        : null;

    const txResult = await this.dataSource.transaction(async (manager) => {
      const actor = await this.resolveActor(manager, id);
      await this.ensureStarterPresets(manager, id.workspaceId, id.memberId);

      const [
        operations,
        providerConfig,
        projects,
        allPresets,
        refVideos,
        productKits,
        assets,
        globalJobs,
      ] = await Promise.all([
        manager
          .getRepository(DeliveryOperationsEntity)
          .findOneBy({ workspaceId: id.workspaceId }),
        manager
          .getRepository(DeliveryStudioProviderConfigEntity)
          .findOne({ where: { workspaceId: id.workspaceId } }),
        manager.getRepository(DeliveryProjectEntity).find({
          where: { workspaceId: id.workspaceId },
          order: { name: 'ASC' },
        }),
        manager.getRepository(DeliveryStudioPresetEntity).find({
          where: { workspaceId: id.workspaceId, archived: false },
          order: { isDefault: 'DESC', updatedAt: 'DESC' },
        }),
        manager.getRepository(DeliveryStudioReferenceVideoEntity).find({
          where: { workspaceId: id.workspaceId, archived: false },
          order: { createdAt: 'DESC' },
          take: 150,
        }),
        companyId
          ? manager.getRepository(DeliveryStudioProductKitEntity).find({
              where: {
                workspaceId: id.workspaceId,
                companyId,
                archived: false,
              },
              order: { updatedAt: 'DESC' },
              take: 100,
            })
          : manager.getRepository(DeliveryStudioProductKitEntity).find({
              where: { workspaceId: id.workspaceId, archived: false },
              order: { updatedAt: 'DESC' },
              take: 100,
            }),
        companyId
          ? manager.getRepository(DeliveryStudioAssetEntity).find({
              where: {
                workspaceId: id.workspaceId,
                companyId,
                archived: false,
              },
              order: { createdAt: 'DESC' },
              take: 160,
            })
          : manager.getRepository(DeliveryStudioAssetEntity).find({
              where: { workspaceId: id.workspaceId, archived: false },
              order: { createdAt: 'DESC' },
              take: 160,
            }),
        manager.getRepository(DeliveryStudioJobEntity).find({
          where: { workspaceId: id.workspaceId },
          order: { createdAt: 'DESC' },
          take: 80,
        }),
      ]);

      const assetRepo = manager.getRepository(DeliveryStudioAssetEntity);
      const refUsageRows =
        typeof assetRepo.createQueryBuilder === 'function'
          ? await assetRepo
              .createQueryBuilder('a')
              .select('a."referenceVideoId"', 'referenceVideoId')
              .addSelect('COUNT(*)', 'totalCount')
              .addSelect(
                companyId
                  ? 'SUM(CASE WHEN a."companyId" = :usageCompanyId THEN 1 ELSE 0 END)'
                  : '0',
                'clientCount',
              )
              .where('a."workspaceId" = :usageWorkspaceId', {
                usageWorkspaceId: id.workspaceId,
              })
              .andWhere('a."referenceVideoId" IS NOT NULL')
              .andWhere('a.kind = :videoKind', { videoKind: 'GENERATED_VIDEO' })
              .andWhere('a."providerUsed" <> :editorProvider', {
                editorProvider: 'editor',
              })
              .andWhere('a.archived = false')
              .setParameters(companyId ? { usageCompanyId: companyId } : {})
              .groupBy('a."referenceVideoId"')
              .getRawMany<{
                referenceVideoId: string;
                totalCount: string | number;
                clientCount: string | number;
              }>()
          : [];

      return {
        actor,
        operations,
        providerConfig,
        projects,
        allPresets,
        refVideos,
        productKits,
        assets,
        globalJobs,
        refUsageRows,
      };
    });

    const {
      actor,
      operations,
      providerConfig,
      projects,
      allPresets,
      refVideos,
      productKits,
      assets,
      globalJobs,
      refUsageRows,
    } = txResult;

    const refUsageMap = new Map<
      string,
      { totalCount: number; clientCount: number }
    >();
    for (const row of refUsageRows) {
      if (!row.referenceVideoId) continue;
      refUsageMap.set(row.referenceVideoId, {
        totalCount: Number(row.totalCount ?? 0) || 0,
        clientCount: Number(row.clientCount ?? 0) || 0,
      });
    }

    // Strictly use Delivery Clients roster (NOT all CRM companies)
    const roster = normalizeClientRoster(operations?.state.clientRoster);
    const engagements = operations?.state.clients?.engagements ?? [];
    const clientTagsMap = operations?.state.clientTags ?? {};
    const effectiveClientIds = resolveEffectiveClientCompanyIds(
      roster,
      projects.map((p) => p.companyId),
      engagements.map((e) => e.companyId),
    );
    const lookupIds = new Set(effectiveClientIds);
    if (companyId) lookupIds.add(companyId);

    const designatedCompanies = lookupIds.size
      ? await this.companies.listByIds(auth, [...lookupIds])
      : [];

    const projectsByCompany = new Map<
      string,
      { id: string; name: string; companyId: string | null }[]
    >();
    for (const proj of projects) {
      if (!proj.companyId) continue;
      const list = projectsByCompany.get(proj.companyId) ?? [];
      list.push({
        id: proj.id,
        name: proj.name,
        companyId: proj.companyId,
      });
      projectsByCompany.set(proj.companyId, list);
    }

    const clients = designatedCompanies
      .map((c) => {
        const tags = normalizeClientTags(clientTagsMap[c.id]);
        const isClothingBrand = tags.some((t) => {
          const normalized = t.trim().toLowerCase();
          return (
            normalized === 'clothing brand' ||
            normalized === 'clothing' ||
            normalized === 'apparel'
          );
        });
        return {
          id: c.id,
          name: c.name,
          tags,
          isClothingBrand,
          projects: projectsByCompany.get(c.id) ?? [],
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    // Keep all shared + client-scoped Avatars, Environments, and Reference Videos accessible
    // so the UI library modals can cleanly filter "All" vs "This client"
    const scopedPresets = allPresets.filter(
      (p) =>
        p.kind === 'CASTING_PERSONA' ||
        p.kind === 'ENVIRONMENT' ||
        ((!p.companyId || p.companyId === companyId) &&
          (!p.projectId || !projectId || p.projectId === projectId)),
    );
    const scopedProductKits = productKits.filter(
      (pk) => !projectId || !pk.projectId || pk.projectId === projectId,
    );
    const scopedAssets = assets.filter(
      (a) => !projectId || !a.projectId || a.projectId === projectId,
    );

    const hookDefaultsMap = operations?.state.studioHookDefaults ?? {};
    const workspaceHookDefault: StudioHookDefaultSetting | null =
      hookDefaultsMap.__workspace__ ?? hookDefaultsMap.default ?? null;
    const clientHookDefault: StudioHookDefaultSetting | null =
      (companyId ? hookDefaultsMap[companyId] : null) ?? null;
    const selectedClientInfo = companyId
      ? (clients.find((c) => c.id === companyId) ?? null)
      : null;

    const geminiCfg = operations?.state.studioGeminiConfig ?? null;
    const decryptedGeminiKey = this.readDecryptedGeminiKeyFromConfig(
      id.workspaceId,
      geminiCfg,
    );
    const geminiStatus = this.promptAi?.getGeminiStatus(
      decryptedGeminiKey,
      geminiCfg?.modelId ?? null,
    );
    const geminiAvailableModels =
      await this.listGeminiPromptModels(decryptedGeminiKey);

    const myCredits = this.credits
      ? await this.credits.getMyCredits(auth).catch(() => null)
      : null;

    const brandLogosMap = operations?.state.clientBrandLogos ?? {};
    const rawSelectedLogo = companyId
      ? (brandLogosMap[companyId] ?? null)
      : null;
    const selectedClientLogo =
      companyId && rawSelectedLogo?.storageKey
        ? {
            companyId,
            fileName: rawSelectedLogo.fileName,
            mimeType: rawSelectedLogo.mimeType,
            sizeBytes: rawSelectedLogo.sizeBytes,
            updatedAt: rawSelectedLogo.updatedAt,
            logoPath: this.signedMediaPath(
              id.workspaceId,
              'brand-logo',
              companyId,
              undefined,
              rawSelectedLogo.updatedAt,
            ),
          }
        : null;

    return {
      isAdmin: actor.isAdmin,
      canManageProviders: actor.isAdmin,
      myCredits,
      catalog: this.sanitizeCatalogForRole(actor.isAdmin),
      hookStylePresets: HOOK_STYLE_PRESETS,
      providerConfig: this.mapProviderConfig(
        providerConfig,
        geminiCfg,
        geminiStatus,
        geminiAvailableModels,
      ),
      clients,
      selectedClientTags: selectedClientInfo?.tags ?? [],
      selectedClientIsClothingBrand: Boolean(
        selectedClientInfo?.isClothingBrand,
      ),
      selectedClientLogo,
      presets: scopedPresets.map((p) => this.mapPreset(p)),
      referenceVideos: refVideos.map((rv) =>
        this.mapReferenceVideo(rv, refUsageMap.get(rv.id)),
      ),
      productKits: scopedProductKits.map((pk) => this.mapProductKit(pk)),
      characterSheets: scopedAssets
        .filter((a) => a.kind === 'CHARACTER_SHEET')
        .map((a) => this.mapAsset(a)),
      generatedVideos: scopedAssets
        .filter((a) => a.kind === 'GENERATED_VIDEO')
        .map((a) => this.mapAsset(a)),
      endScreenImages: scopedAssets
        .filter((a) => a.kind === 'END_SCREEN_IMAGE')
        .map((a) => this.mapAsset(a)),
      endScreenVideos: scopedAssets
        .filter((a) => a.kind === 'END_SCREEN_VIDEO')
        .map((a) => this.mapAsset(a)),
      jobs: globalJobs.map((j) => this.mapJob(j, actor.isAdmin)),
      hookDefault: clientHookDefault ?? workspaceHookDefault,
      hasClientHookDefault: Boolean(clientHookDefault),
    };
  }

  // =========================================================================
  // 3. Dynamic Master Prompt Presets CRUD
  // =========================================================================

  async upsertPreset(auth: WorkspaceAuthContext, rawInput: unknown) {
    const parsed = upsertStudioPresetSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid preset input.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);

    const saved = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioPresetEntity);
      let row: DeliveryStudioPresetEntity | null = null;
      if (input.id) {
        row = await repo.findOne({
          where: { id: input.id, workspaceId: id.workspaceId },
        });
        if (!row) throw new NotFoundException('Preset not found.');
      } else {
        row = repo.create({
          workspaceId: id.workspaceId,
          createdById: id.memberId,
          archived: false,
        });
      }

      row.companyId = input.companyId ?? null;
      row.projectId = input.projectId ?? null;
      row.kind = input.kind as StudioPresetKind;
      row.name = input.name;
      row.description = input.description ?? row.description ?? '';
      row.masterPrompt = input.masterPrompt ?? row.masterPrompt ?? '';
      const existingConfig = (row.configJson ?? {}) as StudioPresetConfig;
      const incomingConfig = input.configJson as StudioPresetConfig | undefined;
      row.configJson = incomingConfig
        ? {
            ...(existingConfig.referenceImageStorageKey
              ? {
                  referenceImageStorageKey:
                    existingConfig.referenceImageStorageKey,
                  referenceImageMimeType: existingConfig.referenceImageMimeType,
                  referenceImageSha256: existingConfig.referenceImageSha256,
                }
              : {}),
            ...incomingConfig,
          }
        : existingConfig;
      row.examplesJson = input.examplesJson ?? row.examplesJson ?? [];
      row.tagsJson = input.tagsJson ?? row.tagsJson ?? [];
      row.isDefault = input.isDefault ?? row.isDefault ?? false;

      const persisted = await repo.save(row);

      if (persisted.isDefault && typeof repo.find === 'function') {
        const siblings = await repo.find({
          where: {
            workspaceId: id.workspaceId,
            kind: persisted.kind,
            archived: false,
          },
        });
        for (const sibling of siblings) {
          if (
            sibling.id !== persisted.id &&
            sibling.isDefault &&
            (sibling.companyId ?? null) === (persisted.companyId ?? null)
          ) {
            sibling.isDefault = false;
            await repo.save(sibling);
          }
        }
      }

      return persisted;
    });

    return this.mapPreset(saved);
  }

  async archivePreset(auth: WorkspaceAuthContext, presetId: string) {
    if (!isUuidString(presetId)) {
      throw new BadRequestException('Invalid preset ID.');
    }
    const id = this.identity(auth);
    await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioPresetEntity);
      const row = await repo.findOne({
        where: { id: presetId, workspaceId: id.workspaceId },
      });
      if (!row) throw new NotFoundException('Preset not found.');
      row.archived = true;
      await repo.save(row);
    });
    return { archived: true, id: presetId };
  }

  // =========================================================================
  // 4. Reference Video Library & Product Kits (Canonical Storage)
  // =========================================================================

  async registerReferenceVideo(
    auth: WorkspaceAuthContext,
    input: {
      companyId?: string | null;
      projectId?: string | null;
      title: string;
      notes?: string;
      tags?: string[];
      tempFilePath: string;
      originalFileName: string;
      mimeType: string;
      sizeBytes: number;
      clientDurationSec?: number;
      clientWidth?: number;
      clientHeight?: number;
      trimStartSec?: number;
      trimEndSec?: number;
    },
  ) {
    const id = this.identity(auth);
    const videoId = v4();
    const thumbKey = `delivery-studio/${id.workspaceId}/ref-videos/${videoId}-thumb.jpg`;

    const initialProbe = await this.probe.probeMedia(input.tempFilePath);
    const originalDurationSec =
      typeof initialProbe.durationSec === 'number' &&
      Number.isFinite(initialProbe.durationSec) &&
      initialProbe.durationSec > 0
        ? initialProbe.durationSec
        : typeof input.clientDurationSec === 'number' &&
            Number.isFinite(input.clientDurationSec) &&
            input.clientDurationSec > 0
          ? input.clientDurationSec
          : undefined;

    const trimRange = normalizeTrimRange({
      trimStartSec: input.trimStartSec,
      trimEndSec: input.trimEndSec,
      originalDurationSec,
    });

    if (trimRange && trimRange.durationSec < 0.25) {
      throw new BadRequestException(
        'Selected trim range must be at least 0.3 seconds long.',
      );
    }

    const tempTrimmed = path.join(
      os.tmpdir(),
      `studio-ref-trimmed-${videoId}.mp4`,
    );
    const tempThumb = path.join(os.tmpdir(), `studio-ref-thumb-${videoId}.jpg`);

    let effectiveFilePath = input.tempFilePath;
    let effectiveMimeType = input.mimeType;
    let effectiveSizeBytes = input.sizeBytes;
    let probedMeta = initialProbe;
    let storageKey = `delivery-studio/${id.workspaceId}/ref-videos/${videoId}.${extensionForMime(effectiveMimeType)}`;
    let sha256 = '';
    let mediaMeta: DeliverableMediaMeta = {};
    let hasThumb = false;

    try {
      if (trimRange?.shouldTrim) {
        try {
          await this.probe.trimVideo(
            input.tempFilePath,
            tempTrimmed,
            trimRange.startSec,
            trimRange.durationSec,
          );
        } catch (error) {
          throw new BadRequestException(
            `Could not trim reference video: ${(error as Error).message}`,
          );
        }
        const trimmedStats = await fs.stat(tempTrimmed);
        effectiveFilePath = tempTrimmed;
        effectiveMimeType = 'video/mp4';
        effectiveSizeBytes = trimmedStats.size;
        storageKey = `delivery-studio/${id.workspaceId}/ref-videos/${videoId}.mp4`;
        probedMeta = await this.probe.probeMedia(effectiveFilePath);
      }

      sha256 = await hashFileSha256(effectiveFilePath);

      const fallbackDuration = trimRange?.shouldTrim
        ? Math.round(trimRange.durationSec * 100) / 100
        : typeof input.clientDurationSec === 'number' &&
            Number.isFinite(input.clientDurationSec) &&
            input.clientDurationSec > 0
          ? Math.round(input.clientDurationSec * 10) / 10
          : undefined;

      mediaMeta = {
        ...probedMeta,
        ...(!probedMeta.durationSec && fallbackDuration
          ? { durationSec: fallbackDuration }
          : {}),
        ...(!probedMeta.width &&
        typeof input.clientWidth === 'number' &&
        input.clientWidth > 0
          ? { width: Math.round(input.clientWidth) }
          : {}),
        ...(!probedMeta.height &&
        typeof input.clientHeight === 'number' &&
        input.clientHeight > 0
          ? { height: Math.round(input.clientHeight) }
          : {}),
      };

      hasThumb = await this.probe.extractVideoThumbnail(
        effectiveFilePath,
        tempThumb,
        mediaMeta.durationSec,
      );
      const driver = this.storage.getCurrentDriver();
      await driver.writeFileStream({
        filePath: storageKey,
        stream: createReadStream(effectiveFilePath),
        mimeType: effectiveMimeType,
      });
      if (hasThumb) {
        await driver.writeFileStream({
          filePath: thumbKey,
          stream: createReadStream(tempThumb),
          mimeType: 'image/jpeg',
        });
      }
    } finally {
      await fs.rm(tempThumb, { force: true }).catch(() => undefined);
      await fs.rm(tempTrimmed, { force: true }).catch(() => undefined);
    }

    const saved = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioReferenceVideoEntity);
      return repo.save(
        repo.create({
          id: videoId,
          workspaceId: id.workspaceId,
          companyId: input.companyId ?? null,
          projectId: input.projectId ?? null,
          title: input.title.trim().slice(0, 180) || input.originalFileName,
          notes: (input.notes ?? '').trim().slice(0, 2000),
          tagsJson: (input.tags ?? []).slice(0, 20),
          storageKey,
          thumbnailKey: hasThumb ? thumbKey : null,
          originalFileName: input.originalFileName.slice(0, 240),
          mimeType: effectiveMimeType,
          sizeBytes: String(effectiveSizeBytes),
          sha256,
          mediaMeta,
          stagedUrlsJson: {},
          archived: false,
          createdById: id.memberId,
        }),
      );
    });

    return this.mapReferenceVideo(saved);
  }

  async uploadStudioVideoAsset(
    auth: WorkspaceAuthContext,
    input: {
      companyId: string;
      projectId?: string | null;
      title?: string;
      tempFilePath: string;
      originalFileName: string;
      mimeType: string;
      sizeBytes: number;
      clientDurationSec?: number;
      clientWidth?: number;
      clientHeight?: number;
    },
  ) {
    if (!isUuidString(input.companyId)) {
      throw new BadRequestException(
        'Select a client before uploading a video for hook variations.',
      );
    }
    const id = this.identity(auth);
    const assetId = v4();
    const ext = extensionForMime(input.mimeType);
    const storageKey = `delivery-studio/${id.workspaceId}/assets/${assetId}.${ext}`;
    const thumbKey = `delivery-studio/${id.workspaceId}/assets/${assetId}-thumb.jpg`;

    const sha256 = await hashFileSha256(input.tempFilePath);
    const probedMeta = await this.probe.probeMedia(input.tempFilePath);
    const mediaMeta: DeliverableMediaMeta = {
      ...probedMeta,
      ...(!probedMeta.durationSec &&
      typeof input.clientDurationSec === 'number' &&
      Number.isFinite(input.clientDurationSec) &&
      input.clientDurationSec > 0
        ? { durationSec: Math.round(input.clientDurationSec * 10) / 10 }
        : {}),
      ...(!probedMeta.width &&
      typeof input.clientWidth === 'number' &&
      input.clientWidth > 0
        ? { width: Math.round(input.clientWidth) }
        : {}),
      ...(!probedMeta.height &&
      typeof input.clientHeight === 'number' &&
      input.clientHeight > 0
        ? { height: Math.round(input.clientHeight) }
        : {}),
    };

    const tempThumb = path.join(
      os.tmpdir(),
      `studio-upload-video-thumb-${assetId}.jpg`,
    );
    let hasThumb = false;
    try {
      hasThumb = await this.probe.extractVideoThumbnail(
        input.tempFilePath,
        tempThumb,
        mediaMeta.durationSec,
      );
      const driver = this.storage.getCurrentDriver();
      await driver.writeFileStream({
        filePath: storageKey,
        stream: createReadStream(input.tempFilePath),
        mimeType: input.mimeType,
      });
      if (hasThumb) {
        await driver.writeFileStream({
          filePath: thumbKey,
          stream: createReadStream(tempThumb),
          mimeType: 'image/jpeg',
        });
      }
    } finally {
      await fs.rm(tempThumb, { force: true }).catch(() => undefined);
    }

    const cleanTitle =
      input.title?.trim().slice(0, 180) ||
      input.originalFileName.replace(/\.[^.]+$/, '').slice(0, 180) ||
      'Uploaded Video';

    const saved = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioAssetEntity);
      const created = await repo.save(
        repo.create({
          id: assetId,
          workspaceId: id.workspaceId,
          companyId: input.companyId,
          projectId:
            input.projectId && isUuidString(input.projectId)
              ? input.projectId
              : null,
          kind: 'GENERATED_VIDEO',
          productKitId: null,
          referenceVideoId: null,
          characterAssetId: null,
          presetId: null,
          jobId: null,
          title: cleanTitle,
          promptUsed: '',
          modelKey: 'uploaded-video',
          providerUsed: 'upload',
          storageKey,
          thumbnailKey: hasThumb ? thumbKey : null,
          mimeType: input.mimeType,
          sizeBytes: String(input.sizeBytes),
          sha256,
          mediaMeta,
          stagedUrlsJson: {},
          approved: true,
          deliverableId: null,
          hookProjectId: null,
          tagsJson: ['uploaded'],
          metadataJson: {
            source: 'direct-upload',
            originalFileName: input.originalFileName.slice(0, 240),
          },
          archived: false,
          createdById: id.memberId,
        }),
      );

      await recordOtogrowActivity(manager, {
        workspaceId: id.workspaceId,
        actorId: id.memberId,
        category: 'CREATIVE',
        action: 'STUDIO_VIDEO_UPLOADED',
        outcome: 'RECORDED',
        summary: `Uploaded video "${cleanTitle}" directly to AI Studio for text hooks & variations.`,
        sourceType: 'creative',
        sourceId: created.id,
        changes: [],
      });

      return created;
    });

    return this.mapAsset(saved);
  }

  async composeStudioVideoAsset(
    auth: WorkspaceAuthContext,
    input: {
      companyId: string;
      projectId?: string | null;
      title?: string;
      clips: Array<{
        sourceType: 'ASSET' | 'UPLOAD';
        assetId?: string;
        uploadIndex?: number;
        trimStartSec?: number;
        trimEndSec?: number;
        muted?: boolean;
      }>;
      uploadedFiles: Array<{
        tempFilePath: string;
        originalFileName: string;
        mimeType: string;
        sizeBytes: number;
      }>;
    },
  ) {
    if (!isUuidString(input.companyId)) {
      throw new BadRequestException(
        'Select a client before saving an edited video cut.',
      );
    }
    if (!Array.isArray(input.clips) || input.clips.length === 0) {
      throw new BadRequestException('Add at least one clip to render a cut.');
    }
    if (input.clips.length > 8) {
      throw new BadRequestException(
        'You can stitch up to 8 clips in a single edited cut.',
      );
    }

    const id = this.identity(auth);
    const assetId = v4();
    const storageKey = `delivery-studio/${id.workspaceId}/assets/${assetId}.mp4`;
    const thumbKey = `delivery-studio/${id.workspaceId}/assets/${assetId}-thumb.jpg`;

    // Resolve any referenced existing studio assets scoped to this workspace
    const requestedAssetIds = Array.from(
      new Set(
        input.clips
          .filter((c) => c.sourceType === 'ASSET')
          .map((c) => c.assetId ?? '')
          .filter(Boolean),
      ),
    );
    for (const reqId of requestedAssetIds) {
      if (!isUuidString(reqId)) {
        throw new BadRequestException(`Invalid clip asset ID "${reqId}".`);
      }
    }

    const existingAssets =
      requestedAssetIds.length > 0
        ? await this.dataSource.transaction(async (manager) => {
            await this.resolveActor(manager, id);
            return manager.getRepository(DeliveryStudioAssetEntity).find({
              where: {
                id: In(requestedAssetIds),
                workspaceId: id.workspaceId,
                kind: In([
                  'GENERATED_VIDEO',
                  'END_SCREEN_VIDEO',
                  'END_SCREEN_IMAGE',
                ]),
                archived: false,
              },
            });
          })
        : [];
    const assetById = new Map(existingAssets.map((a) => [a.id, a]));

    const workDir = await fs.mkdtemp(
      path.join(os.tmpdir(), `studio-compose-${assetId}-`),
    );
    const downloadedAssetPaths = new Map<string, string>();
    const driver = this.storage.getCurrentDriver();

    let outputMeta: DeliverableMediaMeta = {};
    let outputSizeBytes = 0;
    let sha256 = '';
    let hasThumb = false;
    let primaryAsset: DeliveryStudioAssetEntity | null = null;
    const clipSummaries: Array<{
      sourceType: 'ASSET' | 'UPLOAD';
      assetId?: string;
      fileName?: string;
      trimStartSec: number;
      trimEndSec: number | null;
      durationSec: number | null;
      muted: boolean;
    }> = [];

    try {
      const composeInputs: VideoComposeClipInput[] = [];
      let targetWidth: number | undefined;
      let targetHeight: number | undefined;

      for (let i = 0; i < input.clips.length; i += 1) {
        const spec = input.clips[i];
        let localPath = '';
        let fileName = '';
        let isStillImage = false;

        if (spec.sourceType === 'ASSET') {
          if (!spec.assetId) {
            throw new BadRequestException(`Clip #${i + 1} is missing assetId.`);
          }
          const assetRow = assetById.get(spec.assetId);
          if (!assetRow) {
            throw new NotFoundException(
              `Clip #${i + 1} asset was not found in this workspace.`,
            );
          }
          if (!primaryAsset && assetRow.kind === 'GENERATED_VIDEO') {
            primaryAsset = assetRow;
          }
          isStillImage =
            assetRow.kind === 'END_SCREEN_IMAGE' ||
            assetRow.mimeType.startsWith('image/');
          fileName = assetRow.title;
          const cachedPath = downloadedAssetPaths.get(assetRow.id);
          if (cachedPath) {
            localPath = cachedPath;
          } else {
            const ext = extensionForMime(assetRow.mimeType);
            const destPath = path.join(workDir, `asset-${assetRow.id}.${ext}`);
            const stream = await driver.readFile({
              filePath: assetRow.storageKey,
            });
            await pipeline(stream, createWriteStream(destPath));
            downloadedAssetPaths.set(assetRow.id, destPath);
            localPath = destPath;
          }
        } else if (spec.sourceType === 'UPLOAD') {
          const uploadIdx = spec.uploadIndex;
          const uploaded =
            typeof uploadIdx === 'number' &&
            Number.isInteger(uploadIdx) &&
            uploadIdx >= 0
              ? input.uploadedFiles[uploadIdx]
              : undefined;
          if (!uploaded) {
            throw new BadRequestException(
              `Clip #${i + 1} references an uploaded file that was not attached.`,
            );
          }
          localPath = uploaded.tempFilePath;
          fileName = uploaded.originalFileName;
          isStillImage = uploaded.mimeType.startsWith('image/');
        } else {
          throw new BadRequestException(
            `Clip #${i + 1} has an unsupported sourceType.`,
          );
        }

        if (isStillImage) {
          const holdDur = Math.max(
            0.5,
            Math.min(
              12,
              typeof spec.trimEndSec === 'number' &&
                Number.isFinite(spec.trimEndSec) &&
                spec.trimEndSec > 0
                ? spec.trimEndSec
                : 2.5,
            ),
          );
          composeInputs.push({
            filePath: localPath,
            startSec: 0,
            durationSec: holdDur,
            hasAudio: false,
            muted: true,
            isStillImage: true,
          });
          clipSummaries.push({
            sourceType: spec.sourceType,
            ...(spec.assetId ? { assetId: spec.assetId } : {}),
            fileName,
            trimStartSec: 0,
            trimEndSec: holdDur,
            durationSec: holdDur,
            muted: true,
          });
          continue;
        }

        const probed = await this.probe.probeMedia(localPath);
        if (i === 0) {
          targetWidth = probed.width;
          targetHeight = probed.height;
        }

        const trimRange = normalizeTrimRange({
          trimStartSec: spec.trimStartSec,
          trimEndSec: spec.trimEndSec,
          originalDurationSec: probed.durationSec,
        });

        if (trimRange && trimRange.durationSec < 0.25) {
          throw new BadRequestException(
            `Clip #${i + 1} must be at least 0.3 seconds long after trimming.`,
          );
        }

        const startSec = trimRange?.shouldTrim ? trimRange.startSec : 0;
        const durationSec = trimRange?.shouldTrim
          ? trimRange.durationSec
          : probed.durationSec;

        composeInputs.push({
          filePath: localPath,
          startSec,
          durationSec,
          hasAudio: Boolean(probed.audioCodec),
          muted: Boolean(spec.muted),
        });

        clipSummaries.push({
          sourceType: spec.sourceType,
          ...(spec.assetId ? { assetId: spec.assetId } : {}),
          fileName,
          trimStartSec: startSec,
          trimEndSec: trimRange?.shouldTrim
            ? trimRange.endSec
            : (probed.durationSec ?? null),
          durationSec: durationSec ?? null,
          muted: Boolean(spec.muted),
        });
      }

      const outputMp4Path = path.join(workDir, `composed-${assetId}.mp4`);
      const tempThumbPath = path.join(workDir, `composed-${assetId}-thumb.jpg`);

      try {
        await this.probe.composeVideos(composeInputs, outputMp4Path, {
          targetWidth,
          targetHeight,
          fps: 30,
        });
      } catch (error) {
        throw new BadRequestException(
          `Could not render edited video cut: ${(error as Error).message}`,
        );
      }

      const outputStats = await fs.stat(outputMp4Path);
      outputSizeBytes = outputStats.size;
      sha256 = await hashFileSha256(outputMp4Path);
      outputMeta = await this.probe.probeMedia(outputMp4Path);
      hasThumb = await this.probe.extractVideoThumbnail(
        outputMp4Path,
        tempThumbPath,
        outputMeta.durationSec,
      );

      await driver.writeFileStream({
        filePath: storageKey,
        stream: createReadStream(outputMp4Path),
        mimeType: 'video/mp4',
      });
      if (hasThumb) {
        await driver.writeFileStream({
          filePath: thumbKey,
          stream: createReadStream(tempThumbPath),
          mimeType: 'image/jpeg',
        });
      }
    } finally {
      await fs
        .rm(workDir, { recursive: true, force: true })
        .catch(() => undefined);
    }

    const defaultSuffix = input.clips.length > 1 ? 'Edited Cut' : 'Trimmed';
    const baseTitle = primaryAsset?.title || 'Studio Video';
    const cleanTitle =
      input.title?.trim().slice(0, 180) ||
      `${baseTitle} (${defaultSuffix})`.slice(0, 180);

    const primaryMeta = (primaryAsset?.metadataJson ?? {}) as Record<
      string,
      unknown
    >;

    const saved = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioAssetEntity);
      const created = await repo.save(
        repo.create({
          id: assetId,
          workspaceId: id.workspaceId,
          companyId: input.companyId,
          projectId:
            input.projectId && isUuidString(input.projectId)
              ? input.projectId
              : (primaryAsset?.projectId ?? null),
          kind: 'GENERATED_VIDEO',
          productKitId: primaryAsset?.productKitId ?? null,
          referenceVideoId: primaryAsset?.referenceVideoId ?? null,
          characterAssetId: primaryAsset?.characterAssetId ?? null,
          presetId: primaryAsset?.presetId ?? null,
          jobId: null,
          title: cleanTitle,
          promptUsed: primaryAsset?.promptUsed ?? '',
          modelKey: 'clip-editor',
          providerUsed: 'editor',
          storageKey,
          thumbnailKey: hasThumb ? thumbKey : null,
          mimeType: 'video/mp4',
          sizeBytes: String(outputSizeBytes),
          sha256,
          mediaMeta: outputMeta,
          stagedUrlsJson: {},
          approved: true,
          deliverableId: null,
          hookProjectId: null,
          tagsJson: ['edited'],
          metadataJson: {
            ...(typeof primaryMeta.productName === 'string'
              ? { productName: primaryMeta.productName }
              : {}),
            source: 'clip-editor',
            clipCount: input.clips.length,
            editedFromAssetIds: requestedAssetIds,
            clips: clipSummaries,
          },
          archived: false,
          createdById: id.memberId,
        }),
      );

      await recordOtogrowActivity(manager, {
        workspaceId: id.workspaceId,
        actorId: id.memberId,
        category: 'CREATIVE',
        action: 'STUDIO_VIDEO_EDITED',
        outcome: 'RECORDED',
        summary: `Created edited video cut "${cleanTitle}" (${input.clips.length} clip${input.clips.length === 1 ? '' : 's'}) in AI Studio.`,
        sourceType: 'creative',
        sourceId: created.id,
        changes: [],
      });

      return created;
    });

    return this.mapAsset(saved);
  }

  async archiveReferenceVideo(auth: WorkspaceAuthContext, refVideoId: string) {
    if (!isUuidString(refVideoId)) {
      throw new BadRequestException('Invalid reference video ID.');
    }
    const id = this.identity(auth);
    await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioReferenceVideoEntity);
      const row = await repo.findOne({
        where: { id: refVideoId, workspaceId: id.workspaceId },
      });
      if (!row) throw new NotFoundException('Reference video not found.');
      row.archived = true;
      await repo.save(row);
    });
    return { archived: true, id: refVideoId };
  }

  async trimReferenceVideo(auth: WorkspaceAuthContext, rawInput: unknown) {
    const parsed = trimReferenceVideoSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ??
          'Invalid reference video trim request.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);

    const existing = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      return manager.getRepository(DeliveryStudioReferenceVideoEntity).findOne({
        where: {
          id: input.referenceVideoId,
          workspaceId: id.workspaceId,
          archived: false,
        },
      });
    });

    if (!existing) {
      throw new NotFoundException('Reference video not found.');
    }

    const workDir = await fs.mkdtemp(
      path.join(os.tmpdir(), `studio-ref-retrim-${existing.id}-`),
    );
    const driver = this.storage.getCurrentDriver();
    const saveAsCopy = Boolean(input.saveAsCopy);
    const targetId = saveAsCopy ? v4() : existing.id;
    const suffix = Date.now();
    const newStorageKey = `delivery-studio/${id.workspaceId}/ref-videos/${targetId}-${suffix}.mp4`;
    const newThumbKey = `delivery-studio/${id.workspaceId}/ref-videos/${targetId}-${suffix}-thumb.jpg`;

    let outputSizeBytes = 0;
    let sha256 = '';
    let mediaMeta: DeliverableMediaMeta = existing.mediaMeta ?? {};
    let hasThumb = false;
    let didTrim = false;

    try {
      const ext = extensionForMime(existing.mimeType);
      const localInputPath = path.join(workDir, `source.${ext}`);
      const trimmedPath = path.join(workDir, 'trimmed.mp4');
      const tempThumbPath = path.join(workDir, 'thumb.jpg');

      const sourceStream = await driver.readFile({
        filePath: existing.storageKey,
      });
      await pipeline(sourceStream, createWriteStream(localInputPath));

      const probed = await this.probe.probeMedia(localInputPath);
      const originalDurationSec =
        typeof probed.durationSec === 'number' &&
        Number.isFinite(probed.durationSec) &&
        probed.durationSec > 0
          ? probed.durationSec
          : typeof existing.mediaMeta?.durationSec === 'number' &&
              Number.isFinite(existing.mediaMeta.durationSec) &&
              existing.mediaMeta.durationSec > 0
            ? existing.mediaMeta.durationSec
            : undefined;

      const trimRange = normalizeTrimRange({
        trimStartSec: input.trimStartSec,
        trimEndSec: input.trimEndSec,
        originalDurationSec,
      });

      if (!trimRange || trimRange.durationSec < 0.25) {
        throw new BadRequestException(
          'Selected trim range must be at least 0.3 seconds long.',
        );
      }

      if (trimRange.shouldTrim || saveAsCopy) {
        try {
          await this.probe.trimVideo(
            localInputPath,
            trimmedPath,
            trimRange.startSec,
            trimRange.durationSec,
          );
        } catch (error) {
          throw new BadRequestException(
            `Could not trim reference video: ${(error as Error).message}`,
          );
        }
        const trimmedStats = await fs.stat(trimmedPath);
        outputSizeBytes = trimmedStats.size;
        sha256 = await hashFileSha256(trimmedPath);
        const trimmedMeta = await this.probe.probeMedia(trimmedPath);
        mediaMeta = {
          ...trimmedMeta,
          ...(!trimmedMeta.durationSec
            ? { durationSec: Math.round(trimRange.durationSec * 100) / 100 }
            : {}),
        };
        hasThumb = await this.probe.extractVideoThumbnail(
          trimmedPath,
          tempThumbPath,
          mediaMeta.durationSec,
        );

        await driver.writeFileStream({
          filePath: newStorageKey,
          stream: createReadStream(trimmedPath),
          mimeType: 'video/mp4',
        });
        if (hasThumb) {
          await driver.writeFileStream({
            filePath: newThumbKey,
            stream: createReadStream(tempThumbPath),
            mimeType: 'image/jpeg',
          });
        }
        didTrim = true;
      }
    } finally {
      await fs
        .rm(workDir, { recursive: true, force: true })
        .catch(() => undefined);
    }

    const saved = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioReferenceVideoEntity);

      if (saveAsCopy) {
        const defaultCopyTitle = `${existing.title} (Trimmed)`.slice(0, 180);
        return repo.save(
          repo.create({
            id: targetId,
            workspaceId: id.workspaceId,
            companyId: existing.companyId,
            projectId: existing.projectId,
            title: input.title?.trim().slice(0, 180) || defaultCopyTitle,
            notes:
              input.notes !== undefined
                ? input.notes.trim().slice(0, 2000)
                : existing.notes,
            tagsJson: existing.tagsJson ?? [],
            storageKey: newStorageKey,
            thumbnailKey: hasThumb ? newThumbKey : existing.thumbnailKey,
            originalFileName: existing.originalFileName,
            mimeType: 'video/mp4',
            sizeBytes: String(outputSizeBytes),
            sha256,
            mediaMeta,
            stagedUrlsJson: {},
            archived: false,
            createdById: id.memberId,
          }),
        );
      }

      const row = await repo.findOne({
        where: { id: existing.id, workspaceId: id.workspaceId },
      });
      if (!row) {
        throw new NotFoundException('Reference video not found.');
      }

      if (input.title !== undefined) {
        row.title = input.title.trim().slice(0, 180) || row.title;
      }
      if (input.notes !== undefined) {
        row.notes = input.notes.trim().slice(0, 2000);
      }
      if (didTrim) {
        row.storageKey = newStorageKey;
        row.thumbnailKey = hasThumb ? newThumbKey : row.thumbnailKey;
        row.mimeType = 'video/mp4';
        row.sizeBytes = String(outputSizeBytes);
        row.sha256 = sha256;
        row.mediaMeta = mediaMeta;
        // Clear cached provider URLs so AI video models upload the newly trimmed clip
        row.stagedUrlsJson = {};
      }
      return repo.save(row);
    });

    if (!saveAsCopy && didTrim) {
      if (existing.storageKey && existing.storageKey !== newStorageKey) {
        await this.deleteStorageKeySafely(existing.storageKey);
      }
      if (
        hasThumb &&
        existing.thumbnailKey &&
        existing.thumbnailKey !== newThumbKey
      ) {
        await this.deleteStorageKeySafely(existing.thumbnailKey);
      }
    }

    return this.mapReferenceVideo(saved);
  }

  private async deleteStorageKeySafely(
    storageKey?: string | null,
  ): Promise<void> {
    const trimmed = storageKey?.trim();
    if (!trimmed || trimmed.includes('..')) return;
    const folderPath = path.posix.dirname(trimmed);
    const filename = path.posix.basename(trimmed);
    if (!folderPath || folderPath === '.' || !filename) return;
    try {
      const driver = this.storage.getCurrentDriver();
      if (typeof driver.delete === 'function') {
        await driver.delete({ folderPath, filename });
      }
    } catch {
      // Non-fatal storage cleanup
    }
  }

  async updateReferenceVideo(auth: WorkspaceAuthContext, rawInput: unknown) {
    const parsed = updateReferenceVideoSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid reference video update.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);
    const saved = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioReferenceVideoEntity);
      const row = await repo.findOne({
        where: { id: input.referenceVideoId, workspaceId: id.workspaceId },
      });
      if (!row) throw new NotFoundException('Reference video not found.');
      if (input.title !== undefined) {
        row.title = input.title;
      }
      if (input.notes !== undefined) {
        row.notes = input.notes;
      }
      return repo.save(row);
    });
    return this.mapReferenceVideo(saved);
  }

  async upsertProductKit(auth: WorkspaceAuthContext, rawInput: unknown) {
    const parsed = upsertProductKitSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid product kit input.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);

    const saved = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioProductKitEntity);
      let row: DeliveryStudioProductKitEntity | null = null;
      if (input.id) {
        row = await repo.findOne({
          where: { id: input.id, workspaceId: id.workspaceId },
        });
        if (!row) throw new NotFoundException('Product kit not found.');
      } else {
        row = repo.create({
          workspaceId: id.workspaceId,
          companyId: input.companyId,
          projectId: input.projectId ?? null,
          assetsJson: [],
          archived: false,
          createdById: id.memberId,
        });
      }
      row.companyId = input.companyId;
      row.projectId = input.projectId ?? null;
      row.name = input.name;
      row.sku = input.sku ?? row.sku ?? '';
      row.category = input.category ?? row.category ?? '';
      row.notes = input.notes ?? row.notes ?? '';
      row.tagsJson = input.tagsJson ?? row.tagsJson ?? [];
      return repo.save(row);
    });

    return this.mapProductKit(saved);
  }

  async addProductKitAsset(
    auth: WorkspaceAuthContext,
    input: {
      productKitId: string;
      role: string;
      label?: string;
      tempFilePath: string;
      originalFileName: string;
      mimeType: string;
      sizeBytes: number;
    },
  ) {
    if (!isUuidString(input.productKitId)) {
      throw new BadRequestException('Invalid productKitId.');
    }
    const id = this.identity(auth);
    const assetId = v4();
    const ext = extensionForMime(input.mimeType);
    const storageKey = `delivery-studio/${id.workspaceId}/products/${input.productKitId}/${assetId}.${ext}`;
    const bytes = await fs.readFile(input.tempFilePath);
    const sha256 = createHash('sha256').update(bytes).digest('hex');

    const driver = this.storage.getCurrentDriver();
    await driver.writeFileStream({
      filePath: storageKey,
      stream: createReadStream(input.tempFilePath),
      mimeType: input.mimeType,
    });

    const saved = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioProductKitEntity);
      const kit = await repo.findOne({
        where: { id: input.productKitId, workspaceId: id.workspaceId },
      });
      if (!kit) throw new NotFoundException('Product kit not found.');

      const normalizedRole =
        input.role.trim().toUpperCase().slice(0, 40) || 'REFERENCE';
      const item: StudioProductAssetItem = {
        id: assetId,
        role: normalizedRole,
        label: (input.label?.trim() || normalizedRole).slice(0, 80),
        storageKey,
        originalFileName: input.originalFileName.slice(0, 240),
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        sha256,
        stagedUrls: {},
        createdAt: new Date().toISOString(),
      };
      kit.assetsJson = [...(kit.assetsJson ?? []), item];
      return repo.save(kit);
    });

    return this.mapProductKit(saved);
  }

  async removeProductKitAsset(
    auth: WorkspaceAuthContext,
    productKitId: string,
    assetId: string,
  ) {
    if (!isUuidString(productKitId) || !isUuidString(assetId)) {
      throw new BadRequestException('Invalid product kit or asset ID.');
    }
    const id = this.identity(auth);
    let removedStorageKey: string | null = null;
    const saved = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioProductKitEntity);
      const kit = await repo.findOne({
        where: { id: productKitId, workspaceId: id.workspaceId },
      });
      if (!kit) throw new NotFoundException('Product kit not found.');
      const target = (kit.assetsJson ?? []).find((a) => a.id === assetId);
      removedStorageKey = target?.storageKey ?? null;
      kit.assetsJson = (kit.assetsJson ?? []).filter((a) => a.id !== assetId);
      return repo.save(kit);
    });
    if (removedStorageKey) {
      await this.deleteStorageKeySafely(removedStorageKey);
    }
    return this.mapProductKit(saved);
  }

  async archiveProductKit(auth: WorkspaceAuthContext, productKitId: string) {
    if (!isUuidString(productKitId)) {
      throw new BadRequestException('Invalid product kit ID.');
    }
    const id = this.identity(auth);
    await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioProductKitEntity);
      const kit = await repo.findOne({
        where: { id: productKitId, workspaceId: id.workspaceId },
      });
      if (!kit) throw new NotFoundException('Product kit not found.');
      kit.archived = true;
      await repo.save(kit);
    });
    return { archived: true, id: productKitId };
  }

  async setPresetReferenceImage(
    auth: WorkspaceAuthContext,
    input: {
      presetId: string;
      tempFilePath: string;
      originalFileName: string;
      mimeType: string;
      sizeBytes: number;
    },
  ) {
    if (!isUuidString(input.presetId)) {
      throw new BadRequestException('Invalid preset ID.');
    }
    const id = this.identity(auth);
    const bytes = await fs.readFile(input.tempFilePath);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const ext = extensionForMime(input.mimeType);
    const storageKey = `delivery-studio/${id.workspaceId}/presets/${input.presetId}/${v4()}.${ext}`;

    const driver = this.storage.getCurrentDriver();
    await driver.writeFileStream({
      filePath: storageKey,
      stream: Readable.from(bytes),
      mimeType: input.mimeType,
    });

    let previousStorageKey: string | null = null;
    const saved = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioPresetEntity);
      const preset = await repo.findOne({
        where: { id: input.presetId, workspaceId: id.workspaceId },
      });
      if (!preset) throw new NotFoundException('Preset not found.');
      previousStorageKey =
        typeof preset.configJson?.referenceImageStorageKey === 'string'
          ? preset.configJson.referenceImageStorageKey
          : null;
      preset.configJson = {
        ...(preset.configJson ?? {}),
        referenceImageStorageKey: storageKey,
        referenceImageMimeType: input.mimeType,
        referenceImageSha256: sha256,
      };
      return repo.save(preset);
    });

    if (previousStorageKey && previousStorageKey !== storageKey) {
      await this.deleteStorageKeySafely(previousStorageKey);
    }

    return this.mapPreset(saved);
  }

  async clearPresetReferenceImage(
    auth: WorkspaceAuthContext,
    presetId: string,
  ) {
    if (!isUuidString(presetId)) {
      throw new BadRequestException('Invalid preset ID.');
    }
    const id = this.identity(auth);
    let previousStorageKey: string | null = null;
    const saved = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioPresetEntity);
      const preset = await repo.findOne({
        where: { id: presetId, workspaceId: id.workspaceId },
      });
      if (!preset) throw new NotFoundException('Preset not found.');
      previousStorageKey =
        typeof preset.configJson?.referenceImageStorageKey === 'string'
          ? preset.configJson.referenceImageStorageKey
          : null;
      const nextConfig = { ...(preset.configJson ?? {}) };
      delete nextConfig.referenceImageStorageKey;
      delete nextConfig.referenceImageMimeType;
      delete nextConfig.referenceImageSha256;
      preset.configJson = nextConfig;
      return repo.save(preset);
    });
    if (previousStorageKey) {
      await this.deleteStorageKeySafely(previousStorageKey);
    }
    return this.mapPreset(saved);
  }

  async importProductFromUrl(auth: WorkspaceAuthContext, rawInput: unknown) {
    const parsed = importProductFromUrlSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Enter a valid product link.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);

    const scraped = await scrapeProductImagesFromUrl(
      input.url,
      input.maxImages ?? 6,
    );

    const driver = this.storage.getCurrentDriver();
    const kitIdForPath = input.productKitId ?? v4();
    const existingHashes = new Set<string>();
    if (input.productKitId) {
      const existingKit = await this.dataSource
        .getRepository(DeliveryStudioProductKitEntity)
        .findOne({
          where: { id: input.productKitId, workspaceId: id.workspaceId },
        });
      if (!existingKit) throw new NotFoundException('Product not found.');
      for (const existingAsset of existingKit.assetsJson ?? []) {
        if (existingAsset.sha256) {
          existingHashes.add(existingAsset.sha256);
        }
      }
    }

    const uploadedItems: StudioProductAssetItem[] = [];

    for (let i = 0; i < scraped.images.length; i += 1) {
      const img = scraped.images[i];
      const sha256 =
        img.sha256 ?? createHash('sha256').update(img.buffer).digest('hex');
      if (existingHashes.has(sha256)) continue;
      existingHashes.add(sha256);

      const itemId = v4();
      const ext = extensionForMime(img.mimeType);
      const storageKey = `delivery-studio/${id.workspaceId}/products/${kitIdForPath}/${itemId}.${ext}`;
      await driver.writeFileStream({
        filePath: storageKey,
        stream: Readable.from(img.buffer),
        mimeType: img.mimeType,
      });
      const nextIdx = uploadedItems.length;
      uploadedItems.push({
        id: itemId,
        role: nextIdx === 0 ? 'FRONT' : nextIdx === 1 ? 'BACK' : 'DETAIL',
        label: `Image ${nextIdx + 1}`,
        storageKey,
        originalFileName: img.fileName,
        mimeType: img.mimeType,
        sizeBytes: img.buffer.length,
        sha256,
        stagedUrls: {},
        createdAt: new Date().toISOString(),
      });
    }

    const saved = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioProductKitEntity);
      if (input.productKitId) {
        const existing = await repo.findOne({
          where: { id: input.productKitId, workspaceId: id.workspaceId },
        });
        if (!existing) throw new NotFoundException('Product not found.');
        const existingCount = existing.assetsJson?.length ?? 0;
        const renumbered = uploadedItems.map((item, idx) => ({
          ...item,
          label: `Image ${existingCount + idx + 1}`,
        }));
        existing.assetsJson = [...(existing.assetsJson ?? []), ...renumbered];
        if (!existing.notes) existing.notes = scraped.sourceUrl;
        return repo.save(existing);
      }

      const created = repo.create({
        id: kitIdForPath,
        workspaceId: id.workspaceId,
        companyId: input.companyId,
        projectId: input.projectId ?? null,
        name: (input.name?.trim() || scraped.title).slice(0, 180),
        sku: scraped.sourceUrl.slice(0, 80),
        category: 'Apparel',
        notes: scraped.sourceUrl,
        assetsJson: uploadedItems,
        tagsJson: ['url-import'],
        archived: false,
        createdById: id.memberId,
      });
      return repo.save(created);
    });

    return {
      productKit: this.mapProductKit(saved),
      importedCount: uploadedItems.length,
      sourceUrl: scraped.sourceUrl,
    };
  }

  async importProductsFromUrls(auth: WorkspaceAuthContext, rawInput: unknown) {
    const parsed = importProductsFromUrlsSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid multi-product URL import.',
      );
    }
    const input = parsed.data;
    const uniqueUrls = Array.from(
      new Set(input.urls.map((u) => u.trim()).filter(Boolean)),
    );
    const imported: Array<{
      productKit: ReturnType<DeliveryStudioService['mapProductKit']>;
      importedCount: number;
      sourceUrl: string;
    }> = [];
    const errors: Array<{ url: string; message: string }> = [];

    for (const url of uniqueUrls) {
      try {
        const res = await this.importProductFromUrl(auth, {
          companyId: input.companyId,
          projectId: input.projectId ?? null,
          url,
          maxImages: input.maxImagesPerProduct ?? 6,
        });
        imported.push(res);
      } catch (error) {
        errors.push({
          url,
          message:
            error instanceof Error
              ? error.message
              : 'Could not extract product from URL.',
        });
      }
    }

    return {
      totalUrls: uniqueUrls.length,
      successCount: imported.length,
      imported,
      errors,
    };
  }

  private mergeOrderedIds(
    ...parts: Array<string | string[] | null | undefined>
  ): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const part of parts) {
      if (!part) continue;
      const items = Array.isArray(part) ? part : [part];
      for (const item of items) {
        if (typeof item === 'string' && item.trim() && !seen.has(item.trim())) {
          seen.add(item.trim());
          out.push(item.trim());
        }
      }
    }
    return out;
  }

  async updateProductAssets(auth: WorkspaceAuthContext, rawInput: unknown) {
    const parsed = updateProductAssetsSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid product images update.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);

    const saved = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioProductKitEntity);
      const kit = await repo.findOne({
        where: { id: input.productKitId, workspaceId: id.workspaceId },
      });
      if (!kit) throw new NotFoundException('Product not found.');

      const byId = new Map((kit.assetsJson ?? []).map((a) => [a.id, a]));
      const reordered: StudioProductAssetItem[] = [];
      for (const spec of input.assets) {
        const existing = byId.get(spec.id);
        if (!existing) continue;
        reordered.push({
          ...existing,
          label: spec.label?.trim() || existing.label,
          role: spec.role?.trim().toUpperCase() || existing.role,
        });
        byId.delete(spec.id);
      }
      // Keep any remaining unmentioned assets at the end
      for (const leftover of byId.values()) {
        reordered.push(leftover);
      }
      kit.assetsJson = reordered;
      return repo.save(kit);
    });

    return this.mapProductKit(saved);
  }

  // =========================================================================
  // 5. Character Sheet & AI Video Generation Queueing (Single, Compare, Batch)
  // =========================================================================

  async queueCharacterSheetGeneration(
    auth: WorkspaceAuthContext,
    rawInput: unknown,
  ) {
    const parsed = generateCharacterSheetSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ??
          'Invalid character sheet generation request.',
      );
    }
    const input = parsed.data;
    const spec = getStudioModelSpec(input.modelKey);
    if (!spec || spec.kind !== 'IMAGE') {
      throw new BadRequestException(
        'Select a valid image model (Nano Banana 2.1/Pro or GPT Image 2.6).',
      );
    }

    const id = this.identity(auth);
    const candidateCount = input.candidateCount ?? 1;
    const batchId = candidateCount > 1 ? v4() : null;

    const jobs = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);

      const providerConfig = await manager
        .getRepository(DeliveryStudioProviderConfigEntity)
        .findOne({ where: { workspaceId: id.workspaceId } });
      const routingMode: StudioRoutingMode =
        input.routingMode ??
        providerConfig?.defaultRoutingMode ??
        'AUTO_FAILOVER';

      const mergedProductKitIds = this.mergeOrderedIds(
        input.productKitId,
        input.productKitIds,
      );
      const productKitRows = mergedProductKitIds.length
        ? await manager.getRepository(DeliveryStudioProductKitEntity).find({
            where: {
              id: In(mergedProductKitIds),
              workspaceId: id.workspaceId,
            },
          })
        : [];
      const productKitById = new Map(productKitRows.map((k) => [k.id, k]));
      const productKits = mergedProductKitIds
        .map((kid) => productKitById.get(kid))
        .filter((k): k is DeliveryStudioProductKitEntity => Boolean(k));
      const productKit = productKits[0] ?? null;

      const preset = input.presetId
        ? await manager.getRepository(DeliveryStudioPresetEntity).findOne({
            where: { id: input.presetId, workspaceId: id.workspaceId },
          })
        : null;

      const mergedCastingPresetIds = this.mergeOrderedIds(
        input.castingPresetId,
        input.castingPresetIds,
      );
      const castingRows = mergedCastingPresetIds.length
        ? await manager.getRepository(DeliveryStudioPresetEntity).find({
            where: {
              id: In(mergedCastingPresetIds),
              workspaceId: id.workspaceId,
            },
          })
        : [];
      const castingById = new Map(castingRows.map((p) => [p.id, p]));
      const castingPresets = mergedCastingPresetIds
        .map((pid) => castingById.get(pid))
        .filter((p): p is DeliveryStudioPresetEntity => Boolean(p));
      const castingPreset = castingPresets[0] ?? null;

      const mergedEnvPresetIds = this.mergeOrderedIds(
        input.environmentPresetId,
        input.environmentPresetIds,
      );
      const envRows = mergedEnvPresetIds.length
        ? await manager.getRepository(DeliveryStudioPresetEntity).find({
            where: {
              id: In(mergedEnvPresetIds),
              workspaceId: id.workspaceId,
            },
          })
        : [];
      const envById = new Map(envRows.map((p) => [p.id, p]));
      const environmentPresets = mergedEnvPresetIds
        .map((pid) => envById.get(pid))
        .filter((p): p is DeliveryStudioPresetEntity => Boolean(p));
      const environmentPreset = environmentPresets[0] ?? null;

      const brandNotes = await this.readBrandNotesSnippet(
        manager,
        id.workspaceId,
        input.projectId,
      );

      const angles =
        input.angles ??
        (Array.isArray(preset?.configJson?.angles)
          ? (preset?.configJson?.angles as string[])
          : [
              'Full-body Front View',
              'Full-body Back View showing back print',
              '3/4 Side Profile',
              'Upper Torso Close-up showing fabric & print detail',
            ]);

      const angleLayout =
        input.angleLayout ??
        preset?.configJson?.angleLayout ??
        (angles.length === 1 ? 'SINGLE_HERO' : 'GRID_SHEET');

      const masterTemplate =
        input.masterPrompt?.trim() ||
        preset?.masterPrompt ||
        STARTER_STUDIO_PRESETS[0].masterPrompt;

      const combinedEnvPrompts = environmentPresets
        .map((p, idx) =>
          environmentPresets.length > 1
            ? `Location ${idx + 1} (${p.name}): ${p.masterPrompt}`
            : p.masterPrompt,
        )
        .filter(Boolean)
        .join(' | ');
      const resolvedEnvironmentPrompt =
        input.environmentOverride?.trim() ||
        combinedEnvPrompts ||
        'Sunlit minimalist architectural loft apartment with natural window light';
      const resolvedEnvironmentName =
        environmentPresets.length > 1
          ? environmentPresets.map((p) => p.name).join(' + ')
          : environmentPreset?.name ||
            (input.environmentOverride?.trim()
              ? 'Custom Environment'
              : 'Minimalist Studio');

      const combinedAvatarPrompt = castingPresets
        .map((p, idx) =>
          castingPresets.length > 1
            ? `Character ${idx + 1} (${p.name}): ${p.masterPrompt}`
            : p.masterPrompt,
        )
        .filter(Boolean)
        .join(' | ');
      const resolvedAvatarName =
        castingPresets.length > 1
          ? castingPresets.map((p) => p.name).join(' + ')
          : castingPreset?.name ||
            (input.talentDescription?.trim()
              ? 'Custom Avatar'
              : 'Default Model');

      const combinedProductName =
        productKits.length > 1
          ? productKits.map((k) => k.name).join(' + ')
          : productKit?.name || 'featured garment';

      // Describe clearly numbered product images (Image 1, Image 2...) across all selected product kits
      const selectedAssets = productKits.flatMap((kit) => {
        const kitAssets = input.productAssetIds?.length
          ? (kit.assetsJson ?? []).filter((a) =>
              input.productAssetIds?.includes(a.id),
            )
          : (kit.assetsJson ?? []);
        const effective =
          kitAssets.length > 0 ? kitAssets : (kit.assetsJson ?? []).slice(0, 3);
        return effective.map((a) => ({ kitName: kit.name, asset: a }));
      });
      const numberedImagesNote = selectedAssets.length
        ? `Product reference photos provided: ${selectedAssets
            .map(
              (item, idx) =>
                `Image ${idx + 1} (${productKits.length > 1 ? `${item.kitName} - ` : ''}${item.asset.label || item.asset.role})`,
            )
            .join(', ')}.`
        : '';
      const multiModeHints: string[] = [];
      if (productKits.length > 1) {
        multiModeHints.push(
          `MULTI-PRODUCT SCENE: Accurately showcase ALL ${productKits.length} products (${combinedProductName}) with faithful logos, colors, and details.`,
        );
      }
      if (castingPresets.length > 1) {
        multiModeHints.push(
          `MULTI-CHARACTER CAST: Include ALL ${castingPresets.length} distinct characters (${resolvedAvatarName}) clearly with consistent identities.`,
        );
      }
      if (environmentPresets.length > 1) {
        multiModeHints.push(
          `MULTI-ENVIRONMENT SETTING: Incorporate transitions/elements across ${environmentPresets.length} environments (${resolvedEnvironmentName}).`,
        );
      }

      const compiledPrompt = compileStudioPromptTemplate(masterTemplate, {
        product_name: combinedProductName,
        product_notes: [
          ...productKits.map((k) =>
            productKits.length > 1 && k.notes
              ? `${k.name}: ${k.notes}`
              : k.notes || '',
          ),
          numberedImagesNote,
        ]
          .filter(Boolean)
          .join(' '),
        brand_notes: brandNotes,
        angles: angles.join(', '),
        angle_count: String(angles.length),
        layout_style: angleLayout,
        talent:
          input.talentDescription?.trim() ||
          combinedAvatarPrompt ||
          'editorial fashion model',
        environment: resolvedEnvironmentPrompt,
        custom_notes: [input.customNotes?.trim() || '', ...multiModeHints]
          .filter(Boolean)
          .join('\n'),
      });

      const resolution =
        input.resolution ??
        preset?.configJson?.resolution ??
        spec.capabilities.defaultResolution;
      const aspectRatio =
        input.aspectRatio ?? preset?.configJson?.aspectRatio ?? '3:4';
      const pricingProvider = this.resolvePrimaryProviderForPricing(
        routingMode,
        providerConfig,
      );
      const estimatedPerJob = estimateStudioJobCostUsd({
        modelKey: spec.key,
        resolution,
        count: 1,
        provider: pricingProvider,
      });

      const repo = manager.getRepository(DeliveryStudioJobEntity);
      const created: DeliveryStudioJobEntity[] = [];

      const effectiveCount =
        angleLayout === 'SEPARATE_FRAMES'
          ? Math.min(8, angles.length)
          : candidateCount;

      for (let i = 0; i < effectiveCount; i += 1) {
        const frameAngle =
          angleLayout === 'SEPARATE_FRAMES' ? angles[i] : undefined;
        const jobPrompt = frameAngle
          ? `${compiledPrompt}\nFocus strictly on this single angle: ${frameAngle}.`
          : compiledPrompt;
        const baseTitle =
          input.title?.trim() ||
          `${combinedProductName || 'Character'} · ${resolvedAvatarName}`;
        const title =
          effectiveCount > 1
            ? `${baseTitle} (${frameAngle || `Take ${i + 1}`})`
            : baseTitle;

        const job = await repo.save(
          repo.create({
            workspaceId: id.workspaceId,
            batchId,
            companyId: input.companyId,
            projectId: input.projectId ?? null,
            jobKind: 'CHARACTER_SHEET',
            title: title.slice(0, 200),
            modelKey: spec.key,
            routingMode,
            status: 'QUEUED',
            progress: 0,
            estimatedCostUsd: estimatedPerJob,
            inputPayloadJson: {
              productKitId: productKit?.id ?? null,
              productKitIds: productKits.map((k) => k.id),
              productName: combinedProductName,
              productAssetIds: input.productAssetIds ?? null,
              presetId: preset?.id ?? null,
              avatarPresetId: castingPreset?.id ?? null,
              avatarPresetIds: castingPresets.map((p) => p.id),
              avatarName: resolvedAvatarName,
              environmentPresetId: environmentPreset?.id ?? null,
              environmentPresetIds: environmentPresets.map((p) => p.id),
              environmentName: resolvedEnvironmentName,
              environmentPrompt: resolvedEnvironmentPrompt,
              compiledPrompt: jobPrompt,
              aspectRatio,
              resolution,
              quality: input.quality,
              angles,
              angleLayout,
            },
            attemptsJson: [],
            outputAssetIdsJson: [],
            createdById: id.memberId,
          }),
        );
        created.push(job);
      }

      return created;
    });

    for (const job of jobs) {
      await this.aiQueue.add(DELIVERY_STUDIO_JOB, {
        workspaceId: id.workspaceId,
        jobId: job.id,
      });
    }

    return {
      batchId,
      jobs: jobs.map((j) => this.mapJob(j)),
    };
  }

  async analyzeVideoPromptWithGemini(
    auth: WorkspaceAuthContext,
    rawInput: unknown,
    planOptions?: {
      maxRefImages?: number;
      extraReferenceAssetIds?: string[];
    },
  ) {
    const parsed = analyzeVideoPromptSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ??
          'Invalid Gemini video prompt analysis request.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);

    const spec =
      getStudioModelSpec(input.modelKey || 'seedance-2.5') ??
      STUDIO_MODEL_CATALOG.find((m) => m.kind === 'VIDEO')!;
    const usesAtTokens = Boolean(spec.capabilities.usesAtMentionTokens);
    const imgPrefix = usesAtTokens ? '@image' : 'Image ';
    const vidPrefix = usesAtTokens ? '@video' : 'Video ';

    const loaded = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);

      const refVideo = await manager
        .getRepository(DeliveryStudioReferenceVideoEntity)
        .findOne({
          where: { id: input.referenceVideoId, workspaceId: id.workspaceId },
        });
      if (!refVideo) {
        throw new NotFoundException('Selected reference video not found.');
      }

      const mergedCharAssetIds = this.mergeOrderedIds(
        input.characterAssetId,
        input.characterAssetIds,
      );
      const charRows = mergedCharAssetIds.length
        ? await manager.getRepository(DeliveryStudioAssetEntity).find({
            where: { id: In(mergedCharAssetIds), workspaceId: id.workspaceId },
          })
        : [];
      const charById = new Map(charRows.map((a) => [a.id, a]));
      const characterAssets = mergedCharAssetIds
        .map((cid) => charById.get(cid))
        .filter((a): a is DeliveryStudioAssetEntity => Boolean(a));
      const characterAsset = characterAssets[0] ?? null;
      const extraReferenceAssets = await this.loadOrderedStudioAssets(
        manager,
        id.workspaceId,
        planOptions?.extraReferenceAssetIds ?? [],
      );

      const mergedProductKitIds = this.mergeOrderedIds(
        input.productKitId,
        input.productKitIds,
        ...(input.productKitIds?.length
          ? []
          : [characterAsset?.productKitId ?? null]),
      );
      const kitRows = mergedProductKitIds.length
        ? await manager.getRepository(DeliveryStudioProductKitEntity).find({
            where: { id: In(mergedProductKitIds), workspaceId: id.workspaceId },
          })
        : [];
      const kitById = new Map(kitRows.map((k) => [k.id, k]));
      const productKits = mergedProductKitIds
        .map((kid) => kitById.get(kid))
        .filter((k): k is DeliveryStudioProductKitEntity => Boolean(k));
      const productKit = productKits[0] ?? null;

      const mergedCastingIds = this.mergeOrderedIds(input.castingPresetIds);
      const castingRows = mergedCastingIds.length
        ? await manager.getRepository(DeliveryStudioPresetEntity).find({
            where: { id: In(mergedCastingIds), workspaceId: id.workspaceId },
          })
        : [];
      const castingById = new Map(castingRows.map((p) => [p.id, p]));
      const castingPresets = mergedCastingIds
        .map((pid) => castingById.get(pid))
        .filter((p): p is DeliveryStudioPresetEntity => Boolean(p));

      const charMeta = (characterAsset?.metadataJson ?? {}) as Record<
        string,
        unknown
      >;
      const inheritedEnvPresetId =
        input.environmentPresetId ??
        (typeof charMeta.environmentPresetId === 'string'
          ? charMeta.environmentPresetId
          : null);
      const mergedEnvPresetIds = this.mergeOrderedIds(
        input.environmentPresetId,
        input.environmentPresetIds,
        input.environmentPresetIds?.length ? null : inheritedEnvPresetId,
      );
      const envRows = mergedEnvPresetIds.length
        ? await manager.getRepository(DeliveryStudioPresetEntity).find({
            where: { id: In(mergedEnvPresetIds), workspaceId: id.workspaceId },
          })
        : [];
      const envById = new Map(envRows.map((p) => [p.id, p]));
      const environmentPresets = mergedEnvPresetIds
        .map((pid) => envById.get(pid))
        .filter((p): p is DeliveryStudioPresetEntity => Boolean(p));
      const environmentPreset = environmentPresets[0] ?? null;

      const inheritedEnvPrompt =
        typeof charMeta.environmentPrompt === 'string'
          ? charMeta.environmentPrompt
          : '';
      const combinedEnvPrompts = environmentPresets
        .map((p, idx) =>
          environmentPresets.length > 1
            ? `Location ${idx + 1} (${p.name}): ${p.masterPrompt}`
            : p.masterPrompt,
        )
        .filter(Boolean)
        .join(' | ');
      const resolvedEnvironmentPrompt =
        input.environmentOverride?.trim() ||
        combinedEnvPrompts ||
        environmentPreset?.masterPrompt ||
        inheritedEnvPrompt ||
        '';

      const resolvedProductAssetIds =
        input.productAssetIds && input.productAssetIds.length > 0
          ? input.productAssetIds
          : productKit &&
              characterAsset?.productKitId === productKit.id &&
              Array.isArray(charMeta.productAssetIds) &&
              charMeta.productAssetIds.length > 0
            ? (charMeta.productAssetIds.filter(
                (v): v is string => typeof v === 'string',
              ) as string[])
            : null;

      const presetsMissingPhoto = castingPresets.filter(
        (preset) => !preset.configJson?.referenceImageStorageKey,
      );
      if (presetsMissingPhoto.length > 0) {
        throw new BadRequestException(
          `Add a reference photo to ${presetsMissingPhoto.map((preset) => `"${preset.name}"`).join(', ')} before using ${presetsMissingPhoto.length === 1 ? 'this avatar' : 'these avatars'} in a video.`,
        );
      }

      const brandNotes = await this.readBrandNotesSnippet(
        manager,
        id.workspaceId,
        characterAsset?.projectId ?? refVideo.projectId ?? null,
      );

      const ops = await manager
        .getRepository(DeliveryOperationsEntity)
        .findOneBy({ workspaceId: id.workspaceId });
      const overrideGeminiApiKey = this.readDecryptedGeminiKeyFromConfig(
        id.workspaceId,
        ops?.state?.studioGeminiConfig,
      );
      const preferredGeminiModelId =
        normalizeGeminiModelId(input.promptModelId) ??
        normalizeGeminiModelId(ops?.state?.studioGeminiConfig?.modelId);

      return {
        refVideo,
        characterAsset,
        characterAssets,
        productKit,
        productKits,
        castingPresets,
        environmentPresets,
        resolvedProductAssetIds,
        extraReferenceAssets,
        resolvedEnvironmentPrompt,
        brandNotes,
        overrideGeminiApiKey,
        preferredGeminiModelId,
      };
    });

    const maxRefImages =
      planOptions?.maxRefImages ?? spec.capabilities.maxReferenceImages;
    const plan = planStudioVideoReferences({
      imgPrefix,
      maxRefImages,
      characterAssets: loaded.characterAssets,
      extraReferenceAssets: loaded.extraReferenceAssets,
      castingPresets: loaded.castingPresets,
      productKits: loaded.productKits,
      requestedAssetIds: loaded.resolvedProductAssetIds,
      castOutfitAssignments: input.castOutfitAssignments,
    });
    const plannedCharAssets = plan.plannedChars;
    const plannedKitAssets = plan.plannedKitAssets;
    const productName =
      loaded.productKits.length > 1
        ? loaded.productKits.map((k) => k.name).join(' + ')
        : loaded.productKit?.name ||
          loaded.characterAsset?.title ||
          'featured garment';

    const fallbackPromptParams = {
      usesAtMentionTokens: usesAtTokens,
      characterToken: plannedCharAssets.length > 0 ? `${imgPrefix}1` : null,
      productTokens: plannedKitAssets.map((item, idx) => ({
        token: item.token,
        label: describeKitAssetLabel({
          kitName: item.kitName,
          item,
          isMultiProduct: plan.isMultiProduct,
          fallbackIndex: idx + 1,
        }),
        view: describeProductImageView(item.role),
      })),
      productGroups: plan.productGroups,
      cast: plan.cast,
      videoToken: `${vidPrefix}1`,
      productName,
      productNotes: loaded.productKits
        .map((k) => k.notes)
        .filter(Boolean)
        .join(' | '),
      environmentPrompt: loaded.resolvedEnvironmentPrompt,
      brandNotes: loaded.brandNotes,
      customNotes: input.customNotes?.trim() || '',
    };

    if (!this.promptAi) {
      const prompt = buildStructuredFallbackVideoPrompt(fallbackPromptParams);
      return {
        prompt,
        source: 'FALLBACK' as const,
        modelId: null,
        summary:
          'Prompt AI service is unavailable; used structured recreation template.',
        analyzedImageCount:
          plannedCharAssets.length +
          plannedKitAssets.length +
          plan.stagedAvatars.length,
        referenceVideoDurationSec:
          loaded.refVideo.mediaMeta?.durationSec ?? null,
      };
    }

    const driver = this.storage.getCurrentDriver();
    const images: StudioPromptImageInput[] = [];
    const imageMetaByToken = new Map<
      string,
      | { kind: 'CHARACTER_SHEET'; assetId: string; sha256: string }
      | {
          kind: 'PRODUCT';
          productKitId: string;
          itemId: string;
          sha256: string;
        }
    >();

    for (const [charIndex, charAsset] of plannedCharAssets.entries()) {
      const idx = charIndex + 1;
      const charToken = `${imgPrefix}${idx}`;
      const rawCachedChar = (
        (charAsset.metadataJson ?? {}) as Record<string, unknown>
      ).aiVisualAnalysis as StudioCachedImageAnalysis | undefined | null;
      const validCachedChar =
        !input.forceReanalyzeImages &&
        rawCachedChar &&
        typeof rawCachedChar.description === 'string' &&
        rawCachedChar.description.trim().length > 0 &&
        (!charAsset.sha256 || rawCachedChar.sha256 === charAsset.sha256)
          ? rawCachedChar
          : null;

      imageMetaByToken.set(charToken, {
        kind: 'CHARACTER_SHEET',
        assetId: charAsset.id,
        sha256: charAsset.sha256 ?? '',
      });

      if (validCachedChar) {
        images.push({
          token: charToken,
          role: 'CHARACTER_SHEET',
          label: charAsset.title || `Character Sheet ${idx}`,
          mimeType: charAsset.mimeType,
          cachedAnalysis: validCachedChar.description,
        });
      } else {
        try {
          const bytes = await readStreamToBuffer(
            await driver.readFile({ filePath: charAsset.storageKey }),
          );
          images.push({
            token: charToken,
            role: 'CHARACTER_SHEET',
            label: charAsset.title || `Character Sheet ${idx}`,
            mimeType: charAsset.mimeType,
            bytes,
          });
        } catch (err) {
          this.logger.warn(
            `Skipped unreadable character sheet ${charAsset.id} during Gemini prompt analysis: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    for (const item of plannedKitAssets) {
      const prodToken = item.token;
      const rawCachedProd = item.aiVisualAnalysis;
      const validCachedProd =
        !input.forceReanalyzeImages &&
        rawCachedProd &&
        typeof rawCachedProd.description === 'string' &&
        rawCachedProd.description.trim().length > 0 &&
        (!item.sha256 || rawCachedProd.sha256 === item.sha256)
          ? rawCachedProd
          : null;

      imageMetaByToken.set(prodToken, {
        kind: 'PRODUCT',
        productKitId: item.productKitId,
        itemId: item.id,
        sha256: item.sha256 ?? '',
      });

      const view = describeProductImageView(item.role);
      const itemLabel = `${describeKitAssetLabel({
        kitName: item.kitName,
        item,
        isMultiProduct: plan.isMultiProduct,
        fallbackIndex: plannedKitAssets.indexOf(item) + 1,
      })}${view ? ` (catalog tag: ${view})` : ''}`;

      if (validCachedProd) {
        images.push({
          token: prodToken,
          role: 'PRODUCT',
          label: itemLabel,
          mimeType: item.mimeType,
          cachedAnalysis: validCachedProd.description,
        });
      } else {
        try {
          const bytes = await readStreamToBuffer(
            await driver.readFile({ filePath: item.storageKey }),
          );
          images.push({
            token: prodToken,
            role: 'PRODUCT',
            label: itemLabel,
            mimeType: item.mimeType,
            bytes,
          });
        } catch (err) {
          this.logger.warn(
            `Skipped unreadable product image ${item.id} during Gemini prompt analysis: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    // Also include explicit multi-character avatar or multi-environment reference photos if slots remain
    const extraPresetRefs: Array<{
      role: 'AVATAR' | 'ENVIRONMENT';
      preset: DeliveryStudioPresetEntity;
    }> = [
      ...plan.stagedAvatars.map((preset) => ({
        role: 'AVATAR' as const,
        preset,
      })),
      ...(loaded.environmentPresets.length > 1 ||
      (loaded.environmentPresets.length > 0 &&
        (input.environmentPresetIds?.length ||
          input.environmentPresetId ||
          plannedCharAssets.length === 0))
        ? loaded.environmentPresets.map((preset) => ({
            role: 'ENVIRONMENT' as const,
            preset,
          }))
        : []),
    ];

    let nextPresetIndex =
      plannedCharAssets.length +
      plan.plannedExtras.length +
      plannedKitAssets.length;
    for (const ref of extraPresetRefs) {
      if (nextPresetIndex >= maxRefImages) break;
      const refKey = ref.preset.configJson?.referenceImageStorageKey;
      const refMime = ref.preset.configJson?.referenceImageMimeType;
      if (!refKey || !refMime) continue;
      nextPresetIndex += 1;
      const presetToken = `${imgPrefix}${nextPresetIndex}`;
      try {
        const bytes = await readStreamToBuffer(
          await driver.readFile({ filePath: refKey }),
        );
        images.push({
          token: presetToken,
          role: ref.role,
          label: ref.preset.name || ref.role,
          mimeType: refMime,
          bytes,
        });
      } catch {
        // Non-fatal
      }
    }

    // Reuse saved reference video analysis from DB whenever sha256 matches and user didn't force video re-analysis
    const existingVideoAnalysis = loaded.refVideo.mediaMeta?.aiVideoAnalysis;
    const validCachedVideoAnalysis =
      !input.forceReanalyzeVideo &&
      existingVideoAnalysis &&
      typeof existingVideoAnalysis.analysisText === 'string' &&
      existingVideoAnalysis.analysisText.trim().length > 0 &&
      (!loaded.refVideo.sha256 ||
        existingVideoAnalysis.sha256 === loaded.refVideo.sha256)
        ? existingVideoAnalysis
        : null;

    let resolvedVideoAnalysis: StudioCachedVideoAnalysis | null =
      validCachedVideoAnalysis;
    let videoAnalysisFromCache = Boolean(validCachedVideoAnalysis);
    let videoAnalysisSaved = false;

    const workDir = await fs.mkdtemp(
      path.join(os.tmpdir(), 'otogrow-studio-analyze-'),
    );
    try {
      let streamedVideoPath: string | undefined;

      if (!resolvedVideoAnalysis) {
        const rawExt = extensionForMime(loaded.refVideo.mimeType);
        const rawVideoPath = path.join(workDir, `ref.${rawExt}`);
        try {
          const videoStream = await driver.readFile({
            filePath: loaded.refVideo.storageKey,
          });
          await pipeline(videoStream, createWriteStream(rawVideoPath));
          streamedVideoPath = rawVideoPath;
        } catch (err) {
          this.logger.warn(
            `Could not read reference video ${loaded.refVideo.id} for Gemini prompt analysis: ${err instanceof Error ? err.message : String(err)}`,
          );
        }

        if (!streamedVideoPath) {
          const prompt =
            buildStructuredFallbackVideoPrompt(fallbackPromptParams);
          return {
            prompt,
            source: 'FALLBACK' as const,
            modelId: null,
            summary:
              'Reference video file could not be read from storage; used structured recreation template.',
            analyzedImageCount: images.length,
            newlyAnalyzedImageCount: 0,
            cachedImageCount: images.filter((i) => Boolean(i.cachedAnalysis))
              .length,
            videoAnalysisFromCache: false,
            videoAnalysisSaved: false,
            videoAnalysisText: null,
            videoAnalyzedAt: null,
            referenceVideoDurationSec:
              loaded.refVideo.mediaMeta?.durationSec ?? null,
          };
        }

        // Analyze reference video once and save its reusable breakdown straight into the video DB record
        if (typeof this.promptAi.analyzeReferenceVideo === 'function') {
          const videoAnalyzed = await this.promptAi.analyzeReferenceVideo({
            label:
              loaded.refVideo.title ||
              loaded.refVideo.originalFileName ||
              'Reference Video',
            mimeType: loaded.refVideo.mimeType,
            durationSec: loaded.refVideo.mediaMeta?.durationSec ?? null,
            filePath: streamedVideoPath,
            overrideApiKey: loaded.overrideGeminiApiKey,
            preferredModelId: loaded.preferredGeminiModelId,
          });

          if (videoAnalyzed) {
            const cachedRecord: StudioCachedVideoAnalysis = {
              sha256: loaded.refVideo.sha256 ?? '',
              analysisText: videoAnalyzed.analysisText,
              modelId: videoAnalyzed.modelId,
              analyzedAt: new Date().toISOString(),
              mode: videoAnalyzed.mode,
            };
            resolvedVideoAnalysis = cachedRecord;
            videoAnalysisFromCache = false;
            try {
              const refRepo = this.dataSource.getRepository(
                DeliveryStudioReferenceVideoEntity,
              );
              const freshRef = await refRepo.findOne({
                where: { id: loaded.refVideo.id, workspaceId: id.workspaceId },
              });
              if (freshRef) {
                freshRef.mediaMeta = {
                  ...(freshRef.mediaMeta ?? {}),
                  aiVideoAnalysis: cachedRecord,
                };
                await refRepo.save(freshRef);
                videoAnalysisSaved = true;
              }
            } catch (saveErr) {
              this.logger.warn(
                `Could not persist cached analysis on reference video ${loaded.refVideo.id}: ${saveErr instanceof Error ? saveErr.message : String(saveErr)}`,
              );
            }
          }
        }
      }

      const generated = await this.promptAi.generateVideoPromptFromMedia({
        usesAtMentionTokens: usesAtTokens,
        images,
        video: {
          token: `${vidPrefix}1`,
          label:
            loaded.refVideo.title ||
            loaded.refVideo.originalFileName ||
            'Reference Video',
          mimeType: loaded.refVideo.mimeType,
          durationSec: loaded.refVideo.mediaMeta?.durationSec ?? null,
          filePath: resolvedVideoAnalysis ? undefined : streamedVideoPath,
          cachedAnalysis: resolvedVideoAnalysis?.analysisText ?? null,
        },
        productName,
        productNotes: fallbackPromptParams.productNotes,
        environmentPrompt: loaded.resolvedEnvironmentPrompt,
        brandNotes: loaded.brandNotes,
        customNotes: input.customNotes?.trim() || '',
        productGroups: plan.productGroups,
        cast: plan.cast,
        overrideApiKey: loaded.overrideGeminiApiKey,
        preferredModelId: loaded.preferredGeminiModelId,
      });

      // Persist newly analyzed image descriptions back to DB so future runs never re-analyze the same images
      const newImageAnalyses = generated.newImageAnalyses ?? {};
      const newTokens = Object.keys(newImageAnalyses);
      if (newTokens.length > 0 && generated.modelId) {
        const analyzedAt = new Date().toISOString();
        const productUpdates = new Map<
          string,
          Map<string, StudioCachedImageAnalysis>
        >();

        for (const tok of newTokens) {
          const desc = newImageAnalyses[tok]?.trim();
          const meta = imageMetaByToken.get(tok);
          if (!desc || !meta) continue;
          const record: StudioCachedImageAnalysis = {
            sha256: meta.sha256,
            description: desc,
            modelId: generated.modelId,
            analyzedAt,
          };

          if (meta.kind === 'CHARACTER_SHEET') {
            try {
              const assetRepo = this.dataSource.getRepository(
                DeliveryStudioAssetEntity,
              );
              const freshAsset = await assetRepo.findOne({
                where: { id: meta.assetId, workspaceId: id.workspaceId },
              });
              if (freshAsset) {
                freshAsset.metadataJson = {
                  ...(freshAsset.metadataJson ?? {}),
                  aiVisualAnalysis: record,
                };
                await assetRepo.save(freshAsset);
              }
            } catch (err) {
              this.logger.warn(
                `Could not save image analysis for character sheet ${meta.assetId}: ${err instanceof Error ? err.message : String(err)}`,
              );
            }
          } else {
            const kitMap =
              productUpdates.get(meta.productKitId) ??
              new Map<string, StudioCachedImageAnalysis>();
            kitMap.set(meta.itemId, record);
            productUpdates.set(meta.productKitId, kitMap);
          }
        }

        for (const [kitId, itemMap] of productUpdates.entries()) {
          try {
            const kitRepo = this.dataSource.getRepository(
              DeliveryStudioProductKitEntity,
            );
            const freshKit = await kitRepo.findOne({
              where: { id: kitId, workspaceId: id.workspaceId },
            });
            if (freshKit) {
              freshKit.assetsJson = (freshKit.assetsJson ?? []).map((item) => {
                const updatedAnalysis = itemMap.get(item.id);
                return updatedAnalysis
                  ? { ...item, aiVisualAnalysis: updatedAnalysis }
                  : item;
              });
              await kitRepo.save(freshKit);
            }
          } catch (err) {
            this.logger.warn(
              `Could not save image analyses for product kit ${kitId}: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        }
      }

      const cachedImageCount = images.filter((i) =>
        Boolean(i.cachedAnalysis),
      ).length;
      const newlyAnalyzedImageCount =
        generated.newlyAnalyzedImagesCount ?? images.length - cachedImageCount;

      if (generated.source === 'GEMINI') {
        await this.credits
          ?.recordUsage({
            workspaceId: id.workspaceId,
            memberId: id.memberId,
            companyId: input.companyId,
            actionKind: 'PROMPT_AI',
            modelKey: generated.modelId ?? 'gemini',
            providerUsed: 'gemini',
            usdCost: 0.02,
            description: `Gemini prompt analysis (${images.length} images + reference video)`,
          })
          .catch(() => undefined);
      }

      return {
        prompt: generated.prompt,
        source: generated.source,
        modelId: generated.modelId,
        summary: generated.summary,
        analyzedImageCount: images.length,
        newlyAnalyzedImageCount,
        cachedImageCount,
        videoAnalysisFromCache,
        videoAnalysisSaved,
        videoAnalysisText: resolvedVideoAnalysis?.analysisText ?? null,
        videoAnalyzedAt: resolvedVideoAnalysis?.analyzedAt ?? null,
        referenceVideoDurationSec:
          loaded.refVideo.mediaMeta?.durationSec ?? null,
      };
    } finally {
      await fs
        .rm(workDir, { recursive: true, force: true })
        .catch(() => undefined);
    }
  }

  async refineVideoPromptWithGemini(
    auth: WorkspaceAuthContext,
    rawInput: unknown,
  ) {
    const parsed = refineVideoPromptSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid video prompt edit request.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);

    const spec =
      getStudioModelSpec(input.modelKey || 'seedance-2.5') ??
      STUDIO_MODEL_CATALOG.find((m) => m.kind === 'VIDEO')!;
    const usesAtTokens = Boolean(spec.capabilities.usesAtMentionTokens);

    const { overrideGeminiApiKey, preferredGeminiModelId } =
      await this.dataSource.transaction(async (manager) => {
        await this.resolveActor(manager, id);
        const ops = await manager
          .getRepository(DeliveryOperationsEntity)
          .findOneBy({ workspaceId: id.workspaceId });
        return {
          overrideGeminiApiKey: this.readDecryptedGeminiKeyFromConfig(
            id.workspaceId,
            ops?.state?.studioGeminiConfig,
          ),
          preferredGeminiModelId:
            normalizeGeminiModelId(input.promptModelId) ??
            normalizeGeminiModelId(ops?.state?.studioGeminiConfig?.modelId),
        };
      });

    if (!this.promptAi) {
      return {
        prompt: input.currentPrompt,
        source: 'FALLBACK' as const,
        modelId: null,
        summary: 'Prompt AI service is unavailable.',
      };
    }

    const refined = await this.promptAi.refineVideoPrompt({
      currentPrompt: input.currentPrompt,
      editInstruction: input.editInstruction,
      usesAtMentionTokens: usesAtTokens,
      overrideApiKey: overrideGeminiApiKey,
      preferredModelId: preferredGeminiModelId,
    });
    if (refined.source === 'GEMINI') {
      await this.credits
        ?.recordUsage({
          workspaceId: id.workspaceId,
          memberId: id.memberId,
          actionKind: 'PROMPT_AI',
          modelKey: refined.modelId ?? 'gemini',
          providerUsed: 'gemini',
          usdCost: 0.01,
          description: 'Gemini video prompt refinement',
        })
        .catch(() => undefined);
    }
    return refined;
  }

  private async loadOrderedStudioAssets(
    manager: EntityManager,
    workspaceId: string,
    assetIds: string[],
  ): Promise<DeliveryStudioAssetEntity[]> {
    if (assetIds.length === 0) return [];
    const rows = await manager
      .getRepository(DeliveryStudioAssetEntity)
      .find({ where: { id: In(assetIds), workspaceId } });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return assetIds
      .map((assetId) => byId.get(assetId))
      .filter((asset): asset is DeliveryStudioAssetEntity => Boolean(asset));
  }

  private async countStageableAvatarPresets(
    workspaceId: string,
    avatarPresetIds: string[],
  ): Promise<number> {
    if (avatarPresetIds.length === 0) return 0;
    const presets = await this.dataSource
      .getRepository(DeliveryStudioPresetEntity)
      .find({ where: { id: In(avatarPresetIds), workspaceId } });
    const shas = new Set<string>();
    for (const preset of presets) {
      const config = preset.configJson;
      if (
        config?.referenceImageStorageKey &&
        config.referenceImageMimeType &&
        config.referenceImageSha256
      ) {
        shas.add(config.referenceImageSha256);
      }
    }
    return shas.size;
  }

  async queueVideoGeneration(auth: WorkspaceAuthContext, rawInput: unknown) {
    const parsed = generateVideoSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid video generation request.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);
    const batchId = input.modelKeys.length > 1 ? v4() : null;

    // If autoPromptWithGemini is enabled and the caller did not already supply a prompt,
    // analyze the Character Sheet + Product Images + Reference Video with Gemini BEFORE opening the DB transaction.
    // Every model in a compare batch shares one prompt, so all of them must
    // number reference images the same way.
    const sharedMaxRefImages = Math.min(
      ...input.modelKeys.map(
        (modelKey) =>
          getStudioModelSpec(modelKey)?.capabilities.maxReferenceImages ?? 8,
      ),
    );
    let autoGeneratedMasterPrompt: string | null = null;
    if (input.autoPromptWithGemini && !input.masterPrompt?.trim()) {
      try {
        const analyzed = await this.analyzeVideoPromptWithGemini(
          auth,
          {
            companyId: input.companyId,
            referenceVideoId: input.referenceVideoId,
            characterAssetId: input.characterAssetId ?? null,
            characterAssetIds: input.characterAssetIds,
            productKitId: input.productKitId ?? null,
            productKitIds: input.productKitIds,
            productAssetIds: input.productAssetIds,
            castingPresetIds: input.castingPresetIds,
            castOutfitAssignments: input.castOutfitAssignments,
            environmentPresetId: input.environmentPresetId ?? null,
            environmentPresetIds: input.environmentPresetIds,
            modelKey: input.modelKeys[0],
            environmentOverride: input.environmentOverride,
            customNotes: input.customNotes,
          },
          {
            maxRefImages: sharedMaxRefImages,
            extraReferenceAssetIds: input.extraReferenceAssetIds,
          },
        );
        if (analyzed.prompt?.trim()) {
          autoGeneratedMasterPrompt = analyzed.prompt.trim();
        }
      } catch (err) {
        this.logger.warn(
          `Auto-prompt with Gemini failed before queueing video; falling back to default template: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    const jobs = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);

      const refVideo = await manager
        .getRepository(DeliveryStudioReferenceVideoEntity)
        .findOne({
          where: { id: input.referenceVideoId, workspaceId: id.workspaceId },
        });
      if (!refVideo) {
        throw new NotFoundException('Selected reference video not found.');
      }

      const mergedCharAssetIds = this.mergeOrderedIds(
        input.characterAssetId,
        input.characterAssetIds,
      );
      const charRows = mergedCharAssetIds.length
        ? await manager.getRepository(DeliveryStudioAssetEntity).find({
            where: { id: In(mergedCharAssetIds), workspaceId: id.workspaceId },
          })
        : [];
      const charById = new Map(charRows.map((a) => [a.id, a]));
      const characterAssets = mergedCharAssetIds
        .map((cid) => charById.get(cid))
        .filter((a): a is DeliveryStudioAssetEntity => Boolean(a));
      const characterAsset = characterAssets[0] ?? null;
      const extraReferenceAssets = await this.loadOrderedStudioAssets(
        manager,
        id.workspaceId,
        input.extraReferenceAssetIds ?? [],
      );

      const mergedProductKitIds = this.mergeOrderedIds(
        input.productKitId,
        input.productKitIds,
        ...(input.productKitIds?.length
          ? []
          : [characterAsset?.productKitId ?? null]),
      );
      const kitRows = mergedProductKitIds.length
        ? await manager.getRepository(DeliveryStudioProductKitEntity).find({
            where: { id: In(mergedProductKitIds), workspaceId: id.workspaceId },
          })
        : [];
      const kitById = new Map(kitRows.map((k) => [k.id, k]));
      const productKits = mergedProductKitIds
        .map((kid) => kitById.get(kid))
        .filter((k): k is DeliveryStudioProductKitEntity => Boolean(k));
      const productKit = productKits[0] ?? null;

      const mergedCastingIds = this.mergeOrderedIds(input.castingPresetIds);
      const castingRows = mergedCastingIds.length
        ? await manager.getRepository(DeliveryStudioPresetEntity).find({
            where: { id: In(mergedCastingIds), workspaceId: id.workspaceId },
          })
        : [];
      const castingById = new Map(castingRows.map((p) => [p.id, p]));
      const castingPresets = mergedCastingIds
        .map((pid) => castingById.get(pid))
        .filter((p): p is DeliveryStudioPresetEntity => Boolean(p));

      const preset = input.presetId
        ? await manager.getRepository(DeliveryStudioPresetEntity).findOne({
            where: { id: input.presetId, workspaceId: id.workspaceId },
          })
        : null;

      // Carry over the EXACT environment from the Character Sheet automatically unless overridden
      const charMeta = (characterAsset?.metadataJson ?? {}) as Record<
        string,
        unknown
      >;
      const inheritedEnvPresetId =
        input.environmentPresetId ??
        (typeof charMeta.environmentPresetId === 'string'
          ? charMeta.environmentPresetId
          : null);
      const mergedEnvPresetIds = this.mergeOrderedIds(
        input.environmentPresetId,
        input.environmentPresetIds,
        input.environmentPresetIds?.length ? null : inheritedEnvPresetId,
      );
      const envRows = mergedEnvPresetIds.length
        ? await manager.getRepository(DeliveryStudioPresetEntity).find({
            where: { id: In(mergedEnvPresetIds), workspaceId: id.workspaceId },
          })
        : [];
      const envById = new Map(envRows.map((p) => [p.id, p]));
      const environmentPresets = mergedEnvPresetIds
        .map((pid) => envById.get(pid))
        .filter((p): p is DeliveryStudioPresetEntity => Boolean(p));
      const environmentPreset = environmentPresets[0] ?? null;

      const inheritedEnvPrompt =
        typeof charMeta.environmentPrompt === 'string'
          ? charMeta.environmentPrompt
          : null;
      const inheritedEnvName =
        typeof charMeta.environmentName === 'string'
          ? charMeta.environmentName
          : null;

      const combinedEnvPrompts = environmentPresets
        .map((p, idx) =>
          environmentPresets.length > 1
            ? `Location ${idx + 1} (${p.name}): ${p.masterPrompt}`
            : p.masterPrompt,
        )
        .filter(Boolean)
        .join(' | ');
      const resolvedEnvironmentPrompt =
        input.environmentOverride?.trim() ||
        combinedEnvPrompts ||
        environmentPreset?.masterPrompt ||
        inheritedEnvPrompt ||
        '';
      const resolvedEnvironmentName =
        environmentPresets.length > 1
          ? environmentPresets.map((p) => p.name).join(' + ')
          : environmentPreset?.name ||
            inheritedEnvName ||
            (input.environmentOverride?.trim() ? 'Custom Environment' : null);

      const providerConfig = await manager
        .getRepository(DeliveryStudioProviderConfigEntity)
        .findOne({ where: { workspaceId: id.workspaceId } });
      const routingMode: StudioRoutingMode =
        input.routingMode ??
        providerConfig?.defaultRoutingMode ??
        'AUTO_FAILOVER';
      const pricingProvider = this.resolvePrimaryProviderForPricing(
        routingMode,
        providerConfig,
      );

      const brandNotes = await this.readBrandNotesSnippet(
        manager,
        id.workspaceId,
        input.projectId,
      );

      const fallbackVideoPreset =
        STARTER_STUDIO_PRESETS.find((p) => p.kind === 'VIDEO_GENERATION') ??
        STARTER_STUDIO_PRESETS[0];
      const defaultTemplate = resolvedEnvironmentPrompt
        ? (STARTER_STUDIO_PRESETS.find(
            (p) =>
              p.kind === 'VIDEO_GENERATION' &&
              p.tagsJson.includes('environment-override'),
          )?.masterPrompt ?? fallbackVideoPreset.masterPrompt)
        : fallbackVideoPreset.masterPrompt;

      const explicitMasterTemplate =
        input.masterPrompt?.trim() ||
        autoGeneratedMasterPrompt ||
        preset?.masterPrompt ||
        null;

      const resolvedProductAssetIds =
        input.productAssetIds && input.productAssetIds.length > 0
          ? input.productAssetIds
          : productKit &&
              characterAsset?.productKitId === productKit.id &&
              Array.isArray(charMeta.productAssetIds) &&
              charMeta.productAssetIds.length > 0
            ? (charMeta.productAssetIds.filter(
                (v): v is string => typeof v === 'string',
              ) as string[])
            : null;

      const presetsMissingPhoto = castingPresets.filter(
        (preset) => !preset.configJson?.referenceImageStorageKey,
      );
      if (presetsMissingPhoto.length > 0) {
        throw new BadRequestException(
          `Add a reference photo to ${presetsMissingPhoto.map((preset) => `"${preset.name}"`).join(', ')} before using ${presetsMissingPhoto.length === 1 ? 'this avatar' : 'these avatars'} in a video.`,
        );
      }

      const combinedProductName =
        productKits.length > 1
          ? productKits.map((k) => k.name).join(' + ')
          : productKit?.name || characterAsset?.title || 'featured garment';
      const combinedProductNotes = productKits
        .map((k) =>
          productKits.length > 1 && k.notes
            ? `${k.name}: ${k.notes}`
            : k.notes || '',
        )
        .filter(Boolean)
        .join(' | ');

      const multiVideoHints: string[] = [];
      if (productKits.length > 1) {
        multiVideoHints.push(
          `Multi-product video: showcase ALL ${productKits.length} products (${combinedProductName}) accurately.`,
        );
      }

      if (environmentPresets.length > 1) {
        multiVideoHints.push(
          `Multi-environment video: transition cleanly across the ${environmentPresets.length} selected environments (${resolvedEnvironmentName}).`,
        );
      }

      const baseCompiledPrompt =
        explicitMasterTemplate || characterAsset
          ? compileStudioPromptTemplate(
              explicitMasterTemplate ?? defaultTemplate,
              {
                product_name: combinedProductName,
                product_notes: combinedProductNotes,
                brand_notes: brandNotes,
                environment:
                  resolvedEnvironmentPrompt ||
                  (characterAsset
                    ? 'the exact environment and lighting shown in the Character Sheet (@image1)'
                    : 'the exact environment and lighting shown in the reference video'),
                reference_notes: refVideo.notes || '',
                custom_notes: [
                  input.customNotes?.trim() || '',
                  ...multiVideoHints,
                ]
                  .filter(Boolean)
                  .join('\n'),
              },
            )
          : '';

      const refDuration = refVideo.mediaMeta?.durationSec;
      const repo = manager.getRepository(DeliveryStudioJobEntity);
      const created: DeliveryStudioJobEntity[] = [];

      const explicitEnvOverrideSelected = Boolean(
        input.environmentPresetIds?.length || input.environmentPresetId,
      );

      for (const modelKey of input.modelKeys) {
        const spec = getStudioModelSpec(modelKey);
        if (!spec || spec.kind !== 'VIDEO') {
          throw new BadRequestException(
            `Unsupported video model "${modelKey}".`,
          );
        }

        const durationSec = Math.max(
          spec.capabilities.minDurationSec ?? 4,
          Math.min(
            spec.capabilities.maxDurationSec ?? 30,
            input.durationSec ?? (refDuration ? Math.round(refDuration) : 8),
          ),
        );
        const resolution =
          input.resolution ??
          preset?.configJson?.resolution ??
          spec.capabilities.defaultResolution;
        const aspectRatio =
          input.aspectRatio ?? preset?.configJson?.aspectRatio ?? '9:16';

        const estimatedCostUsd = estimateStudioJobCostUsd({
          modelKey: spec.key,
          resolution,
          durationSec,
          referenceVideoDurationSec: refDuration ?? durationSec,
          provider: pricingProvider,
        });

        const baseTitle =
          input.title?.trim() ||
          `${combinedProductName || 'AI Video'} × ${refVideo.title}`;
        const title =
          input.modelKeys.length > 1
            ? `${baseTitle} [${spec.label}]`
            : baseTitle;

        const usesAtTokens = Boolean(spec.capabilities.usesAtMentionTokens);
        const imgPrefix = usesAtTokens ? '@image' : 'Image ';
        const vidPrefix = usesAtTokens ? '@video' : 'Video ';
        const plan = planStudioVideoReferences({
          imgPrefix,
          maxRefImages: sharedMaxRefImages,
          characterAssets,
          extraReferenceAssets,
          castingPresets,
          productKits,
          requestedAssetIds: resolvedProductAssetIds,
          castOutfitAssignments: input.castOutfitAssignments,
        });
        const { plannedChars, plannedKitAssets } = plan;

        const effectiveBasePrompt =
          (baseCompiledPrompt &&
            convertPromptTokenStyle(baseCompiledPrompt, usesAtTokens)) ||
          buildStructuredFallbackVideoPrompt({
            usesAtMentionTokens: usesAtTokens,
            characterToken: plannedChars.length > 0 ? `${imgPrefix}1` : null,
            productTokens: plannedKitAssets.map((item, idx) => ({
              token: item.token,
              label: describeKitAssetLabel({
                kitName: item.kitName,
                item,
                isMultiProduct: plan.isMultiProduct,
                fallbackIndex: idx + 1,
              }),
              view: describeProductImageView(item.role),
            })),
            productGroups: plan.productGroups,
            cast: plan.cast,
            videoToken: `${vidPrefix}1`,
            productName: combinedProductName,
            productNotes: combinedProductNotes,
            environmentPrompt: resolvedEnvironmentPrompt,
            brandNotes,
            customNotes: [
              input.customNotes?.trim() || '',
              ...multiVideoHints.filter(
                (hint) => !hint.startsWith('Multi-product video'),
              ),
            ]
              .filter(Boolean)
              .join('\n'),
          });

        const refMappingNote = buildVideoReferenceMappingNote({
          usesAtMentionTokens: usesAtTokens,
          hasCharacterSheet: plannedChars.length > 0,
          productImageCount: plannedKitAssets.length,
          productName: combinedProductName,
          hasReferenceVideo: true,
          existingPrompt: effectiveBasePrompt,
        });
        const promptWithMapping = refMappingNote
          ? `${effectiveBasePrompt}\n${refMappingNote}`.trim()
          : effectiveBasePrompt;
        const castTokensMissing = plan.cast.some(
          (member) => !promptWithMapping.includes(member.token),
        );
        const compiledPrompt =
          castTokensMissing && plan.castAssignmentLines.length > 0
            ? `${promptWithMapping}\nCast and outfits (follow exactly): ${plan.castAssignmentLines.join(' ')} Ignore the clothes worn in the avatar photos.`
            : promptWithMapping;

        const plannedImages: StudioApiInputImageRef[] = [];
        for (const charItem of [...plannedChars, ...plan.plannedExtras]) {
          const idx = plannedImages.length + 1;
          plannedImages.push({
            index: idx,
            token: `${imgPrefix}${idx}`,
            role: 'CHARACTER_SHEET',
            label: charItem.title || `Character Sheet ${idx}`,
            fileName: `character-${charItem.id}.${extensionForMime(charItem.mimeType)}`,
            mimeType: charItem.mimeType,
            mediaPath: null,
            stagedUrl: null,
            sourceRef: { mediaKind: 'studio-asset', id: charItem.id },
          });
        }
        for (const item of plannedKitAssets) {
          const idx = plannedImages.length + 1;
          plannedImages.push({
            index: idx,
            token: `${imgPrefix}${idx}`,
            role: 'PRODUCT',
            label: describeKitAssetLabel({
              kitName: item.kitName,
              item,
              isMultiProduct: plan.isMultiProduct,
              fallbackIndex: idx,
            }),
            fileName:
              item.originalFileName ||
              `${item.role.toLowerCase()}.${extensionForMime(item.mimeType)}`,
            mimeType: item.mimeType,
            mediaPath: null,
            stagedUrl: null,
            sourceRef: {
              mediaKind: 'product-asset',
              id: item.productKitId,
              subId: item.id,
            },
          });
        }

        for (const preset of plan.stagedAvatars) {
          const idx = plannedImages.length + 1;
          const mimeType =
            preset.configJson?.referenceImageMimeType ?? 'image/png';
          plannedImages.push({
            index: idx,
            token: `${imgPrefix}${idx}`,
            role: 'AVATAR',
            label: preset.name || 'Avatar',
            fileName: `avatar-${preset.id}.${extensionForMime(mimeType)}`,
            mimeType,
            mediaPath: null,
            stagedUrl: null,
            sourceRef: { mediaKind: 'preset-thumb', id: preset.id },
          });
        }

        const plannedVideos: StudioApiInputVideoRef[] = [
          {
            index: 1,
            token: `${vidPrefix}1`,
            role: 'REFERENCE_VIDEO',
            label:
              refVideo.title || refVideo.originalFileName || 'Reference Video',
            fileName:
              refVideo.originalFileName ||
              `ref-${refVideo.id}.${extensionForMime(refVideo.mimeType)}`,
            mimeType: refVideo.mimeType,
            durationSec: refVideo.mediaMeta?.durationSec ?? null,
            mediaPath: null,
            thumbnailPath: null,
            stagedUrl: null,
            sourceRef: { mediaKind: 'ref-video', id: refVideo.id },
            thumbRef: refVideo.thumbnailKey
              ? { mediaKind: 'ref-thumb', id: refVideo.id }
              : null,
          },
        ];

        const plannedApiRequest: StudioApiRequestSnapshot = {
          capturedAt: new Date().toISOString(),
          provider: null,
          endpoint: null,
          modelKey: spec.key,
          modelLabel: spec.label,
          routingMode,
          failoverTriggered: false,
          externalTaskId: null,
          prompt: compiledPrompt,
          images: plannedImages,
          videos: plannedVideos,
          rawPayload: null,
        };

        const job = await repo.save(
          repo.create({
            workspaceId: id.workspaceId,
            batchId,
            companyId: input.companyId,
            projectId: input.projectId ?? null,
            jobKind: 'VIDEO_GENERATION',
            title: title.slice(0, 200),
            modelKey: spec.key,
            routingMode,
            status: 'QUEUED',
            progress: 0,
            estimatedCostUsd,
            inputPayloadJson: {
              referenceVideoId: refVideo.id,
              referenceVideoDurationSec: refDuration ?? durationSec,
              characterAssetId: characterAsset?.id ?? null,
              characterAssetIds: characterAssets.map((a) => a.id),
              productKitId: productKit?.id ?? null,
              productKitIds: productKits.map((k) => k.id),
              productAssetIds: resolvedProductAssetIds,
              productName: combinedProductName,
              avatarPresetIds: castingPresets.map((p) => p.id),
              castOutfitAssignments: input.castOutfitAssignments ?? null,
              environmentPresetId:
                environmentPreset?.id ?? inheritedEnvPresetId,
              environmentPresetIds: environmentPresets.map((p) => p.id),
              explicitEnvOverrideSelected,
              environmentName: resolvedEnvironmentName,
              environmentPrompt: resolvedEnvironmentPrompt || null,
              extraReferenceAssetIds: input.extraReferenceAssetIds ?? [],
              presetId: preset?.id ?? null,
              compiledPrompt,
              environmentOverride: resolvedEnvironmentPrompt || null,
              aspectRatio,
              resolution,
              durationSec,
              generateAudio: input.generateAudio ?? true,
              apiRequest: plannedApiRequest,
            },
            attemptsJson: [],
            outputAssetIdsJson: [],
            createdById: id.memberId,
          }),
        );
        created.push(job);
      }

      return created;
    });

    for (const job of jobs) {
      await this.aiQueue.add(DELIVERY_STUDIO_JOB, {
        workspaceId: id.workspaceId,
        jobId: job.id,
      });
    }

    return {
      batchId,
      jobs: jobs.map((j) => this.mapJob(j)),
    };
  }

  async queueBatchVideoGeneration(
    auth: WorkspaceAuthContext,
    rawInput: unknown,
  ) {
    const parsed = batchGenerateVideosSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid batch video request.',
      );
    }
    const input = parsed.data;
    const spec = getStudioModelSpec(input.modelKey);
    if (!spec || spec.kind !== 'VIDEO') {
      throw new BadRequestException(
        'Select a valid video model for the batch.',
      );
    }

    const batchId = v4();
    const id = this.identity(auth);
    const createdJobs: ReturnType<DeliveryStudioService['mapJob']>[] = [];
    let totalEstimatedCredits = 0;

    for (const item of input.items) {
      const res = await this.queueVideoGeneration(auth, {
        companyId: input.companyId,
        projectId: input.projectId ?? null,
        referenceVideoId: item.referenceVideoId,
        characterAssetId: item.characterAssetId ?? null,
        productKitId: item.productKitId ?? null,
        presetId: input.presetId ?? null,
        title: item.title,
        modelKeys: [input.modelKey],
        routingMode: input.routingMode,
        masterPrompt: input.masterPrompt,
        environmentOverride: item.environmentOverride,
        customNotes: item.customNotes,
        aspectRatio: input.aspectRatio,
        resolution: input.resolution,
        durationSec: input.durationSec,
        generateAudio: input.generateAudio,
      });

      // Tag with shared batchId
      if (res.jobs.length > 0) {
        const jobIds = res.jobs.map((j) => j.id);
        await this.dataSource
          .getRepository(DeliveryStudioJobEntity)
          .update({ workspaceId: id.workspaceId, id: In(jobIds) }, { batchId });
        for (const j of res.jobs) {
          j.batchId = batchId;
          totalEstimatedCredits += Number(j.estimatedCredits ?? 0);
          createdJobs.push(j);
        }
      }
    }

    return {
      batchId,
      count: createdJobs.length,
      totalEstimatedCredits: Math.round(totalEstimatedCredits * 100) / 100,
      jobs: createdJobs,
    };
  }

  async retryJob(
    auth: WorkspaceAuthContext,
    jobId: string,
    overrideRoutingMode?: StudioRoutingMode,
  ) {
    if (!isUuidString(jobId)) {
      throw new BadRequestException('Invalid job ID.');
    }
    const id = this.identity(auth);
    const updated = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioJobEntity);
      const job = await repo.findOne({
        where: { id: jobId, workspaceId: id.workspaceId },
      });
      if (!job) throw new NotFoundException('Studio job not found.');
      if (
        ['QUEUED', 'STAGING', 'PROCESSING', 'DOWNLOADING'].includes(job.status)
      ) {
        throw new BadRequestException('This job is still running.');
      }
      if (job.status === 'COMPLETED') {
        throw new BadRequestException(
          'Completed jobs cannot be retried. Start a new generation instead.',
        );
      }
      job.status = 'QUEUED';
      job.progress = 0;
      job.errorMessage = null;
      job.externalTaskId = null;
      job.providerUsed = null;
      job.actualCostUsd = null;
      job.completedAt = null;
      if (overrideRoutingMode) {
        job.routingMode = overrideRoutingMode;
      }
      return repo.save(job);
    });

    await this.aiQueue.add(DELIVERY_STUDIO_JOB, {
      workspaceId: id.workspaceId,
      jobId: updated.id,
    });
    return this.mapJob(updated);
  }

  async cancelJob(auth: WorkspaceAuthContext, jobId: string) {
    if (!isUuidString(jobId)) {
      throw new BadRequestException('Invalid job ID.');
    }
    const id = this.identity(auth);
    const updated = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioJobEntity);
      const job = await repo.findOne({
        where: { id: jobId, workspaceId: id.workspaceId },
      });
      if (!job) throw new NotFoundException('Studio job not found.');
      if (['COMPLETED', 'FAILED', 'CANCELLED'].includes(job.status)) {
        return job;
      }
      job.status = 'CANCELLED';
      job.errorMessage = 'Cancelled by operator.';
      job.completedAt = new Date();
      return repo.save(job);
    });
    return this.mapJob(updated);
  }

  async deleteJob(auth: WorkspaceAuthContext, jobId: string) {
    if (!isUuidString(jobId)) {
      throw new BadRequestException('Invalid job ID.');
    }
    const id = this.identity(auth);
    await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioJobEntity);
      const job = await repo.findOne({
        where: { id: jobId, workspaceId: id.workspaceId },
      });
      if (!job) throw new NotFoundException('Studio job not found.');
      if (
        ['QUEUED', 'STAGING', 'PROCESSING', 'DOWNLOADING'].includes(job.status)
      ) {
        throw new BadRequestException(
          'Cancel the running job before deleting it.',
        );
      }
      await repo.remove(job);
    });
    return { deleted: true, id: jobId };
  }

  async setAssetApproved(
    auth: WorkspaceAuthContext,
    assetId: string,
    approved: boolean,
  ) {
    if (!isUuidString(assetId)) {
      throw new BadRequestException('Invalid studio asset ID.');
    }
    const id = this.identity(auth);
    const saved = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioAssetEntity);
      const asset = await repo.findOne({
        where: { id: assetId, workspaceId: id.workspaceId },
      });
      if (!asset) throw new NotFoundException('Studio asset not found.');
      asset.approved = approved;
      return repo.save(asset);
    });
    return this.mapAsset(saved);
  }

  async updateAsset(auth: WorkspaceAuthContext, rawInput: unknown) {
    const parsed = updateStudioAssetSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid asset update.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);
    const saved = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioAssetEntity);
      const asset = await repo.findOne({
        where: { id: input.assetId, workspaceId: id.workspaceId },
      });
      if (!asset) throw new NotFoundException('Studio asset not found.');
      if (input.title !== undefined) {
        asset.title = input.title;
      }
      if (input.tagsJson !== undefined) {
        asset.tagsJson = input.tagsJson;
      }
      return repo.save(asset);
    });
    return this.mapAsset(saved);
  }

  async archiveAsset(auth: WorkspaceAuthContext, assetId: string) {
    if (!isUuidString(assetId)) {
      throw new BadRequestException('Invalid studio asset ID.');
    }
    const id = this.identity(auth);
    await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const repo = manager.getRepository(DeliveryStudioAssetEntity);
      const asset = await repo.findOne({
        where: { id: assetId, workspaceId: id.workspaceId },
      });
      if (!asset) throw new NotFoundException('Studio asset not found.');
      asset.archived = true;
      await repo.save(asset);
    });
    return { archived: true, id: assetId };
  }

  // =========================================================================
  // 6. Seamless Bridge: AI Video -> Video Assessment -> Dynamic N Text Hooks -> Drive
  // =========================================================================

  private async ensureDeliverableForStudioVideo(
    auth: WorkspaceAuthContext,
    assetId: string,
    options?: {
      serviceKey?: string;
      monthKey?: string;
      driveRootFolderId?: string | null;
      driveTargetFolderId?: string | null;
      driveSubfolderName?: string | null;
      driveSequenceNumber?: number | null;
      driveItemFolderName?: string | null;
      driveFileBaseName?: string | null;
      includeOriginalInVariationFolder?: boolean;
      syncToDriveRequested?: boolean;
      skipAutoDriveSync?: boolean;
      markHasVariations?: boolean;
    },
  ): Promise<{ asset: DeliveryStudioAssetEntity; deliverableId: string }> {
    const id = this.identity(auth);
    const asset = await this.dataSource
      .getRepository(DeliveryStudioAssetEntity)
      .findOne({
        where: { id: assetId, workspaceId: id.workspaceId, archived: false },
      });
    if (!asset) throw new NotFoundException('Studio asset not found.');
    if (asset.kind !== 'GENERATED_VIDEO') {
      throw new BadRequestException(
        'Only generated videos can be sent to AI Text-Hook Studio.',
      );
    }

    const hasExplicitDriveNaming =
      options?.driveSequenceNumber !== undefined ||
      options?.driveItemFolderName !== undefined ||
      options?.driveFileBaseName !== undefined;
    const metaProductName =
      typeof asset.metadataJson?.productName === 'string'
        ? asset.metadataJson.productName.trim()
        : '';
    const resolvedSubfolderName =
      options?.driveSubfolderName !== undefined
        ? options.driveSubfolderName?.trim() || undefined
        : hasExplicitDriveNaming
          ? undefined
          : metaProductName || undefined;
    const resolvedRootFolderId =
      options?.driveRootFolderId !== undefined
        ? options.driveRootFolderId?.trim() || undefined
        : undefined;
    const resolvedTargetFolderId =
      options?.driveTargetFolderId !== undefined
        ? options.driveTargetFolderId?.trim() || undefined
        : undefined;
    const resolvedSequenceNumber =
      typeof options?.driveSequenceNumber === 'number' &&
      Number.isFinite(options.driveSequenceNumber) &&
      options.driveSequenceNumber > 0
        ? Math.floor(options.driveSequenceNumber)
        : undefined;
    const resolvedItemFolderName =
      options?.driveItemFolderName !== undefined
        ? options.driveItemFolderName?.trim() || undefined
        : undefined;
    const resolvedFileBaseName =
      options?.driveFileBaseName !== undefined
        ? options.driveFileBaseName?.trim() || undefined
        : undefined;

    if (asset.deliverableId) {
      if (
        options?.driveRootFolderId !== undefined ||
        options?.driveTargetFolderId !== undefined ||
        options?.driveSubfolderName !== undefined ||
        options?.driveSequenceNumber !== undefined ||
        options?.driveItemFolderName !== undefined ||
        options?.driveFileBaseName !== undefined ||
        options?.includeOriginalInVariationFolder !== undefined ||
        options?.syncToDriveRequested !== undefined ||
        options?.markHasVariations
      ) {
        const delivRepo = this.dataSource.getRepository(
          DeliveryDeliverableEntity,
        );
        const existingDeliv = await delivRepo.findOne({
          where: { id: asset.deliverableId, workspaceId: id.workspaceId },
        });
        if (existingDeliv) {
          existingDeliv.mediaMeta = {
            ...(existingDeliv.mediaMeta ?? {}),
            ...(options?.driveRootFolderId !== undefined
              ? { driveRootFolderId: resolvedRootFolderId ?? null }
              : {}),
            ...(options?.driveTargetFolderId !== undefined
              ? { driveTargetFolderId: resolvedTargetFolderId ?? null }
              : {}),
            ...(options?.driveSubfolderName !== undefined ||
            hasExplicitDriveNaming
              ? { driveSubfolderName: resolvedSubfolderName ?? null }
              : {}),
            ...(options?.driveSequenceNumber !== undefined
              ? { driveSequenceNumber: resolvedSequenceNumber ?? null }
              : {}),
            ...(options?.driveItemFolderName !== undefined
              ? { driveItemFolderName: resolvedItemFolderName ?? null }
              : {}),
            ...(options?.driveFileBaseName !== undefined
              ? { driveFileBaseName: resolvedFileBaseName ?? null }
              : {}),
            ...(options?.includeOriginalInVariationFolder !== undefined
              ? {
                  includeOriginalInVariationFolder:
                    options.includeOriginalInVariationFolder,
                }
              : {}),
            ...(options?.syncToDriveRequested !== undefined
              ? { syncToDriveRequested: options.syncToDriveRequested }
              : {}),
          };
          if (options?.markHasVariations) {
            existingDeliv.hasVariations = true;
          }
          await delivRepo.save(existingDeliv);
        }
      }
      return { asset, deliverableId: asset.deliverableId };
    }

    const workspace = await this.dataSource
      .getRepository(WorkspaceEntity)
      .findOneByOrFail({ id: id.workspaceId });

    const resolvedMonthKey =
      options?.monthKey ||
      (typeof this.driveService?.resolveClientActiveMonthKey === 'function'
        ? await this.driveService.resolveClientActiveMonthKey(
            id.workspaceId,
            asset.companyId,
          )
        : currentMonthKey());

    const created = await this.deliverables.createUploadedDeliverable(
      workspace,
      id.memberId,
      id.userWorkspaceId,
      {
        companyId: asset.companyId,
        projectId: asset.projectId ?? undefined,
        serviceKey: options?.serviceKey?.trim() || 'AI Video',
        monthKey: resolvedMonthKey,
        title: asset.title,
        description: `Generated in Otogrow AI Studio (${asset.modelKey} via ${asset.providerUsed}).`,
        assetKind: 'VIDEO',
        originalFileName: `${asset.title.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 80)}.${extensionForMime(asset.mimeType)}`,
        storageKey: asset.storageKey,
        thumbnailKey: asset.thumbnailKey,
        mimeType: asset.mimeType,
        sizeBytes: Number(asset.sizeBytes ?? 0),
        mediaMeta: {
          ...(asset.mediaMeta ?? {}),
          ...(resolvedRootFolderId
            ? { driveRootFolderId: resolvedRootFolderId }
            : {}),
          ...(resolvedTargetFolderId
            ? { driveTargetFolderId: resolvedTargetFolderId }
            : {}),
          ...(resolvedSubfolderName
            ? { driveSubfolderName: resolvedSubfolderName }
            : {}),
          ...(resolvedSequenceNumber
            ? { driveSequenceNumber: resolvedSequenceNumber }
            : {}),
          ...(resolvedItemFolderName
            ? { driveItemFolderName: resolvedItemFolderName }
            : {}),
          ...(resolvedFileBaseName
            ? { driveFileBaseName: resolvedFileBaseName }
            : {}),
          ...(options?.includeOriginalInVariationFolder !== undefined
            ? {
                includeOriginalInVariationFolder:
                  options.includeOriginalInVariationFolder,
              }
            : {}),
          ...(options?.syncToDriveRequested !== undefined
            ? { syncToDriveRequested: options.syncToDriveRequested }
            : {}),
        },
        publishImmediately: false,
        skipAutoDriveSync: options?.skipAutoDriveSync ?? true,
      },
    );

    if (options?.markHasVariations) {
      const delivRepo = this.dataSource.getRepository(
        DeliveryDeliverableEntity,
      );
      await delivRepo
        .update(
          { id: created.id, workspaceId: id.workspaceId },
          { hasVariations: true },
        )
        .catch(() => undefined);
    }

    asset.deliverableId = created.id;
    asset.approved = true;
    await this.dataSource.getRepository(DeliveryStudioAssetEntity).save(asset);

    return { asset, deliverableId: created.id };
  }

  async getClientDriveFolders(
    auth: WorkspaceAuthContext,
    companyId: string,
    search?: string | null,
    rootFolderId?: string | null,
    folderId?: string | null,
    projectId?: string | null,
  ) {
    if (!isUuidString(companyId)) {
      throw new BadRequestException('Invalid client company ID.');
    }
    if (!this.driveService) {
      const monthKey = currentMonthKey();
      return {
        connected: false,
        clientMapped: false,
        rootFolderId: null,
        rootFolderName: null,
        rootFolderWebUrl: null,
        selectedRootFolderId: null,
        rootFolders: [] as Array<{
          id: string;
          name: string;
          webViewLink: string | null;
          label?: string | null;
          projectId?: string | null;
          isDefault: boolean;
        }>,
        monthStartDay: 1,
        monthStartDaySource: 'DEFAULT' as const,
        activeMonthKey: monthKey,
        activeCycleLabel: '',
        expectedMonthFolderName: monthKey,
        matchedMonthFolder: null,
        selectedFolder: null,
        isDirectRootContainer: false,
        monthSubfolders: [] as Array<{
          id: string;
          name: string;
          webViewLink: string | null;
        }>,
        monthItems: [] as Array<{
          id: string;
          name: string;
          kind: 'folder' | 'file';
          mimeType: string;
          webViewLink: string | null;
          sequenceNumber: number | null;
        }>,
        nextSequenceNumber: 1,
        detectedFolderPrefix: '',
        suggestedFolderName: 'video 1',
        monthFolderCount: 0,
        monthVideoCount: 0,
        suggestedSaveStyle: 'NUMBERED_FOLDER' as const,
        subfolders: [] as Array<{
          id: string;
          name: string;
          webViewLink: string | null;
        }>,
      };
    }
    return this.driveService.listClientSubfolders(
      auth,
      companyId,
      search,
      rootFolderId,
      folderId,
      projectId,
    );
  }

  async linkClientDriveFolder(auth: WorkspaceAuthContext, rawInput: unknown) {
    if (!this.driveService) {
      throw new ServiceUnavailableException(
        'Google Drive integration is not available in this workspace.',
      );
    }
    return this.driveService.linkClientFolderByUrl(auth, rawInput);
  }

  async removeClientDriveFolder(auth: WorkspaceAuthContext, rawInput: unknown) {
    if (!this.driveService) {
      throw new ServiceUnavailableException(
        'Google Drive integration is not available in this workspace.',
      );
    }
    return this.driveService.removeClientFolder(auth, rawInput);
  }

  async saveHookDefault(auth: WorkspaceAuthContext, rawInput: unknown) {
    const parsed = saveStudioHookDefaultSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid hook default settings.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);
    const key = input.companyId ?? '__workspace__';

    const rawStyle: Record<string, unknown> = { ...(input.styleConfig ?? {}) };
    if (
      typeof rawStyle.borderRadiusPx === 'number' &&
      rawStyle.backgroundRadiusPx === undefined
    ) {
      rawStyle.backgroundRadiusPx = rawStyle.borderRadiusPx;
    }
    delete rawStyle.borderRadiusPx;
    delete rawStyle.presetKey;

    const setting: StudioHookDefaultSetting = {
      styleConfig: rawStyle,
      startSec: input.startSec ?? 0,
      durationSec: input.durationSec ?? 3.5,
      updatedAt: new Date().toISOString(),
    };

    await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const opsRepo = manager.getRepository(DeliveryOperationsEntity);
      let ops = await opsRepo.findOne({
        where: { workspaceId: id.workspaceId },
      });
      if (!ops) {
        ops = opsRepo.create({
          workspaceId: id.workspaceId,
          state: newDeliveryOperations(),
        });
      }
      const nextState = {
        ...newDeliveryOperations(),
        ...(ops.state ?? {}),
        studioHookDefaults: {
          ...(ops.state?.studioHookDefaults ?? {}),
          [key]: setting,
        },
      };
      ops.state = nextState;
      await opsRepo.save(ops);
    });

    return {
      key,
      hookDefault: setting,
    };
  }

  async saveVideoToDrive(auth: WorkspaceAuthContext, rawInput: unknown) {
    const parsed = saveStudioVideoToDriveSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid Drive save request.',
      );
    }
    const input = parsed.data;
    const { asset, deliverableId } = await this.ensureDeliverableForStudioVideo(
      auth,
      input.assetId,
      {
        serviceKey: input.serviceKey,
        monthKey: input.monthKey,
        driveRootFolderId: input.driveRootFolderId ?? null,
        driveTargetFolderId: input.driveTargetFolderId ?? null,
        driveSubfolderName:
          input.driveSubfolderName !== undefined
            ? input.driveSubfolderName
            : null,
        driveSequenceNumber: input.driveSequenceNumber ?? undefined,
        driveFileBaseName: input.driveFileBaseName ?? undefined,
      },
    );

    if (!asset.approved) {
      asset.approved = true;
      await this.dataSource
        .getRepository(DeliveryStudioAssetEntity)
        .save(asset);
    }

    let queuedDriveSync = false;
    if (this.driveService) {
      queuedDriveSync = await this.driveService
        .enqueueDeliverableSyncIfConnected(asset.workspaceId, deliverableId)
        .catch(() => false);
    }

    return {
      asset: this.mapAsset(asset),
      deliverableId,
      queuedDriveSync,
    };
  }

  async suggestHooksForVideo(
    auth: WorkspaceAuthContext,
    rawInput: unknown,
  ): Promise<{
    asset: ReturnType<DeliveryStudioService['mapAsset']>;
    deliverableId: string;
    hookProject: HookProjectDTO;
  }> {
    const parsed = suggestHooksForStudioAssetSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid hook suggestion request.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);

    const { asset, deliverableId } = await this.ensureDeliverableForStudioVideo(
      auth,
      input.assetId,
      { serviceKey: input.serviceKey, monthKey: input.monthKey },
    );

    // Load saved Hook Master Prompt Preset + Working Examples (preferring explicit preset -> client brand preset -> workspace preset)
    let presetMasterPrompt: string | undefined;
    let presetExamples: string[] = [];
    let presetPlatform:
      | 'TIKTOK'
      | 'INSTAGRAM_REELS'
      | 'META_ADS'
      | 'YOUTUBE_SHORTS'
      | 'ALL'
      | undefined;
    let presetFunnel: 'COLD' | 'WARM' | 'RETARGETING' | 'ORGANIC' | undefined;

    const presetRepo = this.dataSource.getRepository(
      DeliveryStudioPresetEntity,
    );
    let resolvedPreset: DeliveryStudioPresetEntity | null = null;
    if (input.hookPresetId) {
      resolvedPreset = await presetRepo.findOne({
        where: { id: input.hookPresetId, workspaceId: id.workspaceId },
      });
    } else if (typeof presetRepo.find === 'function') {
      const candidates = await presetRepo.find({
        where: {
          workspaceId: id.workspaceId,
          kind: 'TEXT_HOOK',
          archived: false,
        },
        order: { isDefault: 'DESC', updatedAt: 'DESC' },
      });
      resolvedPreset =
        candidates.find((p) => p.companyId === asset.companyId) ??
        candidates.find((p) => !p.companyId) ??
        null;
    }

    if (resolvedPreset) {
      presetMasterPrompt = resolvedPreset.masterPrompt || undefined;
      presetExamples = resolvedPreset.examplesJson ?? [];
      presetPlatform = resolvedPreset.configJson?.platform;
      presetFunnel = resolvedPreset.configJson?.funnelStage;
    }

    // Read workspace Studio Gemini API key if configured so AI hook suggestions use real Gemini even without global admin key
    let overrideGeminiApiKey: string | null = null;
    try {
      const ops = await this.dataSource
        .getRepository(DeliveryOperationsEntity)
        .findOne({ where: { workspaceId: id.workspaceId } });
      overrideGeminiApiKey = this.readDecryptedGeminiKeyFromConfig(
        id.workspaceId,
        ops?.state?.studioGeminiConfig ?? null,
      );
    } catch {
      overrideGeminiApiKey = null;
    }

    // Step A: Assess the actual generated video + website + Brand Knowledge
    await this.videoHooks.analyzeContext(
      auth,
      {
        deliverableId,
        websiteUrl: input.websiteUrl ?? undefined,
        refreshVideo: input.refreshVideoAnalysis ?? false,
      },
      { overrideGeminiApiKey },
    );

    // Step B: Generate AI text hooks using Video Assessment + Brand Knowledge + Master Prompt + Fed-in Examples
    const hookProject = await this.videoHooks.generateSuggestions(
      auth,
      {
        deliverableId,
        websiteUrl: input.websiteUrl ?? undefined,
        creativeInput: {
          platform: input.platform ?? presetPlatform ?? 'ALL',
          funnelStage: input.funnelStage ?? presetFunnel ?? 'COLD',
          campaignGoal: input.campaignGoal,
          offerAngle: input.offerAngle,
          toneOverride: input.toneOverride,
          customDirection: input.customDirection,
          masterPrompt: input.masterPrompt?.trim() || presetMasterPrompt,
          exampleHooks:
            input.exampleHooks && input.exampleHooks.length > 0
              ? input.exampleHooks
              : presetExamples.length > 0
                ? presetExamples
                : undefined,
          variationCount: input.suggestionCount ?? 8,
        },
      },
      { overrideGeminiApiKey },
    );

    if (asset.hookProjectId !== hookProject.id) {
      asset.hookProjectId = hookProject.id;
      await this.dataSource
        .getRepository(DeliveryStudioAssetEntity)
        .save(asset);
    }

    await this.credits
      ?.recordUsage({
        workspaceId: id.workspaceId,
        memberId: id.memberId,
        companyId: asset.companyId,
        actionKind: 'HOOK_AI',
        modelKey: 'gemini',
        providerUsed: 'gemini',
        usdCost: 0.02,
        description: `AI text hook suggestions for "${asset.title}"`,
      })
      .catch(() => undefined);

    return {
      asset: this.mapAsset(asset),
      deliverableId,
      hookProject,
    };
  }

  async renderSelectedHooksForVideo(
    auth: WorkspaceAuthContext,
    rawInput: unknown,
  ): Promise<{
    asset: ReturnType<DeliveryStudioService['mapAsset']>;
    deliverableId: string;
    hookProject: HookProjectDTO;
  }> {
    const parsed = renderSelectedHooksForStudioAssetSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid hook render request.',
      );
    }
    const input = parsed.data;
    const { asset, deliverableId } = await this.ensureDeliverableForStudioVideo(
      auth,
      input.assetId,
      {
        driveRootFolderId: input.driveRootFolderId ?? undefined,
        driveTargetFolderId: input.driveTargetFolderId ?? undefined,
        driveSubfolderName:
          input.driveSubfolderName !== undefined
            ? input.driveSubfolderName
            : input.driveItemFolderName || input.driveSequenceNumber
              ? null
              : undefined,
        driveSequenceNumber: input.driveSequenceNumber ?? undefined,
        driveItemFolderName: input.driveItemFolderName ?? undefined,
        includeOriginalInVariationFolder:
          input.includeOriginalInVariationFolder ?? true,
        syncToDriveRequested: input.syncToDrive !== false,
        skipAutoDriveSync: true,
        markHasVariations: true,
      },
    );

    const presetStyle = input.stylePreset
      ? HOOK_STYLE_PRESETS[input.stylePreset]
      : {};
    const rawStyleConfig: Record<string, unknown> = {
      ...(input.styleConfig ?? {}),
    };
    if (
      typeof rawStyleConfig.borderRadiusPx === 'number' &&
      rawStyleConfig.backgroundRadiusPx === undefined
    ) {
      rawStyleConfig.backgroundRadiusPx = rawStyleConfig.borderRadiusPx;
    }
    const allowedStyleKeys = new Set(Object.keys(hookStyleConfigSchema.shape));
    const filteredStyleConfig: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawStyleConfig)) {
      if (allowedStyleKeys.has(k) && v !== undefined) {
        filteredStyleConfig[k] = v;
      }
    }
    const mergedStyleCandidate = {
      ...DEFAULT_HOOK_STYLE,
      ...presetStyle,
      ...filteredStyleConfig,
    };
    const parsedStyle = hookStyleConfigSchema.safeParse(mergedStyleCandidate);
    if (!parsedStyle.success) {
      throw new BadRequestException(
        parsedStyle.error.issues[0]?.message ??
          'Invalid hook text style configuration.',
      );
    }
    const defaultStyleConfig: Partial<HookStyleConfig> = parsedStyle.data;

    const maxDur =
      asset.mediaMeta?.durationSec && asset.mediaMeta.durationSec > 1
        ? asset.mediaMeta.durationSec
        : 12;

    const variations = input.hooks.map((h, idx) => {
      const startSec = h.startSec ?? 0;
      const endSec = Math.min(
        maxDur,
        Math.max(startSec + 1.5, h.endSec ?? Math.min(maxDur, 3.8)),
      );
      return {
        variationNumber: idx + 1,
        hookText: h.hookText,
        angleTag: h.angleTag ?? '',
        rationale: h.rationale ?? '',
        startSec,
        endSec,
      };
    });

    if (input.saveAsClientDefault) {
      const firstVar = variations[0];
      await this.saveHookDefault(auth, {
        companyId: asset.companyId,
        styleConfig: defaultStyleConfig as Record<string, unknown>,
        startSec: firstVar ? firstVar.startSec : 0,
        durationSec: firstVar
          ? Math.max(
              0.5,
              Number((firstVar.endSec - firstVar.startSec).toFixed(2)),
            )
          : 3.5,
      }).catch(() => undefined);
    }

    // Save exact N selected variations (e.g., 3, 4, or N!)
    const savedProject = await this.videoHooks.saveProject(auth, {
      deliverableId,
      defaultStyleConfig,
      variations,
    });

    // Persist any client-rendered Canvas WYSIWYG PNG overlays BEFORE queuing FFmpeg
    const id = this.identity(auth);
    const workspace = await this.dataSource
      .getRepository(WorkspaceEntity)
      .findOneBy({ id: id.workspaceId });
    if (workspace) {
      await Promise.all(
        input.hooks.map(async (hook, idx) => {
          const dataUrl = hook?.overlayPngDataUrl;
          const targetVar = savedProject.variations[idx];
          if (!dataUrl || !targetVar) return;
          const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(
            dataUrl.trim(),
          );
          if (!match) return;
          const pngBuf = Buffer.from(match[1], 'base64');
          if (pngBuf.length === 0 || pngBuf.length > 20 * 1024 * 1024) return;
          const tmpFile = path.join(
            os.tmpdir(),
            `otogrow-studio-overlay-${targetVar.id}-${v4().slice(0, 8)}.png`,
          );
          try {
            await fs.writeFile(tmpFile, pngBuf);
            await this.videoHooks.saveVariationOverlayPng(
              workspace,
              id.memberId,
              id.userWorkspaceId,
              targetVar.id,
              tmpFile,
              pngBuf.length,
            );
          } catch (err) {
            this.logger.warn(
              `Could not save Canvas PNG overlay for variation ${targetVar.id}: ${err instanceof Error ? err.message : String(err)}`,
            );
          } finally {
            await fs.rm(tmpFile, { force: true }).catch(() => undefined);
          }
        }),
      );
    }

    // Queue FFmpeg renders — DeliveryVideoHooksService triggers ONE complete Drive sync once all variations finish rendering
    // so 1.mp4, 2.mp4, ..., and original.mp4 upload together into the target folder (never prematurely uploading original-only).
    const queuedProject = await this.videoHooks.queueRender(auth, {
      deliverableId,
      variationIds: savedProject.variations.map((v) => v.id),
    });

    const allAlreadyReady =
      queuedProject.variations.length > 0 &&
      queuedProject.variations.every((v) => v.renderStatus === 'READY');
    if (input.syncToDrive !== false && this.driveService) {
      if (allAlreadyReady) {
        await this.driveService
          .enqueueDeliverableSyncIfConnected(asset.workspaceId, deliverableId)
          .catch(() => false);
      } else {
        // Only mark QUEUED after queueRender has succeeded so a validation/queue error never strands the deliverable in QUEUED
        const connected =
          typeof this.driveService.isWorkspaceConnected === 'function'
            ? await this.driveService
                .isWorkspaceConnected(asset.workspaceId)
                .catch(() => false)
            : false;
        if (connected) {
          await this.dataSource
            .getRepository(DeliveryDeliverableEntity)
            .update(
              { id: deliverableId, workspaceId: asset.workspaceId },
              { driveSyncStatus: 'QUEUED', driveSyncError: null },
            )
            .catch(() => undefined);
        }
      }
    }

    if (asset.hookProjectId !== queuedProject.id) {
      asset.hookProjectId = queuedProject.id;
      await this.dataSource
        .getRepository(DeliveryStudioAssetEntity)
        .save(asset);
    }

    return {
      asset: this.mapAsset(asset),
      deliverableId,
      hookProject: queuedProject,
    };
  }

  async getHookProjectForStudioVideo(
    auth: WorkspaceAuthContext,
    assetId: string,
  ): Promise<HookProjectDTO | null> {
    if (!isUuidString(assetId)) {
      throw new BadRequestException('Invalid asset ID.');
    }
    const id = this.identity(auth);
    const asset = await this.dataSource
      .getRepository(DeliveryStudioAssetEntity)
      .findOne({
        where: { id: assetId, workspaceId: id.workspaceId },
      });
    if (!asset || !asset.deliverableId) return null;
    return this.videoHooks.getOrCreateProject(auth, asset.deliverableId);
  }

  // =========================================================================
  // 7. BullMQ Async Execution Engine (WaveSpeed Primary -> Kie.ai Failover)
  // =========================================================================

  async executeJob(workspaceId: string, jobId: string): Promise<void> {
    if (this.activeJobExecutions.has(jobId)) {
      this.logger.log(
        `Skipping duplicate concurrent execution for studio job ${jobId}.`,
      );
      return;
    }
    this.activeJobExecutions.add(jobId);

    const jobRepo = this.dataSource.getRepository(DeliveryStudioJobEntity);
    try {
      const job = await jobRepo.findOne({ where: { id: jobId, workspaceId } });
      if (!job || job.status === 'CANCELLED' || job.status === 'COMPLETED') {
        return;
      }

      const spec = getStudioModelSpec(job.modelKey);
      if (!spec) {
        job.status = 'FAILED';
        job.errorMessage = `Unsupported model "${job.modelKey}".`;
        job.completedAt = new Date();
        await jobRepo.save(job);
        return;
      }

      const isResumingInFlight = Boolean(
        job.externalTaskId &&
        job.providerUsed &&
        ['PROCESSING', 'DOWNLOADING'].includes(job.status),
      );

      if (!isResumingInFlight) {
        job.status = 'STAGING';
        job.progress = 5;
        job.startedAt = job.startedAt ?? new Date();
        job.errorMessage = null;
        await jobRepo.save(job);
      }

      try {
        const credentials = await this.loadDecryptedCredentials(workspaceId);
        const payload = job.inputPayloadJson ?? {};
        const driver = this.storage.getCurrentDriver();

        const characterAssetIds = this.mergeOrderedIds(
          typeof payload.characterAssetId === 'string'
            ? payload.characterAssetId
            : null,
          Array.isArray(payload.characterAssetIds)
            ? (payload.characterAssetIds as string[])
            : null,
          Array.isArray(payload.extraReferenceAssetIds)
            ? (payload.extraReferenceAssetIds as string[])
            : null,
          typeof payload.sourceImageAssetId === 'string'
            ? payload.sourceImageAssetId
            : null,
        );
        const characterAssetId = characterAssetIds[0] ?? null;
        const productKitIds = this.mergeOrderedIds(
          typeof payload.productKitId === 'string'
            ? payload.productKitId
            : null,
          Array.isArray(payload.productKitIds)
            ? (payload.productKitIds as string[])
            : null,
        );
        const productKitId = productKitIds[0] ?? null;
        const requestedAssetIds = Array.isArray(payload.productAssetIds)
          ? (payload.productAssetIds as string[])
          : null;
        const referenceVideoId =
          typeof payload.referenceVideoId === 'string'
            ? payload.referenceVideoId
            : null;
        const compiledPrompt =
          typeof payload.compiledPrompt === 'string'
            ? payload.compiledPrompt
            : job.title;

        let execResult: StudioRouterExecutionResult;
        let latestApiRequest: StudioApiRequestSnapshot | null =
          payload.apiRequest && typeof payload.apiRequest === 'object'
            ? (payload.apiRequest as StudioApiRequestSnapshot)
            : null;

        const resumeProvider: StudioProviderId | null =
          job.providerUsed === 'wavespeed' || job.providerUsed === 'kie'
            ? job.providerUsed
            : null;

        if (isResumingInFlight && job.externalTaskId && resumeProvider) {
          this.logger.log(
            `Resuming in-flight ${resumeProvider} task ${job.externalTaskId} for studio job ${job.id}.`,
          );
          const resumed = await this.router.resumeExistingTask({
            provider: resumeProvider,
            modelKey: job.modelKey,
            externalTaskId: job.externalTaskId,
            credentials,
            onProgress: async (status, progress, externalTaskId) => {
              await jobRepo.update(
                { id: job.id, workspaceId },
                {
                  status,
                  progress,
                  ...(externalTaskId ? { externalTaskId } : {}),
                },
              );
            },
          });
          execResult = {
            providerUsed: resumeProvider,
            endpoint: latestApiRequest?.endpoint ?? resumeProvider,
            failoverTriggered: job.failoverTriggered,
            externalTaskId: job.externalTaskId,
            outputUrls: resumed.outputUrls,
            actualCostUsd: resumed.actualCostUsd,
            requestPayload: latestApiRequest?.rawPayload ?? {},
            stagedImageUrls:
              latestApiRequest?.images
                ?.map((i) => i.stagedUrl)
                .filter((u): u is string => Boolean(u)) ?? [],
            stagedVideoUrls:
              latestApiRequest?.videos
                ?.map((v) => v.stagedUrl)
                .filter((u): u is string => Boolean(u)) ?? [],
            attempts: job.attemptsJson ?? [],
          };
        } else {
          const referenceImages: StudioStageableMediaFile[] = [];
          const referenceVideos: StudioStageableMediaFile[] = [];
          const imageRefsMeta: StudioApiInputImageRef[] = [];
          const videoRefsMeta: StudioApiInputVideoRef[] = [];
          const seenImageShas = new Set<string>();
          const maxRefImages = Math.max(
            1,
            spec.capabilities.maxReferenceImages || 8,
          );
          const usesAtTokens = Boolean(spec.capabilities.usesAtMentionTokens);
          const imgPrefix = usesAtTokens ? '@image' : 'Image ';
          const vidPrefix = usesAtTokens ? '@video' : 'Video ';

          // 1) Attach Character Sheets / Source Image Assets (supports multi-character & end-screen animation)
          if (characterAssetIds.length > 0) {
            const charRepo = this.dataSource.getRepository(
              DeliveryStudioAssetEntity,
            );
            const charRows = await charRepo.find({
              where: { id: In(characterAssetIds), workspaceId },
            });
            const charById = new Map(charRows.map((a) => [a.id, a]));
            for (const cid of characterAssetIds) {
              if (referenceImages.length >= maxRefImages) break;
              const charAsset = charById.get(cid);
              if (!charAsset) continue;
              if (charAsset.sha256 && seenImageShas.has(charAsset.sha256)) {
                continue;
              }
              if (charAsset.sha256) seenImageShas.add(charAsset.sha256);

              const fileName = `character-${charAsset.id}.${extensionForMime(charAsset.mimeType)}`;
              referenceImages.push({
                sha256: charAsset.sha256,
                fileName,
                mimeType: charAsset.mimeType,
                kind: 'IMAGE',
                cachedWavespeedUrl: isFreshStagedUrl(
                  charAsset.stagedUrlsJson,
                  'wavespeed',
                ),
                cachedKieUrl: isFreshStagedUrl(charAsset.stagedUrlsJson, 'kie'),
                readBytes: async () =>
                  readStreamToBuffer(
                    await driver.readFile({ filePath: charAsset.storageKey }),
                  ),
                onStagedUrl: async (provider, url, expiresAt) => {
                  charAsset.stagedUrlsJson = {
                    ...(charAsset.stagedUrlsJson ?? {}),
                    [provider]: {
                      url,
                      uploadedAt: new Date().toISOString(),
                      expiresAt,
                    },
                  };
                  await charRepo.save(charAsset);
                },
              });
              const idx = imageRefsMeta.length + 1;
              imageRefsMeta.push({
                index: idx,
                token: `${imgPrefix}${idx}`,
                role: 'CHARACTER_SHEET',
                label: charAsset.title || `Character Sheet ${idx}`,
                fileName,
                mimeType: charAsset.mimeType,
                mediaPath: null,
                stagedUrl: null,
                sourceRef: { mediaKind: 'studio-asset', id: charAsset.id },
              });
            }
          }

          // 1b) Attach connected Brand Logo (@image1 for End Screens) before product images
          const brandLogoKey =
            typeof payload.brandLogoStorageKey === 'string'
              ? payload.brandLogoStorageKey
              : null;
          const brandLogoMime =
            typeof payload.brandLogoMimeType === 'string'
              ? payload.brandLogoMimeType
              : 'image/png';
          const brandLogoSha =
            typeof payload.brandLogoSha256 === 'string'
              ? payload.brandLogoSha256
              : null;
          const brandLogoFileName =
            typeof payload.brandLogoFileName === 'string' &&
            payload.brandLogoFileName.trim()
              ? payload.brandLogoFileName.trim()
              : `brand-logo.${extensionForMime(brandLogoMime)}`;
          if (
            brandLogoKey &&
            referenceImages.length < maxRefImages &&
            (!brandLogoSha || !seenImageShas.has(brandLogoSha))
          ) {
            if (brandLogoSha) seenImageShas.add(brandLogoSha);
            referenceImages.push({
              sha256:
                brandLogoSha ??
                createHash('sha256').update(brandLogoKey).digest('hex'),
              fileName: brandLogoFileName,
              mimeType: brandLogoMime,
              kind: 'IMAGE',
              readBytes: async () =>
                readStreamToBuffer(
                  await driver.readFile({ filePath: brandLogoKey }),
                ),
              onStagedUrl: async () => undefined,
            });
            const idx = imageRefsMeta.length + 1;
            imageRefsMeta.push({
              index: idx,
              token: `${imgPrefix}${idx}`,
              role: 'BRAND_LOGO',
              label:
                typeof payload.brandName === 'string' &&
                payload.brandName.trim()
                  ? `${payload.brandName.trim()} Logo`
                  : 'Brand Logo',
              fileName: brandLogoFileName,
              mimeType: brandLogoMime,
              mediaPath: null,
              stagedUrl: null,
              sourceRef: { mediaKind: 'brand-logo', id: job.companyId },
            });
          }

          const avatarPresetIds = this.mergeOrderedIds(
            typeof payload.avatarPresetId === 'string'
              ? payload.avatarPresetId
              : null,
            Array.isArray(payload.avatarPresetIds)
              ? (payload.avatarPresetIds as string[])
              : null,
          );
          const envPresetIds = this.mergeOrderedIds(
            typeof payload.environmentPresetId === 'string'
              ? payload.environmentPresetId
              : null,
            Array.isArray(payload.environmentPresetIds)
              ? (payload.environmentPresetIds as string[])
              : null,
          );
          const explicitEnvOverride = Boolean(
            payload.explicitEnvOverrideSelected || envPresetIds.length > 1,
          );
          const stagesAvatars = shouldStageAvatarReferences({
            characterSheetCount: characterAssetId ? 1 : 0,
            avatarCount: avatarPresetIds.length,
          });

          // 2) Attach Product Kit images across ALL selected product kits (front, back, detail, etc.)
          if (
            productKitIds.length > 0 &&
            referenceImages.length < maxRefImages
          ) {
            const kitRepo = this.dataSource.getRepository(
              DeliveryStudioProductKitEntity,
            );
            const kitRows = await kitRepo.find({
              where: { id: In(productKitIds), workspaceId },
            });
            const kitById = new Map(kitRows.map((k) => [k.id, k]));
            const orderedKits = productKitIds
              .map((kid) => kitById.get(kid))
              .filter((k): k is DeliveryStudioProductKitEntity => Boolean(k));
            const isVideoJob = job.jobKind === 'VIDEO_GENERATION';
            const reservedAvatarSlots =
              isVideoJob && stagesAvatars
                ? await this.countStageableAvatarPresets(
                    workspaceId,
                    avatarPresetIds,
                  )
                : 0;
            // Character sheet jobs keep sequential picking because their
            // queued prompt numbers product photos in kit order.
            const pickedPerKit = pickKitAssetsForStaging({
              kitAssetLists: orderedKits.map((kit) =>
                selectKitAssetsForRequest(kit, requestedAssetIds),
              ),
              budget:
                maxRefImages -
                referenceImages.length -
                Math.min(
                  reservedAvatarSlots,
                  Math.max(0, maxRefImages - referenceImages.length),
                ),
              seenShas: seenImageShas,
              balanced: isVideoJob,
            });
            for (const [kitIndex, kit] of orderedKits.entries()) {
              for (const item of pickedPerKit[kitIndex]) {
                const fileName =
                  item.originalFileName ||
                  `${item.role.toLowerCase()}.${extensionForMime(item.mimeType)}`;
                referenceImages.push({
                  sha256: item.sha256,
                  fileName,
                  mimeType: item.mimeType,
                  kind: 'IMAGE',
                  cachedWavespeedUrl: isFreshStagedUrl(
                    item.stagedUrls,
                    'wavespeed',
                  ),
                  cachedKieUrl: isFreshStagedUrl(item.stagedUrls, 'kie'),
                  readBytes: async () =>
                    readStreamToBuffer(
                      await driver.readFile({ filePath: item.storageKey }),
                    ),
                  onStagedUrl: async (provider, url, expiresAt) => {
                    item.stagedUrls = {
                      ...(item.stagedUrls ?? {}),
                      [provider]: {
                        url,
                        uploadedAt: new Date().toISOString(),
                        expiresAt,
                      },
                    };
                    await kitRepo.save(kit);
                  },
                });
                const idx = imageRefsMeta.length + 1;
                imageRefsMeta.push({
                  index: idx,
                  token: `${imgPrefix}${idx}`,
                  role: 'PRODUCT',
                  label:
                    productKitIds.length > 1
                      ? `${kit.name} - ${item.label || item.role || `Image ${idx}`}`
                      : item.label || item.role || `Product Image ${idx}`,
                  fileName,
                  mimeType: item.mimeType,
                  mediaPath: null,
                  stagedUrl: null,
                  sourceRef: {
                    mediaKind: 'product-asset',
                    id: kit.id,
                    subId: item.id,
                  },
                });
              }
            }
          }

          // 2b) Attach uploaded Avatar & Environment preset reference photos (supports single & multi-mode!)

          const presetIdsToStage: Array<{
            id: string;
            prefix: 'avatar' | 'environment';
          }> = [];
          if (stagesAvatars) {
            for (const aid of avatarPresetIds) {
              presetIdsToStage.push({ id: aid, prefix: 'avatar' });
            }
          }
          if (!characterAssetId || explicitEnvOverride) {
            for (const eid of envPresetIds) {
              presetIdsToStage.push({ id: eid, prefix: 'environment' });
            }
          }
          if (
            presetIdsToStage.length > 0 &&
            referenceImages.length < maxRefImages
          ) {
            const presetRepo = this.dataSource.getRepository(
              DeliveryStudioPresetEntity,
            );
            for (const specRef of presetIdsToStage) {
              if (referenceImages.length >= maxRefImages) break;
              const refPreset = await presetRepo.findOne({
                where: { id: specRef.id, workspaceId },
              });
              const refKey = refPreset?.configJson?.referenceImageStorageKey;
              const refMime = refPreset?.configJson?.referenceImageMimeType;
              const refSha = refPreset?.configJson?.referenceImageSha256;
              if (refPreset && refKey && refMime && refSha) {
                if (seenImageShas.has(refSha)) continue;
                seenImageShas.add(refSha);

                const fileName = `${specRef.prefix}-${refPreset.id}.${extensionForMime(refMime)}`;
                referenceImages.push({
                  sha256: refSha,
                  fileName,
                  mimeType: refMime,
                  kind: 'IMAGE',
                  readBytes: async () =>
                    readStreamToBuffer(
                      await driver.readFile({ filePath: refKey }),
                    ),
                  onStagedUrl: async () => undefined,
                });
                const idx = imageRefsMeta.length + 1;
                imageRefsMeta.push({
                  index: idx,
                  token: `${imgPrefix}${idx}`,
                  role: specRef.prefix === 'avatar' ? 'AVATAR' : 'ENVIRONMENT',
                  label:
                    refPreset.name ||
                    (specRef.prefix === 'avatar' ? 'Avatar' : 'Environment'),
                  fileName,
                  mimeType: refMime,
                  mediaPath: null,
                  stagedUrl: null,
                  sourceRef: { mediaKind: 'preset-thumb', id: refPreset.id },
                });
              }
            }
          }

          // 2c) Attach optional uploaded End Screen reference image
          const endScreenRefKey =
            typeof payload.referenceImageStorageKey === 'string'
              ? payload.referenceImageStorageKey
              : null;
          const endScreenRefMime =
            typeof payload.referenceImageMimeType === 'string'
              ? payload.referenceImageMimeType
              : 'image/png';
          const endScreenRefSha =
            typeof payload.referenceImageSha256 === 'string'
              ? payload.referenceImageSha256
              : null;
          if (
            endScreenRefKey &&
            referenceImages.length < maxRefImages &&
            (!endScreenRefSha || !seenImageShas.has(endScreenRefSha))
          ) {
            if (endScreenRefSha) seenImageShas.add(endScreenRefSha);
            const fileName = `endscreen-ref.${extensionForMime(endScreenRefMime)}`;
            referenceImages.push({
              sha256:
                endScreenRefSha ??
                createHash('sha256').update(endScreenRefKey).digest('hex'),
              fileName,
              mimeType: endScreenRefMime,
              kind: 'IMAGE',
              readBytes: async () =>
                readStreamToBuffer(
                  await driver.readFile({ filePath: endScreenRefKey }),
                ),
              onStagedUrl: async () => undefined,
            });
            const idx = imageRefsMeta.length + 1;
            imageRefsMeta.push({
              index: idx,
              token: `${imgPrefix}${idx}`,
              role: 'ENVIRONMENT',
              label: 'End Screen Reference Image',
              fileName,
              mimeType: endScreenRefMime,
              mediaPath: null,
              stagedUrl: null,
            });
          }

          // 3) Attach Reference Video (@video1) for video generation
          if (referenceVideoId) {
            const refVideo = await this.dataSource
              .getRepository(DeliveryStudioReferenceVideoEntity)
              .findOne({ where: { id: referenceVideoId, workspaceId } });
            if (!refVideo) {
              throw new Error('Reference video was removed before generation.');
            }
            const fileName =
              refVideo.originalFileName ||
              `ref-${refVideo.id}.${extensionForMime(refVideo.mimeType)}`;
            referenceVideos.push({
              sha256: refVideo.sha256,
              fileName,
              mimeType: refVideo.mimeType,
              kind: 'VIDEO',
              cachedWavespeedUrl: isFreshStagedUrl(
                refVideo.stagedUrlsJson,
                'wavespeed',
              ),
              cachedKieUrl: isFreshStagedUrl(refVideo.stagedUrlsJson, 'kie'),
              readBytes: async () =>
                readStreamToBuffer(
                  await driver.readFile({ filePath: refVideo.storageKey }),
                ),
              onStagedUrl: async (provider, url, expiresAt) => {
                refVideo.stagedUrlsJson = {
                  ...(refVideo.stagedUrlsJson ?? {}),
                  [provider]: {
                    url,
                    uploadedAt: new Date().toISOString(),
                    expiresAt,
                  },
                };
                await this.dataSource
                  .getRepository(DeliveryStudioReferenceVideoEntity)
                  .save(refVideo);
              },
            });
            const idx = videoRefsMeta.length + 1;
            videoRefsMeta.push({
              index: idx,
              token: `${vidPrefix}${idx}`,
              role: 'REFERENCE_VIDEO',
              label: refVideo.title || fileName,
              fileName,
              mimeType: refVideo.mimeType,
              durationSec: refVideo.mediaMeta?.durationSec ?? null,
              mediaPath: null,
              thumbnailPath: null,
              stagedUrl: null,
              sourceRef: { mediaKind: 'ref-video', id: refVideo.id },
              thumbRef: refVideo.thumbnailKey
                ? { mediaKind: 'ref-thumb', id: refVideo.id }
                : null,
            });
          }

          const buildSnapshot = (params: {
            provider: StudioProviderId | null;
            endpoint: string | null;
            failoverTriggered: boolean;
            externalTaskId: string | null;
            stagedImageUrls: string[];
            stagedVideoUrls: string[];
            rawPayload: Record<string, unknown> | null;
          }): StudioApiRequestSnapshot => ({
            capturedAt: new Date().toISOString(),
            provider: params.provider,
            endpoint: params.endpoint,
            modelKey: spec.key,
            modelLabel: spec.label,
            routingMode: job.routingMode,
            failoverTriggered: params.failoverTriggered,
            externalTaskId: params.externalTaskId,
            prompt: compiledPrompt,
            images: imageRefsMeta
              .slice(0, spec.capabilities.maxReferenceImages)
              .map((meta, idx) => ({
                ...meta,
                stagedUrl: params.stagedImageUrls[idx] ?? null,
              })),
            videos: videoRefsMeta
              .slice(0, spec.capabilities.maxReferenceVideos)
              .map((meta, idx) => ({
                ...meta,
                stagedUrl: params.stagedVideoUrls[idx] ?? null,
              })),
            rawPayload: params.rawPayload,
          });

          latestApiRequest = buildSnapshot({
            provider: null,
            endpoint: null,
            failoverTriggered: false,
            externalTaskId: null,
            stagedImageUrls: [],
            stagedVideoUrls: [],
            rawPayload: null,
          });

          execResult = await this.router.execute(
            {
              modelKey: job.modelKey,
              prompt: compiledPrompt,
              routingMode: job.routingMode,
              aspectRatio:
                typeof payload.aspectRatio === 'string'
                  ? payload.aspectRatio
                  : undefined,
              resolution:
                typeof payload.resolution === 'string'
                  ? payload.resolution
                  : undefined,
              quality:
                typeof payload.quality === 'string'
                  ? (payload.quality as 'low' | 'medium' | 'high' | 'max')
                  : undefined,
              durationSec:
                typeof payload.durationSec === 'number'
                  ? payload.durationSec
                  : undefined,
              generateAudio:
                typeof payload.generateAudio === 'boolean'
                  ? payload.generateAudio
                  : undefined,
              referenceImages,
              referenceVideos,
              onRequestPrepared: async (prepared) => {
                latestApiRequest = buildSnapshot({
                  provider: prepared.provider,
                  endpoint: prepared.endpoint,
                  failoverTriggered: false,
                  externalTaskId: null,
                  stagedImageUrls: prepared.stagedImageUrls,
                  stagedVideoUrls: prepared.stagedVideoUrls,
                  rawPayload: prepared.requestPayload,
                });
                job.inputPayloadJson = {
                  ...(job.inputPayloadJson ?? {}),
                  apiRequest: latestApiRequest,
                };
                await jobRepo.update(
                  { id: job.id, workspaceId },
                  {
                    providerUsed: prepared.provider,
                    inputPayloadJson: job.inputPayloadJson as never,
                  },
                );
              },
              onProgress: async (status, progress, externalTaskId) => {
                const current = await jobRepo.findOne({
                  where: { id: job.id, workspaceId },
                  select: ['id', 'status'],
                });
                if (current?.status === 'CANCELLED') {
                  throw new Error('Cancelled by operator.');
                }
                if (externalTaskId && latestApiRequest) {
                  latestApiRequest = {
                    ...latestApiRequest,
                    externalTaskId,
                  };
                }
                await jobRepo.update(
                  { id: job.id, workspaceId },
                  {
                    status,
                    progress,
                    ...(externalTaskId ? { externalTaskId } : {}),
                  },
                );
              },
            },
            credentials,
          );

          latestApiRequest = buildSnapshot({
            provider: execResult.providerUsed,
            endpoint: execResult.endpoint,
            failoverTriggered: execResult.failoverTriggered,
            externalTaskId: execResult.externalTaskId,
            stagedImageUrls: execResult.stagedImageUrls,
            stagedVideoUrls: execResult.stagedVideoUrls,
            rawPayload: execResult.requestPayload,
          });
        }

        const preDownloadJob = await jobRepo.findOne({
          where: { id: job.id, workspaceId },
          select: ['id', 'status'],
        });
        if (preDownloadJob?.status === 'CANCELLED') {
          return;
        }

        // Download and persist every output canonically before provider TTL expires
        const expectedKind = spec.kind;
        const assetKind: StudioAssetKind =
          job.jobKind === 'CHARACTER_SHEET'
            ? 'CHARACTER_SHEET'
            : job.jobKind === 'END_SCREEN_IMAGE'
              ? 'END_SCREEN_IMAGE'
              : job.jobKind === 'END_SCREEN_VIDEO'
                ? 'END_SCREEN_VIDEO'
                : 'GENERATED_VIDEO';
        const createdAssetIds: string[] = [];
        const assetRepo = this.dataSource.getRepository(
          DeliveryStudioAssetEntity,
        );

        for (let idx = 0; idx < execResult.outputUrls.length; idx += 1) {
          const outUrl = execResult.outputUrls[idx];
          const downloaded = await this.router.downloadOutput(
            outUrl,
            expectedKind,
          );
          const assetId = v4();
          let finalBytes = downloaded.bytes;
          let finalMimeType = downloaded.mimeType;
          let ext = extensionForMime(finalMimeType);
          let thumbnailKey: string | null = null;
          let mediaMeta: DeliverableMediaMeta = {};

          const trimOutputToSec =
            typeof payload.trimOutputToSec === 'number' &&
            Number.isFinite(payload.trimOutputToSec) &&
            payload.trimOutputToSec >= 1
              ? payload.trimOutputToSec
              : null;

          if (expectedKind === 'VIDEO') {
            const tempDir = await fs.mkdtemp(
              path.join(os.tmpdir(), 'otogrow-studio-out-'),
            );
            try {
              const tempVid = path.join(tempDir, `out.${ext}`);
              const tempThumb = path.join(tempDir, 'thumb.jpg');
              await fs.writeFile(tempVid, finalBytes);
              mediaMeta = await this.probe.probeMedia(tempVid);

              let finalVidPath = tempVid;
              if (
                trimOutputToSec &&
                typeof mediaMeta.durationSec === 'number' &&
                mediaMeta.durationSec > trimOutputToSec + 0.15
              ) {
                const trimmedVid = path.join(tempDir, 'trimmed.mp4');
                try {
                  await this.probe.trimVideo(
                    tempVid,
                    trimmedVid,
                    0,
                    trimOutputToSec,
                  );
                  finalBytes = await fs.readFile(trimmedVid);
                  finalMimeType = 'video/mp4';
                  ext = 'mp4';
                  finalVidPath = trimmedVid;
                  mediaMeta = await this.probe.probeMedia(trimmedVid);
                } catch (trimErr) {
                  this.logger.warn(
                    `End screen exact-length trim skipped for job ${job.id}: ${trimErr instanceof Error ? trimErr.message : String(trimErr)}`,
                  );
                }
              }

              const okThumb = await this.probe.extractVideoThumbnail(
                finalVidPath,
                tempThumb,
                mediaMeta.durationSec,
              );
              if (okThumb) {
                thumbnailKey = `delivery-studio/${workspaceId}/outputs/${assetId}-thumb.jpg`;
                await driver.writeFileStream({
                  filePath: thumbnailKey,
                  stream: createReadStream(tempThumb),
                  mimeType: 'image/jpeg',
                });
              }
            } finally {
              await fs
                .rm(tempDir, { recursive: true, force: true })
                .catch(() => undefined);
            }
          }

          const storageKey = `delivery-studio/${workspaceId}/outputs/${assetId}.${ext}`;
          const sha256 = createHash('sha256').update(finalBytes).digest('hex');

          await driver.writeFileStream({
            filePath: storageKey,
            stream: Readable.from(finalBytes),
            mimeType: finalMimeType,
          });

          const savedAsset = await assetRepo.save(
            assetRepo.create({
              id: assetId,
              workspaceId,
              companyId: job.companyId,
              projectId: job.projectId,
              kind: assetKind,
              productKitId,
              referenceVideoId,
              characterAssetId,
              presetId:
                typeof payload.presetId === 'string' ? payload.presetId : null,
              jobId: job.id,
              title:
                execResult.outputUrls.length > 1
                  ? `${job.title} #${idx + 1}`
                  : job.title,
              promptUsed: compiledPrompt,
              modelKey: job.modelKey,
              providerUsed: execResult.providerUsed,
              storageKey,
              thumbnailKey,
              mimeType: finalMimeType,
              sizeBytes: String(finalBytes.length),
              sha256,
              mediaMeta,
              stagedUrlsJson: {},
              approved: false,
              tagsJson: [],
              metadataJson: {
                failoverTriggered: execResult.failoverTriggered,
                externalTaskId: execResult.externalTaskId,
                aspectRatio: payload.aspectRatio ?? null,
                resolution: payload.resolution ?? null,
                environmentOverride: payload.environmentOverride ?? null,
                avatarPresetId: payload.avatarPresetId ?? null,
                avatarName: payload.avatarName ?? null,
                environmentPresetId: payload.environmentPresetId ?? null,
                environmentName: payload.environmentName ?? null,
                environmentPrompt: payload.environmentPrompt ?? null,
                productName: payload.productName ?? null,
                productAssetIds: requestedAssetIds ?? null,
                apiRequest: latestApiRequest,
              },
              archived: false,
              createdById: job.createdById,
            }),
          );
          createdAssetIds.push(savedAsset.id);
        }

        const fallbackActualCost = estimateStudioJobCostUsd({
          modelKey: job.modelKey,
          resolution:
            typeof payload.resolution === 'string'
              ? payload.resolution
              : undefined,
          durationSec:
            typeof payload.durationSec === 'number'
              ? payload.durationSec
              : undefined,
          referenceVideoDurationSec:
            typeof payload.referenceVideoDurationSec === 'number'
              ? payload.referenceVideoDurationSec
              : undefined,
          provider: execResult.providerUsed,
        });

        const preCompleteJob = await jobRepo.findOne({
          where: { id: job.id, workspaceId },
          select: ['id', 'status'],
        });
        if (preCompleteJob?.status === 'CANCELLED') {
          return;
        }

        job.status = 'COMPLETED';
        job.progress = 100;
        job.providerUsed = execResult.providerUsed;
        job.failoverTriggered = execResult.failoverTriggered;
        job.externalTaskId = execResult.externalTaskId;
        job.attemptsJson = [
          ...(Array.isArray(job.attemptsJson) ? job.attemptsJson : []),
          ...(Array.isArray(execResult.attempts) ? execResult.attempts : []),
        ].slice(-20);
        job.outputAssetIdsJson = createdAssetIds;
        job.actualCostUsd = execResult.actualCostUsd ?? fallbackActualCost;
        job.inputPayloadJson = {
          ...(job.inputPayloadJson ?? {}),
          ...(latestApiRequest ? { apiRequest: latestApiRequest } : {}),
        };
        job.completedAt = new Date();
        await jobRepo.save(job);

        const billedUsd = Number(
          job.actualCostUsd || job.estimatedCostUsd || 0,
        );
        const creditActionKind =
          job.jobKind === 'CHARACTER_SHEET'
            ? 'CHARACTER_SHEET'
            : job.jobKind === 'VIDEO_GENERATION'
              ? 'VIDEO_GENERATION'
              : job.jobKind === 'END_SCREEN_IMAGE'
                ? 'END_SCREEN_IMAGE'
                : job.jobKind === 'END_SCREEN_VIDEO'
                  ? 'END_SCREEN_VIDEO'
                  : job.jobKind === 'AVATAR_PIPELINE'
                    ? 'AVATAR_PIPELINE'
                    : job.jobKind === 'ENVIRONMENT_CLEANUP'
                      ? 'ENVIRONMENT_CLEANUP'
                      : 'VIDEO_GENERATION';
        await this.credits
          ?.recordUsage({
            workspaceId,
            memberId: job.createdById,
            companyId: job.companyId,
            jobId: job.id,
            actionKind: creditActionKind,
            modelKey: job.modelKey,
            providerUsed: job.providerUsed,
            usdCost: billedUsd,
            description: `${job.title || job.jobKind} (${job.modelKey})`,
            metadata: {
              jobKind: job.jobKind,
              outputCount: createdAssetIds.length,
            },
          })
          .catch((err) => {
            this.logger.warn(
              `Failed to record studio credits for job ${job.id}: ${err instanceof Error ? err.message : String(err)}`,
            );
          });
      } catch (error) {
        const latestJob = await jobRepo.findOne({
          where: { id: job.id, workspaceId },
        });
        if (latestJob?.status === 'CANCELLED') {
          return;
        }
        const attempts =
          (
            error as StudioProviderCallError & {
              attempts?: StudioProviderAttemptRecord[];
            }
          )?.attempts ??
          job.attemptsJson ??
          [];
        const message =
          error instanceof Error
            ? error.message.slice(0, 500)
            : 'AI Studio generation failed.';
        this.logger.warn(`Studio job ${job.id} failed: ${message}`);
        job.status = 'FAILED';
        job.errorMessage = message;
        job.attemptsJson = attempts;
        job.completedAt = new Date();
        await jobRepo.save(job);
      }
    } finally {
      this.activeJobExecutions.delete(jobId);
    }
  }

  private async loadDecryptedCredentials(
    workspaceId: string,
  ): Promise<StudioProviderCredentials> {
    const row = await this.dataSource
      .getRepository(DeliveryStudioProviderConfigEntity)
      .createQueryBuilder('cfg')
      .addSelect('cfg.encryptedWavespeedKey')
      .addSelect('cfg.encryptedKieKey')
      .where('cfg."workspaceId" = :workspaceId', { workspaceId })
      .getOne();

    const wavespeedApiKey = row?.encryptedWavespeedKey
      ? this.encryption.decryptVersionedOrThrow(
          row.encryptedWavespeedKey as EncryptedString,
          { workspaceId },
        )
      : null;
    const kieApiKey = row?.encryptedKieKey
      ? this.encryption.decryptVersionedOrThrow(
          row.encryptedKieKey as EncryptedString,
          { workspaceId },
        )
      : null;

    return {
      wavespeedApiKey,
      wavespeedEnabled: row?.wavespeedEnabled ?? true,
      kieApiKey,
      kieEnabled: row?.kieEnabled ?? true,
    };
  }

  // =========================================================================
  // 8. Signed Media Stream Resolution Helper (for Files Controller)
  // =========================================================================

  async resolveMediaStreamTarget(
    workspaceId: string,
    kind:
      | 'ref-video'
      | 'ref-thumb'
      | 'product-asset'
      | 'studio-asset'
      | 'studio-thumb'
      | 'preset-thumb'
      | 'brand-logo',
    id: string,
    subId?: string,
  ): Promise<{
    storageKey: string;
    mimeType: string;
    sizeBytes: number;
  } | null> {
    if (!isUuidString(id)) return null;

    if (kind === 'brand-logo') {
      const ops = await this.dataSource
        .getRepository(DeliveryOperationsEntity)
        .findOne({ where: { workspaceId } });
      const logo = ops?.state?.clientBrandLogos?.[id];
      if (!logo?.storageKey) return null;
      return {
        storageKey: logo.storageKey,
        mimeType: logo.mimeType || 'image/png',
        sizeBytes: Number(logo.sizeBytes ?? 0),
      };
    }

    if (kind === 'preset-thumb') {
      const preset = await this.dataSource
        .getRepository(DeliveryStudioPresetEntity)
        .findOne({ where: { id, workspaceId } });
      const key = preset?.configJson?.referenceImageStorageKey;
      if (!key) return null;
      return {
        storageKey: key,
        mimeType: preset?.configJson?.referenceImageMimeType || 'image/jpeg',
        sizeBytes: 0,
      };
    }

    if (kind === 'ref-video' || kind === 'ref-thumb') {
      const row = await this.dataSource
        .getRepository(DeliveryStudioReferenceVideoEntity)
        .findOne({ where: { id, workspaceId } });
      if (!row) return null;
      if (kind === 'ref-thumb') {
        if (!row.thumbnailKey) return null;
        return {
          storageKey: row.thumbnailKey,
          mimeType: 'image/jpeg',
          sizeBytes: 0,
        };
      }
      return {
        storageKey: row.storageKey,
        mimeType: row.mimeType,
        sizeBytes: Number(row.sizeBytes ?? 0),
      };
    }

    if (kind === 'product-asset') {
      if (!subId) return null;
      const kit = await this.dataSource
        .getRepository(DeliveryStudioProductKitEntity)
        .findOne({ where: { id, workspaceId } });
      const item = kit?.assetsJson?.find((a) => a.id === subId);
      if (!item) return null;
      return {
        storageKey: item.storageKey,
        mimeType: item.mimeType,
        sizeBytes: item.sizeBytes,
      };
    }

    const asset = await this.dataSource
      .getRepository(DeliveryStudioAssetEntity)
      .findOne({ where: { id, workspaceId } });
    if (!asset) return null;
    if (kind === 'studio-thumb') {
      const key =
        asset.thumbnailKey ??
        (asset.kind === 'CHARACTER_SHEET' ? asset.storageKey : null);
      if (!key) return null;
      return {
        storageKey: key,
        mimeType: asset.thumbnailKey ? 'image/jpeg' : asset.mimeType,
        sizeBytes: 0,
      };
    }
    return {
      storageKey: asset.storageKey,
      mimeType: asset.mimeType,
      sizeBytes: Number(asset.sizeBytes ?? 0),
    };
  }

  // =========================================================================
  // 9. Agentic Capabilities Manifest (Self-Describing Tool Schema for Agents)
  // =========================================================================

  getAgentCapabilitiesManifest() {
    return {
      version: '1.0.0',
      service: 'otogrow-ai-studio',
      basePath: '/portal/delivery-studio/agent',
      models: STUDIO_MODEL_CATALOG.map((m) => ({
        key: m.key,
        label: m.label,
        vendor: m.vendor,
        kind: m.kind,
        tier: m.tier,
        capabilities: m.capabilities,
        pricing: m.pricing,
      })),
      endpoints: [
        {
          method: 'GET',
          path: '/portal/delivery-studio/agent/capabilities',
          description:
            'List all available models, pricing, and agent tool endpoints.',
        },
        {
          method: 'GET',
          path: '/portal/delivery-studio/agent/workspace',
          query: ['companyId?', 'projectId?'],
          description:
            'Inspect clients, projects, saved Master Prompt Presets, Reference Videos, Product Kits, Character Sheets, Generated Videos, and active Jobs.',
        },
        {
          method: 'POST',
          path: '/portal/delivery-studio/agent/presets',
          description:
            'Create or update a dynamic Master Prompt Preset (CHARACTER_SHEET, VIDEO_GENERATION, TEXT_HOOK, CASTING_PERSONA) including custom angle layouts and hook examples.',
        },
        {
          method: 'POST',
          path: '/portal/delivery-studio/agent/product-kits',
          description: 'Create or update a client/project Product Kit.',
        },
        {
          method: 'POST',
          path: '/portal/delivery-studio/agent/character-sheets/generate',
          description:
            'Queue Character Sheet generation with any image model, saved preset, angle layout (2-angle, 4-angle, single, custom), and WaveSpeed -> Kie.ai failover.',
        },
        {
          method: 'POST',
          path: '/portal/delivery-studio/agent/videos/generate',
          description:
            'Queue single or multi-model comparison AI video generation from a Reference Video + Character Sheet + optional environment override.',
        },
        {
          method: 'POST',
          path: '/portal/delivery-studio/agent/videos/batch',
          description:
            'Queue a batch matrix of up to 60 AI videos in one call with automatic WaveSpeed -> Kie.ai failover.',
        },
        {
          method: 'GET',
          path: '/portal/delivery-studio/agent/jobs/:jobId',
          description:
            'Poll generation job status, failover attempts, and output asset IDs.',
        },
        {
          method: 'POST',
          path: '/portal/delivery-studio/agent/videos/:assetId/hooks/suggest',
          description:
            'Assess a generated AI video with Gemini + Brand Knowledge + Hook Master Prompt + fed-in Example Hooks to generate ranked text-hook suggestions.',
        },
        {
          method: 'POST',
          path: '/portal/delivery-studio/agent/videos/:assetId/hooks/render-and-sync',
          description:
            'Render N selected text-hook variations onto the video via FFmpeg and automatically sync to Google Drive & Deliverables Hub.',
        },
      ],
    };
  }

  private decodeImageDataUrl(dataUrl: string): {
    bytes: Buffer;
    mimeType: string;
    sha256: string;
    ext: string;
  } {
    const match =
      /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
        dataUrl.trim(),
      );
    if (!match) {
      throw new BadRequestException(
        'Invalid image format. Please upload a PNG, JPG, or WebP image.',
      );
    }
    const rawMime = match[1].toLowerCase();
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const bytes = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    if (bytes.length === 0 || bytes.length > 25 * 1024 * 1024) {
      throw new BadRequestException(
        'Uploaded image must be non-empty and under 25 MB.',
      );
    }
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const ext = extensionForMime(mimeType);
    return { bytes, mimeType, sha256, ext };
  }

  // =========================================================================
  // 10. End Screens Studio (Brand Logo + Sample Style + Product -> Video)
  // =========================================================================

  async saveClientBrandLogo(
    auth: WorkspaceAuthContext,
    params: {
      companyId: string;
      tempFilePath: string;
      originalFileName: string;
      mimeType: string;
      sizeBytes: number;
    },
  ) {
    if (!isUuidString(params.companyId)) {
      throw new BadRequestException('Select a valid brand first.');
    }
    const id = this.identity(auth);
    const bytes = await fs.readFile(params.tempFilePath);
    if (bytes.length === 0) {
      throw new BadRequestException('Logo image file is empty.');
    }
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const ext = extensionForMime(params.mimeType);
    const storageKey = `delivery-studio/${id.workspaceId}/brand-logos/${params.companyId}-${v4()}.${ext}`;

    const driver = this.storage.getCurrentDriver();
    await driver.writeFileStream({
      filePath: storageKey,
      stream: Readable.from(bytes),
      mimeType: params.mimeType,
    });

    const setting: ClientBrandLogoSetting = {
      storageKey,
      mimeType: params.mimeType,
      sha256,
      fileName: params.originalFileName || `logo.${ext}`,
      sizeBytes: bytes.length,
      updatedAt: new Date().toISOString(),
    };

    let previousKey: string | null = null;
    await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const opsRepo = manager.getRepository(DeliveryOperationsEntity);
      let ops = await opsRepo.findOne({
        where: { workspaceId: id.workspaceId },
      });
      if (!ops) {
        ops = opsRepo.create({
          workspaceId: id.workspaceId,
          state: newDeliveryOperations(),
        });
      }
      previousKey =
        ops.state?.clientBrandLogos?.[params.companyId]?.storageKey ?? null;
      ops.state = {
        ...newDeliveryOperations(),
        ...(ops.state ?? {}),
        clientBrandLogos: {
          ...(ops.state?.clientBrandLogos ?? {}),
          [params.companyId]: setting,
        },
      };
      await opsRepo.save(ops);
    });

    if (previousKey && previousKey !== storageKey) {
      await this.deleteStorageKeySafely(previousKey);
    }

    return {
      companyId: params.companyId,
      fileName: setting.fileName,
      mimeType: setting.mimeType,
      sizeBytes: setting.sizeBytes,
      updatedAt: setting.updatedAt,
      logoPath: this.signedMediaPath(
        id.workspaceId,
        'brand-logo',
        params.companyId,
        undefined,
        setting.updatedAt,
      ),
    };
  }

  async removeClientBrandLogo(auth: WorkspaceAuthContext, companyId: string) {
    if (!isUuidString(companyId)) {
      throw new BadRequestException('Invalid brand id.');
    }
    const id = this.identity(auth);
    let previousKey: string | null = null;
    await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const opsRepo = manager.getRepository(DeliveryOperationsEntity);
      const ops = await opsRepo.findOne({
        where: { workspaceId: id.workspaceId },
      });
      if (!ops?.state?.clientBrandLogos?.[companyId]) return;
      previousKey = ops.state.clientBrandLogos[companyId].storageKey;
      const nextLogos = { ...(ops.state.clientBrandLogos ?? {}) };
      delete nextLogos[companyId];
      ops.state = {
        ...newDeliveryOperations(),
        ...(ops.state ?? {}),
        clientBrandLogos: nextLogos,
      };
      await opsRepo.save(ops);
    });

    if (previousKey) {
      await this.deleteStorageKeySafely(previousKey);
    }
    return { removed: true, companyId };
  }

  private async resolveEndScreenInputs(
    auth: WorkspaceAuthContext,
    input: {
      companyId: string;
      projectId?: string | null;
      useBrandLogo?: boolean;
      sampleVideoId?: string | null;
      stylePresetId?: string | null;
      productKitId?: string | null;
      productAssetIds?: string[];
      modelKey?: string;
    },
  ) {
    const id = this.identity(auth);
    const companies = await this.companies
      .listByIds(auth, [input.companyId])
      .catch(() => []);
    const brandName = companies[0]?.name?.trim() || 'the brand';

    const loaded = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const [
        ops,
        providerCfg,
        sampleVideo,
        stylePreset,
        productKit,
        brandNotes,
      ] = await Promise.all([
        manager
          .getRepository(DeliveryOperationsEntity)
          .findOne({ where: { workspaceId: id.workspaceId } }),
        manager
          .getRepository(DeliveryStudioProviderConfigEntity)
          .findOne({ where: { workspaceId: id.workspaceId } }),
        input.sampleVideoId
          ? manager.getRepository(DeliveryStudioReferenceVideoEntity).findOne({
              where: {
                id: input.sampleVideoId,
                workspaceId: id.workspaceId,
                archived: false,
              },
            })
          : Promise.resolve(null),
        input.stylePresetId
          ? manager.getRepository(DeliveryStudioPresetEntity).findOne({
              where: {
                id: input.stylePresetId,
                workspaceId: id.workspaceId,
                archived: false,
              },
            })
          : Promise.resolve(null),
        input.productKitId
          ? manager.getRepository(DeliveryStudioProductKitEntity).findOne({
              where: {
                id: input.productKitId,
                workspaceId: id.workspaceId,
                archived: false,
              },
            })
          : Promise.resolve(null),
        this.readBrandNotesSnippet(
          manager,
          id.workspaceId,
          input.projectId ?? null,
        ),
      ]);

      const geminiCfg = ops?.state?.studioGeminiConfig ?? null;
      const brandLogo =
        input.useBrandLogo === false
          ? null
          : (ops?.state?.clientBrandLogos?.[input.companyId] ?? null);

      return {
        providerCfg,
        sampleVideo,
        stylePreset,
        productKit,
        brandNotes,
        brandLogo,
        overrideGeminiApiKey: this.readDecryptedGeminiKeyFromConfig(
          id.workspaceId,
          geminiCfg,
        ),
        preferredGeminiModelId: geminiCfg?.modelId ?? null,
      };
    });

    const spec =
      getStudioModelSpec(
        input.modelKey ||
          loaded.providerCfg?.defaultVideoModel ||
          'seedance-2.5',
      ) ?? STUDIO_MODEL_CATALOG.find((m) => m.kind === 'VIDEO')!;
    const usesAtTokens = Boolean(spec.capabilities.usesAtMentionTokens);
    const imgPrefix = usesAtTokens ? '@image' : 'Image ';
    const vidPrefix = usesAtTokens ? '@video' : 'Video ';

    const maxRefImages = Math.max(1, spec.capabilities.maxReferenceImages || 8);
    const logoToken = loaded.brandLogo ? `${imgPrefix}1` : null;
    const prodStartIndex = loaded.brandLogo ? 2 : 1;

    const allKitAssets = loaded.productKit?.assetsJson ?? [];
    const requestedIds =
      input.productAssetIds && input.productAssetIds.length > 0
        ? input.productAssetIds
        : null;
    const chosenKitAssets = (
      requestedIds
        ? allKitAssets.filter((a) => requestedIds.includes(a.id))
        : allKitAssets
    ).slice(0, Math.max(0, maxRefImages - (loaded.brandLogo ? 1 : 0)));

    const productTokens = chosenKitAssets.map((item, idx) => ({
      token: `${imgPrefix}${prodStartIndex + idx}`,
      label: item.label || item.role || `Product Image ${idx + 1}`,
      item,
    }));
    const videoToken = loaded.sampleVideo ? `${vidPrefix}1` : null;

    return {
      id,
      brandName,
      spec,
      usesAtTokens,
      logoToken,
      productTokens,
      chosenKitAssets,
      videoToken,
      ...loaded,
    };
  }

  async draftEndScreenPrompt(auth: WorkspaceAuthContext, rawInput: unknown) {
    const parsed = draftEndScreenPromptSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid end screen prompt request.',
      );
    }
    const input = parsed.data;
    const resolved = await this.resolveEndScreenInputs(auth, input);
    const durationSec = Math.round((input.durationSec ?? 4) * 10) / 10;

    const driver = this.storage.getCurrentDriver();
    const images: StudioPromptImageInput[] = [];

    if (resolved.brandLogo && resolved.logoToken) {
      try {
        const bytes = await readStreamToBuffer(
          await driver.readFile({ filePath: resolved.brandLogo.storageKey }),
        );
        images.push({
          token: resolved.logoToken,
          role: 'BRAND_LOGO',
          label: `${resolved.brandName} Brand Logo`,
          mimeType: resolved.brandLogo.mimeType,
          bytes,
        });
      } catch {
        // Non-fatal
      }
    }

    for (const prod of resolved.productTokens) {
      const cached = prod.item.aiVisualAnalysis;
      if (
        cached?.description &&
        (!prod.item.sha256 || cached.sha256 === prod.item.sha256)
      ) {
        images.push({
          token: prod.token,
          role: 'PRODUCT',
          label: prod.label,
          mimeType: prod.item.mimeType,
          cachedAnalysis: cached.description,
        });
      } else {
        try {
          const bytes = await readStreamToBuffer(
            await driver.readFile({ filePath: prod.item.storageKey }),
          );
          images.push({
            token: prod.token,
            role: 'PRODUCT',
            label: prod.label,
            mimeType: prod.item.mimeType,
            bytes,
          });
        } catch {
          // Non-fatal
        }
      }
    }

    let sampleVideoAnalysisText: string | null = null;
    if (resolved.sampleVideo) {
      const existingAnalysis = resolved.sampleVideo.mediaMeta?.aiVideoAnalysis;
      if (
        existingAnalysis?.analysisText &&
        (!resolved.sampleVideo.sha256 ||
          existingAnalysis.sha256 === resolved.sampleVideo.sha256)
      ) {
        sampleVideoAnalysisText = existingAnalysis.analysisText;
      } else if (typeof this.promptAi?.analyzeReferenceVideo === 'function') {
        const workDir = await fs.mkdtemp(
          path.join(os.tmpdir(), 'otogrow-endscreen-analyze-'),
        );
        try {
          const ext = extensionForMime(resolved.sampleVideo.mimeType);
          const localPath = path.join(workDir, `sample.${ext}`);
          const stream = await driver.readFile({
            filePath: resolved.sampleVideo.storageKey,
          });
          await pipeline(stream, createWriteStream(localPath));
          const analyzed = await this.promptAi.analyzeReferenceVideo({
            label: resolved.sampleVideo.title || 'Sample End Screen Video',
            mimeType: resolved.sampleVideo.mimeType,
            durationSec: resolved.sampleVideo.mediaMeta?.durationSec ?? null,
            filePath: localPath,
            overrideApiKey: resolved.overrideGeminiApiKey,
            preferredModelId: resolved.preferredGeminiModelId,
          });
          if (analyzed) {
            sampleVideoAnalysisText = analyzed.analysisText;
            const refRepo = this.dataSource.getRepository(
              DeliveryStudioReferenceVideoEntity,
            );
            const freshRef = await refRepo.findOne({
              where: {
                id: resolved.sampleVideo.id,
                workspaceId: resolved.id.workspaceId,
              },
            });
            if (freshRef) {
              freshRef.mediaMeta = {
                ...(freshRef.mediaMeta ?? {}),
                aiVideoAnalysis: {
                  sha256: resolved.sampleVideo.sha256 ?? '',
                  analysisText: analyzed.analysisText,
                  modelId: analyzed.modelId,
                  analyzedAt: new Date().toISOString(),
                  mode: analyzed.mode,
                },
              };
              await refRepo.save(freshRef).catch(() => undefined);
            }
          }
        } catch (err) {
          this.logger.warn(
            `Sample end screen video analysis skipped: ${err instanceof Error ? err.message : String(err)}`,
          );
        } finally {
          await fs
            .rm(workDir, { recursive: true, force: true })
            .catch(() => undefined);
        }
      }
    }

    const promptInput = {
      usesAtMentionTokens: resolved.usesAtTokens,
      brandName: resolved.brandName,
      logoToken: resolved.logoToken,
      productTokens: resolved.productTokens.map((p) => ({
        token: p.token,
        label: p.label,
      })),
      productName: resolved.productKit?.name || 'the product',
      videoToken: resolved.videoToken,
      sampleVideoAnalysis: sampleVideoAnalysisText,
      styleDirection: resolved.stylePreset?.masterPrompt ?? null,
      promoPrompt: input.promoPrompt?.trim() || null,
      durationSec,
      brandNotes: resolved.brandNotes,
      images,
      overrideApiKey: resolved.overrideGeminiApiKey,
      preferredModelId: resolved.preferredGeminiModelId,
    };

    if (!this.promptAi) {
      return {
        prompt: buildStructuredFallbackEndScreenPrompt(promptInput),
        source: 'FALLBACK' as const,
        modelId: null,
        summary:
          'Drafted structured end screen prompt from your brand logo, product, sample style, and offer.',
      };
    }

    const generated =
      await this.promptAi.generateEndScreenPromptFromMedia(promptInput);

    return {
      prompt: generated.prompt,
      source: generated.source,
      modelId: generated.modelId,
      summary: generated.summary,
    };
  }

  async queueEndScreenVideoGeneration(
    auth: WorkspaceAuthContext,
    rawInput: unknown,
  ) {
    const parsed = generateEndScreenVideoSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ??
          'Invalid end screen video generation request.',
      );
    }
    const input = parsed.data;
    const resolved = await this.resolveEndScreenInputs(auth, input);

    if (!resolved.spec || resolved.spec.kind !== 'VIDEO') {
      throw new BadRequestException(
        `Model "${input.modelKey}" is not a video generation model.`,
      );
    }

    const requestedDurationSec = Math.max(
      2,
      Math.min(15, Math.round((input.durationSec ?? 4) * 10) / 10),
    );
    const minModelDur = resolved.spec.capabilities.minDurationSec ?? 4;
    const maxModelDur = resolved.spec.capabilities.maxDurationSec ?? 15;
    const providerDurationSec = Math.max(
      minModelDur,
      Math.min(maxModelDur, Math.ceil(requestedDurationSec)),
    );
    const trimOutputToSec =
      requestedDurationSec < providerDurationSec - 0.05
        ? requestedDurationSec
        : null;

    const compiledPrompt =
      input.compiledPromptOverride?.trim() ||
      buildStructuredFallbackEndScreenPrompt({
        usesAtMentionTokens: resolved.usesAtTokens,
        brandName: resolved.brandName,
        logoToken: resolved.logoToken,
        productTokens: resolved.productTokens.map((p) => ({
          token: p.token,
          label: p.label,
        })),
        productName: resolved.productKit?.name || 'the product',
        videoToken: resolved.videoToken,
        styleDirection: resolved.stylePreset?.masterPrompt ?? null,
        promoPrompt: input.promoPrompt?.trim() || null,
        durationSec: requestedDurationSec,
        brandNotes: resolved.brandNotes,
      });

    const aspectRatio = input.aspectRatio || '9:16';
    const resolution =
      input.resolution ||
      resolved.spec.capabilities.defaultResolution ||
      '720p';
    const routingMode: StudioRoutingMode =
      input.routingMode ??
      resolved.providerCfg?.defaultRoutingMode ??
      'AUTO_FAILOVER';

    const referenceVideoDurationSec =
      resolved.sampleVideo?.mediaMeta?.durationSec ?? null;
    const estimatedCost = estimateStudioJobCostUsd({
      modelKey: resolved.spec.key,
      resolution,
      durationSec: providerDurationSec,
      referenceVideoDurationSec,
    });

    const promoShort = (input.promoPrompt ?? '')
      .trim()
      .split(/[\n·•]+/)[0]
      ?.trim()
      .slice(0, 48);
    const defaultTitle = [
      'End Screen',
      resolved.productKit?.name || resolved.brandName,
      promoShort || resolved.stylePreset?.name || resolved.sampleVideo?.title,
    ]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 200);

    const job = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, resolved.id);
      const jobRepo = manager.getRepository(DeliveryStudioJobEntity);
      return jobRepo.save(
        jobRepo.create({
          workspaceId: resolved.id.workspaceId,
          batchId: v4(),
          companyId: input.companyId,
          projectId: input.projectId ?? null,
          jobKind: 'END_SCREEN_VIDEO',
          title: input.title?.trim().slice(0, 200) || defaultTitle,
          modelKey: resolved.spec.key,
          routingMode,
          status: 'QUEUED',
          progress: 0,
          estimatedCostUsd: estimatedCost,
          inputPayloadJson: {
            brandName: resolved.brandName,
            brandLogoStorageKey: resolved.brandLogo?.storageKey ?? null,
            brandLogoMimeType: resolved.brandLogo?.mimeType ?? null,
            brandLogoSha256: resolved.brandLogo?.sha256 ?? null,
            brandLogoFileName: resolved.brandLogo?.fileName ?? null,
            productKitId: resolved.productKit?.id ?? null,
            productAssetIds:
              resolved.chosenKitAssets.length > 0
                ? resolved.chosenKitAssets.map((a) => a.id)
                : null,
            productName: resolved.productKit?.name ?? null,
            referenceVideoId: resolved.sampleVideo?.id ?? null,
            referenceVideoDurationSec,
            presetId: resolved.stylePreset?.id ?? null,
            promoPrompt: input.promoPrompt?.trim() || null,
            compiledPrompt,
            durationSec: providerDurationSec,
            requestedDurationSec,
            trimOutputToSec,
            aspectRatio,
            resolution,
            generateAudio: Boolean(input.generateAudio),
          },
          attemptsJson: [],
          outputAssetIdsJson: [],
          createdById: resolved.id.memberId,
        }),
      );
    });

    await this.aiQueue.add(DELIVERY_STUDIO_JOB, {
      workspaceId: resolved.id.workspaceId,
      jobId: job.id,
    });

    return { job: this.mapJob(job) };
  }

  async queueEndScreenImageGeneration(
    auth: WorkspaceAuthContext,
    rawInput: unknown,
  ) {
    const parsed = generateEndScreenImageSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ??
          'Invalid end screen image generation request.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);
    const spec = getStudioModelSpec(input.modelKey);
    if (!spec || spec.kind !== 'IMAGE') {
      throw new BadRequestException(
        `Model "${input.modelKey}" is not an image generation model.`,
      );
    }

    let referenceImageStorageKey: string | null = null;
    let referenceImageMimeType: string | null = null;
    let referenceImageSha256: string | null = null;
    if (input.referenceImageDataUrl?.trim()) {
      const decoded = this.decodeImageDataUrl(input.referenceImageDataUrl);
      const refId = v4();
      referenceImageStorageKey = `delivery-studio/${id.workspaceId}/endscreen-refs/${refId}.${decoded.ext}`;
      referenceImageMimeType = decoded.mimeType;
      referenceImageSha256 = decoded.sha256;
      const driver = this.storage.getCurrentDriver();
      await driver.writeFileStream({
        filePath: referenceImageStorageKey,
        stream: Readable.from(decoded.bytes),
        mimeType: decoded.mimeType,
      });
    }

    const job = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const presetRepo = manager.getRepository(DeliveryStudioPresetEntity);
      let preset: DeliveryStudioPresetEntity | null = null;
      if (input.presetId) {
        preset = await presetRepo.findOne({
          where: {
            id: input.presetId,
            workspaceId: id.workspaceId,
            archived: false,
          },
        });
      }
      if (!preset) {
        // Prefer client-specific default END_SCREEN preset, then workspace default
        preset =
          (await presetRepo.findOne({
            where: {
              workspaceId: id.workspaceId,
              companyId: input.companyId,
              kind: 'END_SCREEN',
              archived: false,
            },
            order: { isDefault: 'DESC', updatedAt: 'DESC' },
          })) ??
          (await presetRepo.findOne({
            where: {
              workspaceId: id.workspaceId,
              kind: 'END_SCREEN',
              archived: false,
            },
            order: { isDefault: 'DESC', updatedAt: 'DESC' },
          }));
      }

      const providerCfg = await manager
        .getRepository(DeliveryStudioProviderConfigEntity)
        .findOne({ where: { workspaceId: id.workspaceId } });
      const routingMode: StudioRoutingMode =
        input.routingMode ?? providerCfg?.defaultRoutingMode ?? 'AUTO_FAILOVER';

      const brandNotes = await this.readBrandNotesSnippet(
        manager,
        id.workspaceId,
        input.projectId ?? null,
      );

      const template =
        input.masterPrompt?.trim() ||
        preset?.masterPrompt ||
        STARTER_STUDIO_PRESETS.find((p) => p.kind === 'END_SCREEN')
          ?.masterPrompt ||
        'Design a sleek 9:16 social ad end screen card for {{brand_name}} featuring headline "{{headline}}" and CTA "{{cta_text}}".';

      const compiledPrompt = compileStudioPromptTemplate(template, {
        brand_name: input.brandName?.trim() || 'the brand',
        headline: input.headline?.trim() || 'Shop the Collection',
        subheadline: input.subheadline?.trim() || '',
        offer_text: input.offerText?.trim() || '',
        cta_text: input.ctaText?.trim() || 'Shop Now',
        brand_notes: brandNotes,
        custom_notes: input.customNotes?.trim() || '',
      });

      const aspectRatio = input.aspectRatio || '9:16';
      const resolution = input.resolution || '2K';
      const estimatedCost = estimateStudioJobCostUsd({
        modelKey: spec.key,
        resolution,
      });

      const jobRepo = manager.getRepository(DeliveryStudioJobEntity);
      const title =
        input.title?.trim() ||
        `End Screen · ${input.headline?.trim() || input.brandName?.trim() || 'CTA Card'}`;

      return jobRepo.save(
        jobRepo.create({
          workspaceId: id.workspaceId,
          batchId: v4(),
          companyId: input.companyId,
          projectId: input.projectId ?? null,
          jobKind: 'END_SCREEN_IMAGE',
          title: title.slice(0, 200),
          modelKey: spec.key,
          routingMode,
          status: 'QUEUED',
          progress: 0,
          estimatedCostUsd: estimatedCost,
          inputPayloadJson: {
            presetId: preset?.id ?? null,
            sourceImageAssetId: input.referenceAssetId ?? null,
            referenceImageStorageKey,
            referenceImageMimeType,
            referenceImageSha256,
            brandName: input.brandName ?? null,
            headline: input.headline ?? null,
            subheadline: input.subheadline ?? null,
            offerText: input.offerText ?? null,
            ctaText: input.ctaText ?? null,
            compiledPrompt,
            aspectRatio,
            resolution,
          },
          attemptsJson: [],
          outputAssetIdsJson: [],
          createdById: id.memberId,
        }),
      );
    });

    await this.aiQueue.add(DELIVERY_STUDIO_JOB, {
      workspaceId: id.workspaceId,
      jobId: job.id,
    });

    return { job: this.mapJob(job) };
  }

  async queueEndScreenVideoAnimation(
    auth: WorkspaceAuthContext,
    rawInput: unknown,
  ) {
    const parsed = animateEndScreenSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ??
          'Invalid end screen animation request.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);
    const spec = getStudioModelSpec(input.modelKey);
    if (!spec || spec.kind !== 'VIDEO') {
      throw new BadRequestException(
        `Model "${input.modelKey}" is not a video generation model.`,
      );
    }

    const job = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      const sourceAsset = await manager
        .getRepository(DeliveryStudioAssetEntity)
        .findOne({
          where: {
            id: input.sourceImageAssetId,
            workspaceId: id.workspaceId,
            archived: false,
          },
        });
      if (!sourceAsset) {
        throw new NotFoundException('Source end screen image not found.');
      }

      const providerCfg = await manager
        .getRepository(DeliveryStudioProviderConfigEntity)
        .findOne({ where: { workspaceId: id.workspaceId } });
      const routingMode: StudioRoutingMode =
        input.routingMode ?? providerCfg?.defaultRoutingMode ?? 'AUTO_FAILOVER';

      const durationSec = input.durationSec ?? 4;
      const aspectRatio = input.aspectRatio || '9:16';
      const resolution = input.resolution || '1080p';
      const estimatedCost = estimateStudioJobCostUsd({
        modelKey: spec.key,
        resolution,
        durationSec,
      });

      const compiledPrompt =
        input.animationPrompt?.trim() ||
        'Animate this end-screen card with sleek, smooth luxury motion graphics: subtle slow zoom-in on the background, gentle shimmering light sweep across the headline and brand logo, soft pulsing highlight on the call-to-action button. Keep all text razor-sharp, completely legible, and rock-steady with zero warping or morphing.';

      const title =
        input.title?.trim() || `${sourceAsset.title} (Animated Outro)`;

      const jobRepo = manager.getRepository(DeliveryStudioJobEntity);
      return jobRepo.save(
        jobRepo.create({
          workspaceId: id.workspaceId,
          batchId: v4(),
          companyId: input.companyId,
          projectId: input.projectId ?? sourceAsset.projectId ?? null,
          jobKind: 'END_SCREEN_VIDEO',
          title: title.slice(0, 200),
          modelKey: spec.key,
          routingMode,
          status: 'QUEUED',
          progress: 0,
          estimatedCostUsd: estimatedCost,
          inputPayloadJson: {
            sourceImageAssetId: sourceAsset.id,
            compiledPrompt,
            durationSec,
            aspectRatio,
            resolution,
            generateAudio: Boolean(input.generateAudio),
          },
          attemptsJson: [],
          outputAssetIdsJson: [],
          createdById: id.memberId,
        }),
      );
    });

    await this.aiQueue.add(DELIVERY_STUDIO_JOB, {
      workspaceId: id.workspaceId,
      jobId: job.id,
    });

    return { job: this.mapJob(job) };
  }

  async appendEndScreenToVideo(auth: WorkspaceAuthContext, rawInput: unknown) {
    const parsed = appendEndScreenToVideoSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid append end screen request.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);

    const { videoAsset, endScreenAsset } = await this.dataSource.transaction(
      async (manager) => {
        await this.resolveActor(manager, id);
        const repo = manager.getRepository(DeliveryStudioAssetEntity);
        const [vid, endScr] = await Promise.all([
          repo.findOne({
            where: {
              id: input.videoAssetId,
              workspaceId: id.workspaceId,
              archived: false,
            },
          }),
          repo.findOne({
            where: {
              id: input.endScreenAssetId,
              workspaceId: id.workspaceId,
              archived: false,
            },
          }),
        ]);
        if (!vid) {
          throw new NotFoundException('Primary video asset not found.');
        }
        if (!endScr) {
          throw new NotFoundException('End screen asset not found.');
        }
        return { videoAsset: vid, endScreenAsset: endScr };
      },
    );

    const holdSec =
      typeof input.holdDurationSec === 'number' &&
      Number.isFinite(input.holdDurationSec)
        ? Math.max(0.5, Math.min(12, input.holdDurationSec))
        : 2.5;
    const isStill =
      endScreenAsset.kind === 'END_SCREEN_IMAGE' ||
      endScreenAsset.mimeType.startsWith('image/');

    const defaultTitle =
      input.title?.trim() || `${videoAsset.title} + End Screen`;

    const composed = await this.composeStudioVideoAsset(auth, {
      companyId: input.companyId,
      projectId: input.projectId ?? videoAsset.projectId ?? null,
      title: defaultTitle.slice(0, 180),
      clips: [
        { sourceType: 'ASSET', assetId: videoAsset.id },
        {
          sourceType: 'ASSET',
          assetId: endScreenAsset.id,
          ...(isStill
            ? { trimStartSec: 0, trimEndSec: holdSec, muted: true }
            : {}),
        },
      ],
      uploadedFiles: [],
    });

    return {
      asset: composed,
      endScreenAssetId: endScreenAsset.id,
      videoAssetId: videoAsset.id,
    };
  }

  // =========================================================================
  // 11. Automated Avatar Creator (N-Step Pipeline) & Environment Cleaner
  // =========================================================================

  async createAutomatedAvatar(auth: WorkspaceAuthContext, rawInput: unknown) {
    const parsed = createAutomatedAvatarSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ??
          'Invalid automated avatar creation request.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);

    const providerCfg = await this.dataSource.transaction(async (manager) => {
      await this.resolveActor(manager, id);
      return manager
        .getRepository(DeliveryStudioProviderConfigEntity)
        .findOne({ where: { workspaceId: id.workspaceId } });
    });

    const modelKey =
      input.modelKey ||
      providerCfg?.defaultImageModel ||
      STUDIO_MODEL_CATALOG.find((m) => m.kind === 'IMAGE')?.key ||
      'nano-banana-pro';
    const spec = getStudioModelSpec(modelKey);
    if (!spec || spec.kind !== 'IMAGE') {
      throw new BadRequestException(
        `Model "${modelKey}" is not an image generation model.`,
      );
    }
    const routingMode: StudioRoutingMode =
      input.routingMode ?? providerCfg?.defaultRoutingMode ?? 'AUTO_FAILOVER';

    const credentials = await this.loadDecryptedCredentials(id.workspaceId);
    const initial = this.decodeImageDataUrl(input.referenceImageDataUrl);
    let currentBytes = initial.bytes;
    let currentMime = initial.mimeType;
    let currentSha = initial.sha256;
    let totalUsd = 0;

    for (let stepIdx = 0; stepIdx < input.steps.length; stepIdx += 1) {
      const stepPrompt = input.steps[stepIdx].prompt;
      const stepResult = await this.router.execute(
        {
          modelKey: spec.key,
          prompt: stepPrompt,
          routingMode,
          aspectRatio: input.aspectRatio || '9:16',
          resolution: '2K',
          referenceImages: [
            {
              sha256: currentSha,
              fileName: `avatar-step-${stepIdx}.${extensionForMime(currentMime)}`,
              mimeType: currentMime,
              kind: 'IMAGE',
              readBytes: async () => currentBytes,
              onStagedUrl: async () => undefined,
            },
          ],
          referenceVideos: [],
        },
        credentials,
      );

      const firstUrl = stepResult.outputUrls[0];
      if (!firstUrl) {
        throw new BadRequestException(
          `Avatar step ${stepIdx + 1} did not return an image output.`,
        );
      }
      const downloaded = await this.router.downloadOutput(firstUrl, 'IMAGE');
      currentBytes = downloaded.bytes;
      currentMime = downloaded.mimeType;
      currentSha = createHash('sha256').update(currentBytes).digest('hex');

      const stepUsd = Number(
        stepResult.actualCostUsd ??
          estimateStudioJobCostUsd({
            modelKey: spec.key,
            resolution: '2K',
            provider: stepResult.providerUsed,
          }),
      );
      totalUsd += stepUsd;

      await this.credits
        ?.recordUsage({
          workspaceId: id.workspaceId,
          memberId: id.memberId,
          companyId: input.companyId ?? null,
          actionKind: 'AVATAR_PIPELINE',
          modelKey: spec.key,
          providerUsed: stepResult.providerUsed,
          usdCost: stepUsd,
          description: `Auto Avatar "${input.name}" · Step ${stepIdx + 1}/${input.steps.length}`,
          metadata: {
            stepIndex: stepIdx + 1,
            totalSteps: input.steps.length,
            avatarName: input.name,
          },
        })
        .catch(() => undefined);
    }

    const presetId = v4();
    const ext = extensionForMime(currentMime);
    const storageKey = `delivery-studio/${id.workspaceId}/presets/${presetId}-ref.${ext}`;
    const driver = this.storage.getCurrentDriver();
    await driver.writeFileStream({
      filePath: storageKey,
      stream: Readable.from(currentBytes),
      mimeType: currentMime,
    });

    const combinedMasterPrompt = input.steps
      .map((s, idx) => `Step ${idx + 1}: ${s.prompt}`)
      .join(' | ');

    const saved = await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(DeliveryStudioPresetEntity);
      return repo.save(
        repo.create({
          id: presetId,
          workspaceId: id.workspaceId,
          companyId: input.companyId ?? null,
          projectId: input.projectId ?? null,
          kind: 'CASTING_PERSONA',
          name: input.name.trim(),
          description:
            input.description?.trim() ||
            `AI-generated distinct avatar (${input.steps.length}-step pipeline).`,
          masterPrompt: combinedMasterPrompt.slice(0, 4000),
          configJson: {
            category: input.category?.trim() || 'AI Created',
            visualAccent: 'violet',
            referenceImageStorageKey: storageKey,
            referenceImageMimeType: currentMime,
            referenceImageSha256: currentSha,
            automatedPipelineSteps: input.steps.map((s) => s.prompt),
          },
          examplesJson: [],
          tagsJson: ['avatar', 'ai-pipeline'],
          isDefault: false,
          archived: false,
          createdById: id.memberId,
        }),
      );
    });

    return {
      preset: this.mapPreset(saved),
      stepsCompleted: input.steps.length,
      totalCreditsUsed: usdToStudioCredits(totalUsd),
    };
  }

  async createAutomatedEnvironment(
    auth: WorkspaceAuthContext,
    rawInput: unknown,
  ) {
    const parsed = createAutomatedEnvironmentSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ??
          'Invalid automated environment creation request.',
      );
    }
    const input = parsed.data;
    const id = this.identity(auth);

    const { providerCfg, ops } = await this.dataSource.transaction(
      async (manager) => {
        await this.resolveActor(manager, id);
        const [cfg, opsRow] = await Promise.all([
          manager
            .getRepository(DeliveryStudioProviderConfigEntity)
            .findOne({ where: { workspaceId: id.workspaceId } }),
          manager
            .getRepository(DeliveryOperationsEntity)
            .findOneBy({ workspaceId: id.workspaceId }),
        ]);
        return { providerCfg: cfg, ops: opsRow };
      },
    );

    const decoded = this.decodeImageDataUrl(input.referenceImageDataUrl);
    const decryptedGeminiKey = this.readDecryptedGeminiKeyFromConfig(
      id.workspaceId,
      ops?.state?.studioGeminiConfig,
    );

    const analysis = this.promptAi
      ? await this.promptAi.analyzeEnvironmentPhoto({
          imageBytes: decoded.bytes,
          mimeType: decoded.mimeType,
          customNotes: input.customNotes,
          overrideApiKey: decryptedGeminiKey,
          preferredModelId: ops?.state?.studioGeminiConfig?.modelId ?? null,
        })
      : {
          environmentPrompt:
            input.customNotes?.trim() ||
            'Clean architectural editorial setting with authentic natural lighting and zero people.',
          description: 'Clean reference environment.',
          hasPeople: Boolean(input.removePeople ?? true),
          peopleSummary: 'Cleanup requested',
          suggestedCategory: input.category?.trim() || 'Indoor',
          modelId: null,
          source: 'FALLBACK' as const,
        };

    let finalBytes = decoded.bytes;
    let finalMime = decoded.mimeType;
    let finalSha = decoded.sha256;
    let cleanedPeople = false;
    let creditsUsed = 0;

    const shouldCleanPeople =
      input.removePeople !== false && analysis.hasPeople;

    if (shouldCleanPeople) {
      const modelKey =
        input.modelKey ||
        providerCfg?.defaultImageModel ||
        STUDIO_MODEL_CATALOG.find((m) => m.kind === 'IMAGE')?.key ||
        'nano-banana-pro';
      const spec = getStudioModelSpec(modelKey);
      if (spec && spec.kind === 'IMAGE') {
        const routingMode: StudioRoutingMode =
          input.routingMode ??
          providerCfg?.defaultRoutingMode ??
          'AUTO_FAILOVER';
        const credentials = await this.loadDecryptedCredentials(id.workspaceId);
        const cleanupPrompt = [
          'Recreate this exact location/environment with 100% fidelity to the architecture, lighting, materials, shadows, props, and camera framing, EXCEPT completely remove every person, pedestrian, model, reflection of people, and human silhouette so the space is completely empty and spotless for a commercial shoot.',
          analysis.environmentPrompt,
          input.customNotes?.trim() || '',
        ]
          .filter(Boolean)
          .join(' ');

        const cleanupResult = await this.router.execute(
          {
            modelKey: spec.key,
            prompt: cleanupPrompt,
            routingMode,
            aspectRatio: input.aspectRatio || '9:16',
            resolution: '2K',
            referenceImages: [
              {
                sha256: decoded.sha256,
                fileName: `env-source.${decoded.ext}`,
                mimeType: decoded.mimeType,
                kind: 'IMAGE',
                readBytes: async () => decoded.bytes,
                onStagedUrl: async () => undefined,
              },
            ],
            referenceVideos: [],
          },
          credentials,
        );

        const outUrl = cleanupResult.outputUrls[0];
        if (outUrl) {
          const downloaded = await this.router.downloadOutput(outUrl, 'IMAGE');
          finalBytes = downloaded.bytes;
          finalMime = downloaded.mimeType;
          finalSha = createHash('sha256').update(finalBytes).digest('hex');
          cleanedPeople = true;

          const usdCost = Number(
            cleanupResult.actualCostUsd ??
              estimateStudioJobCostUsd({
                modelKey: spec.key,
                resolution: '2K',
                provider: cleanupResult.providerUsed,
              }),
          );
          creditsUsed = usdToStudioCredits(usdCost);

          await this.credits
            ?.recordUsage({
              workspaceId: id.workspaceId,
              memberId: id.memberId,
              companyId: input.companyId ?? null,
              actionKind: 'ENVIRONMENT_CLEANUP',
              modelKey: spec.key,
              providerUsed: cleanupResult.providerUsed,
              usdCost,
              description: `Auto Environment "${input.name}" · People Cleanup`,
              metadata: {
                environmentName: input.name,
                peopleSummary: analysis.peopleSummary,
              },
            })
            .catch(() => undefined);
        }
      }
    }

    const presetId = v4();
    const ext = extensionForMime(finalMime);
    const storageKey = `delivery-studio/${id.workspaceId}/presets/${presetId}-ref.${ext}`;
    const driver = this.storage.getCurrentDriver();
    await driver.writeFileStream({
      filePath: storageKey,
      stream: Readable.from(finalBytes),
      mimeType: finalMime,
    });

    const saved = await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(DeliveryStudioPresetEntity);
      return repo.save(
        repo.create({
          id: presetId,
          workspaceId: id.workspaceId,
          companyId: input.companyId ?? null,
          projectId: input.projectId ?? null,
          kind: 'ENVIRONMENT',
          name: input.name.trim(),
          description: analysis.description,
          masterPrompt: analysis.environmentPrompt,
          configJson: {
            category:
              input.category?.trim() || analysis.suggestedCategory || 'Indoor',
            visualAccent: 'teal',
            referenceImageStorageKey: storageKey,
            referenceImageMimeType: finalMime,
            referenceImageSha256: finalSha,
            cleanedPeople,
            peopleSummary: analysis.peopleSummary,
          },
          examplesJson: [],
          tagsJson: [
            'environment',
            'ai-analyzed',
            ...(cleanedPeople ? ['people-cleaned'] : []),
          ],
          isDefault: false,
          archived: false,
          createdById: id.memberId,
        }),
      );
    });

    return {
      preset: this.mapPreset(saved),
      analysis,
      cleanedPeople,
      creditsUsed,
    };
  }

  async getJobById(auth: WorkspaceAuthContext, jobId: string) {
    if (!isUuidString(jobId)) {
      throw new BadRequestException('Invalid job ID.');
    }
    const id = this.identity(auth);
    const { job, isAdmin } = await this.dataSource.transaction(
      async (manager) => {
        const actor = await this.resolveActor(manager, id);
        const found = await manager
          .getRepository(DeliveryStudioJobEntity)
          .findOne({
            where: { id: jobId, workspaceId: id.workspaceId },
          });
        return { job: found, isAdmin: actor.isAdmin };
      },
    );
    if (!job) throw new NotFoundException('Studio job not found.');
    return this.mapJob(job, isAdmin);
  }
}
