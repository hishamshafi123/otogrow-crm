import {
  type StudioClientOption,
  type StudioRoutingMode,
  type StudioStageKey,
} from '@/delivery/studio/delivery-studio.types';

export type StudioBatchDraftRow = {
  id: string;
  title: string;
  referenceVideoId: string;
  characterAssetId: string;
  productKitId: string;
  environmentOverride: string;
};

export type StudioTabDraft = {
  id: string;
  companyId: string | null;
  projectId: string | null;
  label: string;
  stage: StudioStageKey;
  // Shared selections
  selectedProductKitId: string | null;
  selectedProductKitIds: string[];
  selectedProductAssetIds: string[];
  selectedAvatarPresetId: string | null;
  selectedAvatarPresetIds: string[];
  selectedEnvironmentPresetId: string | null;
  selectedEnvironmentPresetIds: string[];
  selectedReferenceVideoId: string | null;
  selectedCharacterAssetId: string | null;
  selectedCharacterAssetIds: string[];
  selectedVideoAssetId: string | null;
  multiProductMode: boolean;
  multiCharacterMode: boolean;
  multiEnvironmentMode: boolean;
  castOutfitAssignments: Record<string, string[]>;
  layoutModeOverride: 'AUTO' | 'CLOTHING' | 'GENERAL';
  // Character Sheet settings
  characterPresetId: string | null;
  characterMasterPrompt: string;
  characterAngles: string[];
  characterAngleLayout: 'GRID_SHEET' | 'SEPARATE_FRAMES' | 'SINGLE_HERO';
  characterTalent: string;
  characterEnvironment: string;
  characterCustomNotes: string;
  imageModelKey: string;
  imageResolution: string;
  imageAspectRatio: string;
  imageCandidateCount: number;
  // Video Generation settings
  useCharacterSheet: boolean;
  videoPresetId: string | null;
  videoMasterPrompt: string;
  videoEnvironmentOverride: string;
  videoCustomNotes: string;
  videoModelKey: string;
  compareMode: boolean;
  compareModelKey: string;
  videoResolution: string;
  videoAspectRatio: string;
  videoDurationSec: number;
  videoDurationAutoMatched: boolean;
  autoPromptWithGemini: boolean;
  geminiPromptMeta?: {
    source: string;
    modelId: string | null;
    summary: string;
    key: string;
    videoFromCache?: boolean;
    cachedImageCount?: number;
    newlyAnalyzedImageCount?: number;
    analyzedAt?: string;
  } | null;
  generateAudio: boolean;
  // Routing
  routingMode: StudioRoutingMode;
  // Batch Matrix rows
  batchRows: StudioBatchDraftRow[];
};

export type StudioTabsState = {
  activeTabId: string;
  tabs: StudioTabDraft[];
};

const STORAGE_KEY = 'otogrow.aiStudio.tabs.v1';
const MAX_TABS = 12;
const VALID_STAGES = new Set<StudioStageKey>([
  'CHARACTER_SHEET',
  'VIDEO_GENERATION',
  'END_SCREENS',
  'BATCH_MATRIX',
  'TEXT_HOOKS',
]);
const VALID_ROUTING_MODES = new Set<StudioRoutingMode>([
  'AUTO_FAILOVER',
  'WAVESPEED_ONLY',
  'KIE_ONLY',
]);
const VALID_LAYOUT_MODES = new Set<'AUTO' | 'CLOTHING' | 'GENERAL'>([
  'AUTO',
  'CLOTHING',
  'GENERAL',
]);
const VALID_ANGLE_LAYOUTS = new Set<
  'GRID_SHEET' | 'SEPARATE_FRAMES' | 'SINGLE_HERO'
>(['GRID_SHEET', 'SEPARATE_FRAMES', 'SINGLE_HERO']);

const toStringOr = (value: unknown, fallback: string): string =>
  typeof value === 'string' ? value : fallback;

const toNonEmptyStringOr = (value: unknown, fallback: string): string =>
  typeof value === 'string' && value.trim().length > 0 ? value : fallback;

const toNullableString = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;

const toStringArrayOr = (value: unknown, fallback: string[]): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : fallback;

const toBooleanOr = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

const toPositiveNumberOr = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : fallback;

const sanitizeCastOutfits = (value: unknown): Record<string, string[]> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: Record<string, string[]> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (Array.isArray(item)) {
      result[key] = item.filter(
        (entry): entry is string => typeof entry === 'string',
      );
    }
  }
  return result;
};

