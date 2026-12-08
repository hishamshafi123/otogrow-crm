import {
  findUnwornProductKitIds,
  resolveStudioCastOutfits,
  toggleStudioCastOutfit,
} from '@/delivery/studio/studio-cast-outfits';

describe('studio cast outfits', () => {
  it('pairs each avatar with a product in selection order by default', () => {
    expect(
      resolveStudioCastOutfits({
        castIds: ['usa-boy', 'asian-male'],
        productKitIds: ['ten-shadows', 'jealous-flame'],
        savedAssignments: {},
      }),
    ).toEqual({
      'usa-boy': ['ten-shadows'],
      'asian-male': ['jealous-flame'],
    });
  });

  it('keeps a saved swap and drops products that are no longer selected', () => {
    expect(
      resolveStudioCastOutfits({
        castIds: ['usa-boy', 'asian-male'],
        productKitIds: ['ten-shadows', 'jealous-flame'],
        savedAssignments: {
          'usa-boy': ['jealous-flame', 'removed-kit'],
          'asian-male': ['ten-shadows'],
        },
      }),
    ).toEqual({
      'usa-boy': ['jealous-flame'],
      'asian-male': ['ten-shadows'],
    });
  });

  it('never leaves a cast member without a garment when toggling', () => {
    const outfits = { 'usa-boy': ['ten-shadows'] };
    expect(
      toggleStudioCastOutfit({
        outfits,
        castId: 'usa-boy',
        kitId: 'ten-shadows',
      }),
    ).toBe(outfits);
  });

  it('reports products nobody is wearing', () => {
    expect(
      findUnwornProductKitIds({
        outfits: { 'usa-boy': ['ten-shadows'], 'asian-male': ['ten-shadows'] },
        productKitIds: ['ten-shadows', 'jealous-flame'],
      }),
    ).toEqual(['jealous-flame']);
  });
});
