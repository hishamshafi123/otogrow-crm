import { buildStructuredFallbackVideoPrompt } from 'src/modules/delivery/studio/delivery-studio-prompt-ai.service';
import { planStudioVideoReferences } from 'src/modules/delivery/studio/delivery-studio.service';
import {
  convertPromptTokenStyle,
  pickKitAssetsForStaging,
  resolveCastOutfits,
  selectBalancedKitAssets,
} from 'src/modules/delivery/studio/delivery-studio-video-cast';
import { type DeliveryStudioAssetEntity } from 'src/modules/delivery/studio/entities/delivery-studio-asset.entity';
import { type DeliveryStudioPresetEntity } from 'src/modules/delivery/studio/entities/delivery-studio-preset.entity';
import { type DeliveryStudioProductKitEntity } from 'src/modules/delivery/studio/entities/delivery-studio-product-kit.entity';

const kitAsset = (id: string, role: string, label: string) => ({
  id,
  role,
  label,
  storageKey: `key-${id}`,
  originalFileName: `${id}.webp`,
  mimeType: 'image/webp',
  sizeBytes: 10,
  sha256: `sha-${id}`,
  stagedUrls: {},
  createdAt: '2026-12-08T00:00:00.000Z',
});

const kit = (
  id: string,
  name: string,
  assets: ReturnType<typeof kitAsset>[],
): DeliveryStudioProductKitEntity =>
  ({
    id,
    name,
    notes: 'https://www.example.com/products/item',
    assetsJson: assets,
  }) as unknown as DeliveryStudioProductKitEntity;

const avatar = (id: string, name: string): DeliveryStudioPresetEntity =>
  ({
    id,
    name,
    configJson: {
      referenceImageStorageKey: `avatars/${id}.png`,
      referenceImageMimeType: 'image/png',
      referenceImageSha256: `sha-${id}`,
    },
  }) as unknown as DeliveryStudioPresetEntity;

const TEN_SHADOWS = kit('kit-ten', 'TEN SHADOWS OVERSIZE TEE', [
  kitAsset('ten-1', 'FRONT', 'Image 1'),
  kitAsset('ten-2', 'BACK', 'Image 2'),
]);
const JEALOUS_FLAME = kit('kit-flame', 'JEALOUS FLAME OVERSIZE VINTAGE TEE', [
  kitAsset('flame-1', 'FRONT', 'Image 1'),
]);
const USA_BOY = avatar('avatar-usa', 'usa boy 1');
const ASIAN_MALE = avatar('avatar-asian', 'Asian male 1');

