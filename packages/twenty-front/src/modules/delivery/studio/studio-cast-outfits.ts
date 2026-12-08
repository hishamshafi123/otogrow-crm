export type StudioCastOutfitAssignmentInput = {
  castingPresetId: string;
  productKitIds: string[];
};

// Mirrors resolveCastOutfits on the server so the "who wears what" rows show
// exactly what the job will send.
export const resolveStudioCastOutfits = ({
  castIds,
  productKitIds,
  savedAssignments,
}: {
  castIds: string[];
  productKitIds: string[];
  savedAssignments: Record<string, string[]>;
}): Record<string, string[]> => {
  const validKitIds = new Set(productKitIds);
  const explicitEntries = castIds
    .map(
      (castId) =>
        [
          castId,
          (savedAssignments[castId] ?? []).filter((kitId) =>
            validKitIds.has(kitId),
          ),
        ] as const,
    )
    .filter(([, kitIds]) => kitIds.length > 0);
  const explicitByCast = new Map(explicitEntries);

  const outfits: Record<string, string[]> = {};
  castIds.forEach((castId, index) => {
    const explicit = explicitByCast.get(castId);
    outfits[castId] = explicit
      ? [...explicit]
      : productKitIds.length > 0
        ? [productKitIds[index % productKitIds.length]]
        : [];
  });

  if (explicitByCast.size === 0 && castIds.length > 0) {
    productKitIds.slice(castIds.length).forEach((kitId, offset) => {
      outfits[castIds[offset % castIds.length]].push(kitId);
    });
  }

  return outfits;
};

export const toggleStudioCastOutfit = ({
  outfits,
  castId,
  kitId,
}: {
  outfits: Record<string, string[]>;
  castId: string;
  kitId: string;
}): Record<string, string[]> => {
  const current = outfits[castId] ?? [];
  const next = current.includes(kitId)
    ? current.filter((id) => id !== kitId)
    : [...current, kitId];
  // Keep at least one garment so a cast member is never left without an outfit
  if (next.length === 0) return outfits;
  return { ...outfits, [castId]: next };
};

export const findUnwornProductKitIds = ({
  outfits,
  productKitIds,
}: {
  outfits: Record<string, string[]>;
  productKitIds: string[];
}): string[] => {
  const worn = new Set(Object.values(outfits).flat());
  return productKitIds.filter((kitId) => !worn.has(kitId));
};

export const toStudioCastOutfitAssignments = (
  outfits: Record<string, string[]>,
  castIds: string[],
): StudioCastOutfitAssignmentInput[] =>
  castIds.map((castingPresetId) => ({
    castingPresetId,
    productKitIds: outfits[castingPresetId] ?? [],
  }));

export const buildStudioCastOutfitKey = (
  castIds: string[],
  outfits: Record<string, string[]>,
): string =>
  castIds
    .map((castId) => `${castId}:${(outfits[castId] ?? []).join('+')}`)
    .join(',');