const sanitizeBatchRows = (value: unknown): StudioBatchDraftRow[] => {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (row): row is Record<string, unknown> =>
        Boolean(row) && typeof row === 'object' && !Array.isArray(row),
    )
    .map((row, index) => ({
      id: toNonEmptyStringOr(row.id, `batch-row-${index + 1}`),
      title: toStringOr(row.title, ''),
      referenceVideoId: toStringOr(row.referenceVideoId, ''),
      characterAssetId: toStringOr(row.characterAssetId, ''),
      productKitId: toStringOr(row.productKitId, ''),
      environmentOverride: toStringOr(row.environmentOverride, ''),
    }));
};

const hydrateStoredStudioTab = (raw: unknown): StudioTabDraft => {
  const defaults = createEmptyStudioTab();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const tab = raw as Record<string, unknown>;
  const stage =
    typeof tab.stage === 'string' &&
    VALID_STAGES.has(tab.stage as StudioStageKey)
      ? (tab.stage as StudioStageKey)
      : defaults.stage;
  const routingMode =
    typeof tab.routingMode === 'string' &&
    VALID_ROUTING_MODES.has(tab.routingMode as StudioRoutingMode)
      ? (tab.routingMode as StudioRoutingMode)
      : defaults.routingMode;
  const layoutModeOverride =
    typeof tab.layoutModeOverride === 'string' &&
    VALID_LAYOUT_MODES.has(
      tab.layoutModeOverride as 'AUTO' | 'CLOTHING' | 'GENERAL',
    )
      ? (tab.layoutModeOverride as 'AUTO' | 'CLOTHING' | 'GENERAL')
      : defaults.layoutModeOverride;
  const characterAngleLayout =
    typeof tab.characterAngleLayout === 'string' &&
    VALID_ANGLE_LAYOUTS.has(
      tab.characterAngleLayout as
        | 'GRID_SHEET'
        | 'SEPARATE_FRAMES'
        | 'SINGLE_HERO',
    )
      ? (tab.characterAngleLayout as
          | 'GRID_SHEET'
          | 'SEPARATE_FRAMES'
          | 'SINGLE_HERO')
      : defaults.characterAngleLayout;

  return {
    ...defaults,
    id: toNonEmptyStringOr(tab.id, defaults.id),
    companyId: toNullableString(tab.companyId),
    projectId: toNullableString(tab.projectId),
    label: toNonEmptyStringOr(tab.label, defaults.label),
    stage,
    selectedProductKitId: toNullableString(tab.selectedProductKitId),
    selectedProductKitIds: toStringArrayOr(
      tab.selectedProductKitIds,
      defaults.selectedProductKitIds,
    ),
    selectedProductAssetIds: toStringArrayOr(
      tab.selectedProductAssetIds,
      defaults.selectedProductAssetIds,
    ),
    selectedAvatarPresetId: toNullableString(tab.selectedAvatarPresetId),
    selectedAvatarPresetIds: toStringArrayOr(
      tab.selectedAvatarPresetIds,
      defaults.selectedAvatarPresetIds,
    ),
    selectedEnvironmentPresetId: toNullableString(
      tab.selectedEnvironmentPresetId,
    ),
    selectedEnvironmentPresetIds: toStringArrayOr(
      tab.selectedEnvironmentPresetIds,
      defaults.selectedEnvironmentPresetIds,
    ),
    selectedReferenceVideoId: toNullableString(tab.selectedReferenceVideoId),
    selectedCharacterAssetId: toNullableString(tab.selectedCharacterAssetId),
    selectedCharacterAssetIds: toStringArrayOr(
      tab.selectedCharacterAssetIds,
      defaults.selectedCharacterAssetIds,
    ),
    selectedVideoAssetId: toNullableString(tab.selectedVideoAssetId),
    multiProductMode: toBooleanOr(
      tab.multiProductMode,
      defaults.multiProductMode,
    ),
    multiCharacterMode: toBooleanOr(
      tab.multiCharacterMode,
      defaults.multiCharacterMode,
    ),
    multiEnvironmentMode: toBooleanOr(
      tab.multiEnvironmentMode,
      defaults.multiEnvironmentMode,
    ),
    castOutfitAssignments: sanitizeCastOutfits(tab.castOutfitAssignments),
    layoutModeOverride,
    characterPresetId: toNullableString(tab.characterPresetId),
    characterMasterPrompt: toStringOr(
      tab.characterMasterPrompt,
      defaults.characterMasterPrompt,
    ),
    characterAngles: toStringArrayOr(
      tab.characterAngles,
      defaults.characterAngles,
    ),
    characterAngleLayout,
    characterTalent: toStringOr(tab.characterTalent, defaults.characterTalent),
    characterEnvironment: toStringOr(
      tab.characterEnvironment,
      defaults.characterEnvironment,
    ),
    characterCustomNotes: toStringOr(
      tab.characterCustomNotes,
      defaults.characterCustomNotes,
    ),
    imageModelKey: toNonEmptyStringOr(
      tab.imageModelKey,
      defaults.imageModelKey,
    ),
    imageResolution: toNonEmptyStringOr(
      tab.imageResolution,
      defaults.imageResolution,
    ),
    imageAspectRatio: toNonEmptyStringOr(
      tab.imageAspectRatio,
      defaults.imageAspectRatio,
    ),
    imageCandidateCount: toPositiveNumberOr(
      tab.imageCandidateCount,
      defaults.imageCandidateCount,
    ),
    useCharacterSheet: toBooleanOr(
      tab.useCharacterSheet,
      defaults.useCharacterSheet,
    ),
    videoPresetId: toNullableString(tab.videoPresetId),
    videoMasterPrompt: toStringOr(
      tab.videoMasterPrompt,
      defaults.videoMasterPrompt,
    ),
    videoEnvironmentOverride: toStringOr(
      tab.videoEnvironmentOverride,
      defaults.videoEnvironmentOverride,
    ),
    videoCustomNotes: toStringOr(
      tab.videoCustomNotes,
      defaults.videoCustomNotes,
    ),
    videoModelKey: toNonEmptyStringOr(
      tab.videoModelKey,
      defaults.videoModelKey,
    ),
    compareMode: toBooleanOr(tab.compareMode, defaults.compareMode),
    compareModelKey: toNonEmptyStringOr(
      tab.compareModelKey,
      defaults.compareModelKey,
    ),
    videoResolution: toNonEmptyStringOr(
      tab.videoResolution,
      defaults.videoResolution,
    ),
    videoAspectRatio: toNonEmptyStringOr(
      tab.videoAspectRatio,
      defaults.videoAspectRatio,
    ),
    videoDurationSec: toPositiveNumberOr(
      tab.videoDurationSec,
      defaults.videoDurationSec,
    ),
    videoDurationAutoMatched: toBooleanOr(
      tab.videoDurationAutoMatched,
      defaults.videoDurationAutoMatched,
    ),
    autoPromptWithGemini: toBooleanOr(
      tab.autoPromptWithGemini,
      defaults.autoPromptWithGemini,
    ),
    geminiPromptMeta:
      tab.geminiPromptMeta &&
      typeof tab.geminiPromptMeta === 'object' &&
      !Array.isArray(tab.geminiPromptMeta)
        ? (tab.geminiPromptMeta as StudioTabDraft['geminiPromptMeta'])
        : null,
    generateAudio: toBooleanOr(tab.generateAudio, defaults.generateAudio),
    routingMode,
    batchRows: sanitizeBatchRows(tab.batchRows),
  };
};