describe('multi-character, multi-product video planning', () => {
  it('pairs avatars with products in selection order and declares every image', () => {
    const plan = planStudioVideoReferences({
      imgPrefix: 'Image ',
      maxRefImages: 9,
      characterAssets: [],
      castingPresets: [USA_BOY, ASIAN_MALE],
      productKits: [TEN_SHADOWS, JEALOUS_FLAME],
      requestedAssetIds: null,
    });

    expect(plan.plannedKitAssets.map((item) => item.token)).toEqual([
      'Image 1',
      'Image 2',
      'Image 3',
    ]);
    expect(plan.avatarTokens).toEqual(['Image 4', 'Image 5']);
    expect(plan.cast.map((member) => member.wears)).toEqual([
      ['TEN SHADOWS OVERSIZE TEE'],
      ['JEALOUS FLAME OVERSIZE VINTAGE TEE'],
    ]);

    const prompt = buildStructuredFallbackVideoPrompt({
      usesAtMentionTokens: false,
      characterToken: null,
      productTokens: [],
      productGroups: plan.productGroups,
      cast: plan.cast,
      videoToken: 'Video 1',
      productName:
        'TEN SHADOWS OVERSIZE TEE + JEALOUS FLAME OVERSIZE VINTAGE TEE',
      productNotes:
        'https://www.hokuroclothing.com/products/ten-shadows-oversize-tee',
    });

    expect(prompt).toContain(
      'Image 1 and Image 2 show the TEN SHADOWS OVERSIZE TEE (Image 1 front view, Image 2 back view).',
    );
    expect(prompt).toContain('Image 4 is Person 1 (usa boy 1).');
    expect(prompt).toContain('Image 5 is Person 2 (Asian male 1).');
    expect(prompt).toContain(
      'Person 1 (usa boy 1, Image 4) wears the TEN SHADOWS OVERSIZE TEE from Image 1 and Image 2 with plain stone-grey relaxed trousers and white sneakers in every shot.',
    );
    expect(prompt).toContain(
      'Person 2 (Asian male 1, Image 5) wears the JEALOUS FLAME OVERSIZE VINTAGE TEE from Image 3 with plain black straight-leg jeans and black sneakers in every shot.',
    );
    expect(prompt).toContain('Ignore the clothes they wear in those photos');
    expect(prompt).toContain(
      'The original person from Video 1 must never appear in any frame',
    );
    expect(prompt).toContain('taking turns in order at each cut');
    expect(prompt).toContain('Do not copy any clothing, skirt, trousers');
    expect(prompt).not.toContain('side by side');
    expect(prompt).not.toContain('exactly:');
    expect(prompt).toContain('Never merge, swap, blend, or mix');
    expect(prompt).not.toContain('Keep the person');
    expect(prompt).not.toContain('No back print is shown');
    expect(prompt).not.toMatch(/https?:\/\//);
  });

  it('reserves avatar slots before product photos when the model limit is tight', () => {
    const plan = planStudioVideoReferences({
      imgPrefix: '@image',
      maxRefImages: 4,
      characterAssets: [],
      castingPresets: [USA_BOY, ASIAN_MALE],
      productKits: [TEN_SHADOWS, JEALOUS_FLAME],
      requestedAssetIds: null,
    });

    expect(plan.stagedAvatars).toHaveLength(2);
    expect(plan.productGroups.map((group) => group.images.length)).toEqual([
      1, 1,
    ]);
    expect(plan.avatarTokens).toEqual(['@image3', '@image4']);
  });

  it('honors an explicit swap of who wears what', () => {
    const outfits = resolveCastOutfits({
      castIds: ['a', 'b'],
      productKitIds: ['ten', 'flame'],
      assignments: [
        { castingPresetId: 'a', productKitIds: ['flame'] },
        { castingPresetId: 'b', productKitIds: ['ten'] },
      ],
    });

    expect(outfits.get('a')).toEqual(['flame']);
    expect(outfits.get('b')).toEqual(['ten']);
  });

  it('spreads extra products across the cast only when nothing was assigned', () => {
    expect(
      resolveCastOutfits({
        castIds: ['a'],
        productKitIds: ['ten', 'flame'],
      }).get('a'),
    ).toEqual(['ten', 'flame']);

    expect(
      resolveCastOutfits({
        castIds: ['a'],
        productKitIds: ['ten', 'flame'],
        assignments: [{ castingPresetId: 'a', productKitIds: ['ten'] }],
      }).get('a'),
    ).toEqual(['ten']);
  });

  it('balances photos across products instead of filling up on the first', () => {
    expect(
      selectBalancedKitAssets(
        [{ assets: ['a1', 'a2', 'a3'] }, { assets: ['b1'] }],
        3,
      ),
    ).toEqual([['a1', 'a2'], ['b1']]);
  });

  it('shows multiple products one at a time when there is no cast', () => {
    const plan = planStudioVideoReferences({
      imgPrefix: 'Image ',
      maxRefImages: 9,
      characterAssets: [],
      castingPresets: [],
      productKits: [TEN_SHADOWS, JEALOUS_FLAME],
      requestedAssetIds: null,
    });

    const prompt = buildStructuredFallbackVideoPrompt({
      usesAtMentionTokens: false,
      characterToken: null,
      productTokens: [],
      productGroups: plan.productGroups,
      cast: plan.cast,
      videoToken: 'Video 1',
      productName:
        'TEN SHADOWS OVERSIZE TEE + JEALOUS FLAME OVERSIZE VINTAGE TEE',
    });

    expect(plan.cast).toEqual([]);
    expect(prompt).toContain(
      'the person wears the TEN SHADOWS OVERSIZE TEE (Image 1 and Image 2), then the JEALOUS FLAME OVERSIZE VINTAGE TEE (Image 3)',
    );
    expect(prompt).toContain('These are 2 separate garments');
  });

  it('numbers images after removing duplicate photos, like job staging does', () => {
    const sharedLabelKit = kit('kit-label', 'LABEL TEE', [
      kitAsset('ten-2', 'DETAIL', 'Size chart'),
      kitAsset('label-1', 'FRONT', 'Image 1'),
    ]);
    const plan = planStudioVideoReferences({
      imgPrefix: 'Image ',
      maxRefImages: 9,
      characterAssets: [],
      castingPresets: [USA_BOY, ASIAN_MALE],
      productKits: [TEN_SHADOWS, sharedLabelKit],
      requestedAssetIds: null,
    });

    expect(plan.plannedKitAssets.map((item) => item.id)).toEqual([
      'ten-1',
      'ten-2',
      'label-1',
    ]);
    expect(plan.avatarTokens).toEqual(['Image 4', 'Image 5']);
  });

  it('counts extra reference images before products and keeps them out of the cast', () => {
    const extra = {
      id: 'extra-1',
      title: 'Mood board',
      sha256: 'sha-extra',
    } as DeliveryStudioAssetEntity;
    const plan = planStudioVideoReferences({
      imgPrefix: '@image',
      maxRefImages: 9,
      characterAssets: [],
      extraReferenceAssets: [extra],
      castingPresets: [USA_BOY, ASIAN_MALE],
      productKits: [TEN_SHADOWS, JEALOUS_FLAME],
      requestedAssetIds: null,
    });

    expect(plan.plannedKitAssets[0].token).toBe('@image2');
    expect(plan.cast.map((member) => member.token)).toEqual([
      '@image5',
      '@image6',
    ]);
  });

  it('dresses character-sheet cast members in a product too', () => {
    const sheets = [
      { id: 'sheet-a', title: 'Sheet A', sha256: 'sha-a' },
      { id: 'sheet-b', title: 'Sheet B', sha256: 'sha-b' },
    ] as DeliveryStudioAssetEntity[];
    const plan = planStudioVideoReferences({
      imgPrefix: 'Image ',
      maxRefImages: 9,
      characterAssets: sheets,
      castingPresets: [],
      productKits: [TEN_SHADOWS, JEALOUS_FLAME],
      requestedAssetIds: null,
    });

    expect(plan.castAssignmentLines[1]).toBe(
      'Person 2 (Sheet B, Image 2) wears the outfit shown in Image 2, with the JEALOUS FLAME OVERSIZE VINTAGE TEE from Image 5 as the featured garment, in every shot.',
    );
  });

  it('keeps sequential picking for jobs that are not videos', () => {
    const seen = new Set<string>();
    expect(
      pickKitAssetsForStaging({
        kitAssetLists: [[{ sha256: 'a' }, { sha256: 'b' }], [{ sha256: 'c' }]],
        budget: 2,
        seenShas: seen,
        balanced: false,
      }),
    ).toEqual([[{ sha256: 'a' }, { sha256: 'b' }], []]);
    expect(Array.from(seen)).toEqual(['a', 'b']);
  });

  it('converts token style between models in a compare batch', () => {
    expect(
      convertPromptTokenStyle(
        'Image 4 is Person 1. Video 1 is the reference video.',
        true,
      ),
    ).toBe('@image4 is Person 1. @video1 is the reference video.');
    expect(convertPromptTokenStyle('@image4 wears @image1.', false)).toBe(
      'Image 4 wears Image 1.',
    );
  });
});
