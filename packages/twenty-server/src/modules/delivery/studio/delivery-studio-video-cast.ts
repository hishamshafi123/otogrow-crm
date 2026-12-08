export type StudioCastOutfitAssignment = {
  castingPresetId: string;
  productKitIds: string[];
};

export type StudioVideoProductGroup = {
  name: string;
  images: Array<{ token: string; view: string | null }>;
};

export type StudioVideoCastMember = {
  token: string;
  name: string;
  source: 'AVATAR' | 'CHARACTER_SHEET';
  wears: string[];
};

const KNOWN_VIEWS: Record<string, string> = {
  FRONT: 'front view',
  BACK: 'back view',
  SIDE: 'side view',
  DETAIL: 'detail close-up',
};

export const describeProductImageView = (
  role: string | null | undefined,
): string | null => KNOWN_VIEWS[(role ?? '').trim().toUpperCase()] ?? null;

// Explicit assignments win; anyone left unassigned is paired by selection
// order. Leftover products are only spread across the cast when the caller
// gave no explicit assignments, so a deliberate choice is never overridden.
export const resolveCastOutfits = (params: {
  castIds: string[];
  productKitIds: string[];
  assignments?: StudioCastOutfitAssignment[] | null;
}): Map<string, string[]> => {
  const { castIds, productKitIds } = params;
  const validKitIds = new Set(productKitIds);
  const outfits = new Map<string, string[]>();
  if (castIds.length === 0) return outfits;

  const explicitByCast = new Map<string, string[]>();
  for (const assignment of params.assignments ?? []) {
    const kits = Array.from(
      new Set(assignment.productKitIds.filter((kid) => validKitIds.has(kid))),
    );
    if (kits.length > 0) explicitByCast.set(assignment.castingPresetId, kits);
  }

  castIds.forEach((castId, index) => {
    const explicit = explicitByCast.get(castId);
    if (explicit) {
      outfits.set(castId, explicit);
    } else if (productKitIds.length > 0) {
      outfits.set(castId, [productKitIds[index % productKitIds.length]]);
    } else {
      outfits.set(castId, []);
    }
  });

  if (explicitByCast.size === 0) {
    productKitIds.slice(castIds.length).forEach((kitId, offset) => {
      const castId = castIds[offset % castIds.length];
      outfits.get(castId)?.push(kitId);
    });
  }

  return outfits;
};

// Balanced pick so a second product never loses all its photos to the first
// product's extra angles when the model's reference-image limit is tight.
export const selectBalancedKitAssets = <TAsset>(
  kits: Array<{ assets: TAsset[] }>,
  budget: number,
): TAsset[][] => {
  const picked: TAsset[][] = kits.map(() => []);
  let remaining = Math.max(0, budget);
  let round = 0;
  while (remaining > 0) {
    let added = false;
    for (
      let kitIndex = 0;
      kitIndex < kits.length && remaining > 0;
      kitIndex++
    ) {
      const asset = kits[kitIndex].assets[round];
      if (asset === undefined) continue;
      picked[kitIndex].push(asset);
      remaining -= 1;
      added = true;
    }
    if (!added) break;
    round += 1;
  }
  return picked;
};

export const shouldStageAvatarReferences = (params: {
  characterSheetCount: number;
  avatarCount: number;
}): boolean =>
  params.avatarCount > 0 &&
  (params.characterSheetCount === 0 || params.avatarCount > 1);

export const joinWithAnd = (tokens: string[]): string =>
  tokens.length <= 1
    ? (tokens[0] ?? '')
    : `${tokens.slice(0, -1).join(', ')} and ${tokens[tokens.length - 1]}`;

export const describeProductGroup = (
  group: StudioVideoProductGroup,
): string => {
  const tokens = group.images.map((image) => image.token);
  const views =
    group.images.length === 1
      ? [group.images[0].view].filter((value): value is string =>
          Boolean(value),
        )
      : group.images
          .map((image) => (image.view ? `${image.token} ${image.view}` : null))
          .filter((value): value is string => Boolean(value));
  const verb = tokens.length === 1 ? 'shows' : 'show';
  return `${joinWithAnd(tokens)} ${verb} the ${group.name}${views.length > 0 ? ` (${views.join(', ')})` : ''}.`;
};

export const productGroupTokens = (group: StudioVideoProductGroup): string =>
  joinWithAnd(group.images.map((image) => image.token));