export const createEmptyStudioTab = (
  overrides?: Partial<StudioTabDraft>,
): StudioTabDraft => ({
  id: `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
  companyId: null,
  projectId: null,
  label: 'New Studio Tab',
  stage: 'CHARACTER_SHEET',
  selectedProductKitId: null,
  selectedProductKitIds: [],
  selectedProductAssetIds: [],
  selectedAvatarPresetId: null,
  selectedAvatarPresetIds: [],
  selectedEnvironmentPresetId: null,
  selectedEnvironmentPresetIds: [],
  selectedReferenceVideoId: null,
  selectedCharacterAssetId: null,
  selectedCharacterAssetIds: [],
  selectedVideoAssetId: null,
  multiProductMode: false,
  multiCharacterMode: false,
  multiEnvironmentMode: false,
  castOutfitAssignments: {},
  layoutModeOverride: 'AUTO',
  characterPresetId: null,
  characterMasterPrompt: '',
  characterAngles: [
    'Full-body Front View',
    'Full-body Back View showing back print',
    '3/4 Side Profile',
    'Upper Torso Close-up showing fabric & print detail',
  ],
  characterAngleLayout: 'GRID_SHEET',
  characterTalent: '',
  characterEnvironment: '',
  characterCustomNotes: '',
  imageModelKey: 'nano-banana-2.1',
  imageResolution: '2K',
  imageAspectRatio: '3:4',
  imageCandidateCount: 1,
  useCharacterSheet: true,
  videoPresetId: null,
  videoMasterPrompt: '',
  videoEnvironmentOverride: '',
  videoCustomNotes: '',
  videoModelKey: 'seedance-2.5',
  compareMode: false,
  compareModelKey: 'wan-3.0-prime',
  videoResolution: '1080p',
  videoAspectRatio: '9:16',
  videoDurationSec: 8,
  videoDurationAutoMatched: true,
  autoPromptWithGemini: true,
  geminiPromptMeta: null,
  generateAudio: true,
  routingMode: 'AUTO_FAILOVER',
  batchRows: [],
  ...overrides,
});

export const formatStudioTabLabel = (
  clients: StudioClientOption[],
  companyId: string | null,
  projectId: string | null,
): string => {
  if (!companyId) return 'New Studio Tab';
  const client = clients.find((c) => c.id === companyId);
  if (!client) return 'Client Studio';
  if (projectId) {
    const project = client.projects.find((p) => p.id === projectId);
    if (project) return `${client.name} · ${project.name}`;
  }
  return client.name;
};

export const loadStudioTabsState = (
  storage?: Pick<Storage, 'getItem'>,
): StudioTabsState => {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (target) {
    try {
      const raw = target.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StudioTabsState> | null;
        if (parsed && Array.isArray(parsed.tabs) && parsed.tabs.length > 0) {
          const hydrated = parsed.tabs
            .slice(0, MAX_TABS)
            .map((tab) => hydrateStoredStudioTab(tab));
          const activeTabId = hydrated.some((t) => t.id === parsed.activeTabId)
            ? (parsed.activeTabId as string)
            : hydrated[0].id;
          return { activeTabId, tabs: hydrated };
        }
      }
    } catch {
      // Ignore malformed storage and start clean
    }
  }
  const initial = createEmptyStudioTab();
  return { activeTabId: initial.id, tabs: [initial] };
};

export const saveStudioTabsState = (
  state: StudioTabsState,
  storage?: Pick<Storage, 'setItem'>,
): void => {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return;
  try {
    target.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
};

/**
 * Focus an existing tab matching (companyId, projectId), or open a new tab if not open yet.
 * Used for deep links ("Open in AI Studio" from Client Workspace or Deliverables).
 */
export const focusOrCreateClientTab = (
  state: StudioTabsState,
  target: {
    companyId: string;
    projectId?: string | null;
    stage?: StudioStageKey;
    label?: string;
  },
): StudioTabsState => {
  const normalizedProjectId = target.projectId ?? null;
  const existing = state.tabs.find(
    (tab) =>
      tab.companyId === target.companyId &&
      (tab.projectId ?? null) === normalizedProjectId,
  );
  if (existing) {
    return {
      activeTabId: existing.id,
      tabs: state.tabs.map((tab) =>
        tab.id === existing.id
          ? {
              ...tab,
              ...(target.stage ? { stage: target.stage } : {}),
              ...(target.label ? { label: target.label } : {}),
            }
          : tab,
      ),
    };
  }

  // If the only open tab is blank, reuse it instead of cluttering the tab strip
  if (state.tabs.length === 1 && !state.tabs[0].companyId) {
    const reused: StudioTabDraft = {
      ...state.tabs[0],
      companyId: target.companyId,
      projectId: normalizedProjectId,
      label: target.label ?? state.tabs[0].label,
      ...(target.stage ? { stage: target.stage } : {}),
    };
    return { activeTabId: reused.id, tabs: [reused] };
  }

  const created = createEmptyStudioTab({
    companyId: target.companyId,
    projectId: normalizedProjectId,
    label: target.label ?? 'Client Studio',
    ...(target.stage ? { stage: target.stage } : {}),
  });
  const nextTabs = [...state.tabs, created].slice(-MAX_TABS);
  return { activeTabId: created.id, tabs: nextTabs };
};

export const closeStudioTab = (
  state: StudioTabsState,
  tabId: string,
): StudioTabsState => {
  const remaining = state.tabs.filter((t) => t.id !== tabId);
  if (remaining.length === 0) {
    const fresh = createEmptyStudioTab();
    return { activeTabId: fresh.id, tabs: [fresh] };
  }
  const activeTabId =
    state.activeTabId === tabId
      ? remaining[Math.max(0, remaining.length - 1)].id
      : state.activeTabId;
  return { activeTabId, tabs: remaining };
};