// Spelling out bottoms and shoes stops the model from borrowing the original
// person's skirt, bag or boots from the reference video. Each person gets a
// different base so the cast is easy to tell apart.
const CAST_BASE_OUTFITS = [
  'plain stone-grey relaxed trousers and white sneakers',
  'plain black straight-leg jeans and black sneakers',
  'plain light-blue jeans and white sneakers',
  'plain olive cargo trousers and black boots',
  'plain beige chinos and brown loafers',
  'plain charcoal joggers and grey sneakers',
];

const TOP_GARMENT_PATTERN =
  /\b(tee|t-shirt|tshirt|shirt|hoodie|sweatshirt|sweater|crewneck|jacket|polo|tank|top|jersey|vest|cardigan)\b/i;

export const describeCastBaseOutfit = (index: number): string =>
  CAST_BASE_OUTFITS[index % CAST_BASE_OUTFITS.length];

const isTopGarment = (name: string): boolean => TOP_GARMENT_PATTERN.test(name);

export const buildCastAssignmentLines = (params: {
  cast: StudioVideoCastMember[];
  products: StudioVideoProductGroup[];
}): string[] => {
  const productByName = new Map(params.products.map((p) => [p.name, p]));
  return params.cast.map((member, index) => {
    const label = `Person ${index + 1} (${member.name}, ${member.token})`;
    if (member.source === 'CHARACTER_SHEET' && member.wears.length === 0) {
      return `${label} wears the exact outfit shown in ${member.token} in every shot.`;
    }
    const base = describeCastBaseOutfit(index);
    if (member.wears.length === 0) {
      return `${label} wears a plain white tee with ${base} in every shot.`;
    }
    const garments = member.wears.map((name) => {
      const group = productByName.get(name);
      return group
        ? `the ${name} from ${productGroupTokens(group)}`
        : `the ${name}`;
    });
    if (member.source === 'CHARACTER_SHEET') {
      return `${label} wears the outfit shown in ${member.token}, with ${joinWithAnd(garments)} as the featured ${garments.length === 1 ? 'garment' : 'garments'}, in every shot.`;
    }
    const rest = member.wears.every(isTopGarment)
      ? ` with ${base}`
      : ' with plain, neutral basics';
    if (garments.length === 1) {
      return `${label} wears ${garments[0]}${rest} in every shot.`;
    }
    return `${label} wears ${garments[0]}${rest} first, then switches to ${garments.slice(1).join(', then ')} at a cut later in the video.`;
  });
};

export const stripUrls = (text: string): string =>
  text
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

// Shared by the queue-time plan and job processing so both number images
// identically: duplicates (same sha256) are dropped before slots are handed
// out, and only images that are actually staged block later duplicates.
export const pickKitAssetsForStaging = <
  TAsset extends { sha256?: string | null },
>(params: {
  kitAssetLists: TAsset[][];
  budget: number;
  seenShas: Set<string>;
  balanced: boolean;
}): TAsset[][] => {
  const candidateShas = new Set(params.seenShas);
  const candidates = params.kitAssetLists.map((assets) =>
    assets.filter((asset) => {
      if (!asset.sha256) return true;
      if (candidateShas.has(asset.sha256)) return false;
      candidateShas.add(asset.sha256);
      return true;
    }),
  );

  let picked: TAsset[][];
  if (params.balanced) {
    picked = selectBalancedKitAssets(
      candidates.map((assets) => ({ assets })),
      params.budget,
    );
  } else {
    let remaining = Math.max(0, params.budget);
    picked = candidates.map((assets) => {
      const taken = assets.slice(0, remaining);
      remaining -= taken.length;
      return taken;
    });
  }

  for (const asset of picked.flat()) {
    if (asset.sha256) params.seenShas.add(asset.sha256);
  }
  return picked;
};

const AT_IMAGE_TOKEN = /@image(\d+)/g;
const PLAIN_IMAGE_TOKEN = /\bImage (\d+)\b/g;

// Compare mode reuses one analyzed prompt across models that name inputs
// differently (@image1 vs Image 1).
export const convertPromptTokenStyle = (
  prompt: string,
  usesAtMentionTokens: boolean,
): string =>
  usesAtMentionTokens
    ? prompt
        .replace(PLAIN_IMAGE_TOKEN, '@image$1')
        .replace(/\bVideo 1\b/g, '@video1')
    : prompt
        .replace(AT_IMAGE_TOKEN, 'Image $1')
        .replace(/@video1\b/g, 'Video 1');
