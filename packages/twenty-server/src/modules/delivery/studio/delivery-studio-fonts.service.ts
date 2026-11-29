import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { DataSource, type EntityManager } from 'typeorm';
import { v4 } from 'uuid';
import { z } from 'zod';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { FileStorageDriverFactory } from 'src/engine/core-modules/file-storage/file-storage-driver.factory';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { DeliveryService } from 'src/modules/delivery/delivery.service';
import { signStudioMediaToken } from 'src/modules/delivery/studio/delivery-studio.policy';
import {
  DeliveryStudioFontEntity,
  type StudioFontSource,
} from 'src/modules/delivery/studio/entities/delivery-studio-font.entity';

const isUuidString = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export type StudioGoogleFontCatalogEntry = {
  family: string;
  category: 'sans-serif' | 'serif' | 'display' | 'handwriting' | 'monospace';
  variants: string[];
  popularFor: string;
};

export const CURATED_GOOGLE_FONTS: readonly StudioGoogleFontCatalogEntry[] = [
  { family: 'Inter', category: 'sans-serif', variants: ['400', '600', '700', '800'], popularFor: 'Clean TikTok / UGC pill' },
  { family: 'Montserrat', category: 'sans-serif', variants: ['500', '700', '800', '900'], popularFor: 'Bold Paid Social Ads' },
  { family: 'Poppins', category: 'sans-serif', variants: ['500', '600', '700', '800'], popularFor: 'Friendly DTC & Beauty' },
  { family: 'Plus Jakarta Sans', category: 'sans-serif', variants: ['500', '600', '700', '800'], popularFor: 'Modern Luxury & SaaS' },
  { family: 'DM Sans', category: 'sans-serif', variants: ['500', '700', '800'], popularFor: 'Minimal Editorial Hooks' },
  { family: 'Outfit', category: 'sans-serif', variants: ['500', '700', '800'], popularFor: 'Crisp Consumer Brands' },
  { family: 'Space Grotesk', category: 'sans-serif', variants: ['500', '700'], popularFor: 'Tech & Streetwear' },
  { family: 'Syne', category: 'display', variants: ['600', '700', '800'], popularFor: 'High-Fashion & Gen-Z' },
  { family: 'Oswald', category: 'sans-serif', variants: ['500', '600', '700'], popularFor: 'Tall Condensed Ad Headlines' },
  { family: 'Bebas Neue', category: 'display', variants: ['400'], popularFor: 'Punchy All-Caps Hooks' },
  { family: 'Anton', category: 'display', variants: ['400'], popularFor: 'Heavy Impact Callouts' },
  { family: 'Archivo Black', category: 'display', variants: ['400'], popularFor: 'Ultra-Bold Hook Banners' },
  { family: 'Barlow Condensed', category: 'sans-serif', variants: ['600', '700', '800'], popularFor: 'Athletic & Streetwear' },
  { family: 'Manrope', category: 'sans-serif', variants: ['500', '700', '800'], popularFor: 'Clean Studio Typography' },
  { family: 'Sora', category: 'sans-serif', variants: ['600', '700', '800'], popularFor: 'Geometric Modern Ads' },
  { family: 'Urbanist', category: 'sans-serif', variants: ['500', '700', '800'], popularFor: 'Fashion & Cosmetics' },
  { family: 'Bricolage Grotesque', category: 'sans-serif', variants: ['600', '700', '800'], popularFor: 'Playful Expressive DTC' },
  { family: 'Unbounded', category: 'display', variants: ['600', '700', '800'], popularFor: 'Futuristic Statement Hooks' },
  { family: 'Figtree', category: 'sans-serif', variants: ['500', '700', '800'], popularFor: 'Native Social Caption' },
  { family: 'Lexend', category: 'sans-serif', variants: ['500', '700', '800'], popularFor: 'Ultra-Readable Mobile Hooks' },
  { family: 'Rubik', category: 'sans-serif', variants: ['500', '700', '800'], popularFor: 'Rounded Viral Reels' },
  { family: 'Nunito', category: 'sans-serif', variants: ['600', '700', '800'], popularFor: 'Soft Wellness & Kids' },
  { family: 'Work Sans', category: 'sans-serif', variants: ['500', '700', '800'], popularFor: 'Clean Utility Headlines' },
  { family: 'Raleway', category: 'sans-serif', variants: ['500', '700', '800'], popularFor: 'Chic Apparel & Jewelry' },
  { family: 'Lato', category: 'sans-serif', variants: ['400', '700', '900'], popularFor: 'Universal Brand Safe' },
  { family: 'Roboto', category: 'sans-serif', variants: ['500', '700', '900'], popularFor: 'Classic Android / YouTube' },
  { family: 'Open Sans', category: 'sans-serif', variants: ['600', '700', '800'], popularFor: 'Clear Explainer Hooks' },
  { family: 'Playfair Display', category: 'serif', variants: ['600', '700', '800'], popularFor: 'Luxury Skincare & Editorial' },
  { family: 'Instrument Serif', category: 'serif', variants: ['400'], popularFor: 'Aesthetic TikTok Serif' },
  { family: 'Cormorant Garamond', category: 'serif', variants: ['600', '700'], popularFor: 'High-End Couture & Fine Goods' },
  { family: 'Bodoni Moda', category: 'serif', variants: ['600', '700', '800'], popularFor: 'Vogue-Style Fashion Hooks' },
  { family: 'Fraunces', category: 'serif', variants: ['600', '700', '800'], popularFor: 'Warm Boutique & Food' },
  { family: 'Lora', category: 'serif', variants: ['600', '700'], popularFor: 'Storytelling & Founder POV' },
  { family: 'Merriweather', category: 'serif', variants: ['700', '900'], popularFor: 'Trust & Proof Hooks' },
  { family: 'Cinzel', category: 'serif', variants: ['600', '700', '800'], popularFor: 'Heritage & Prestige' },
  { family: 'Permanent Marker', category: 'handwriting', variants: ['400'], popularFor: 'Raw Handwritten Callouts' },
  { family: 'Bangers', category: 'display', variants: ['400'], popularFor: 'Comic / Meme Energy' },
  { family: 'Caveat', category: 'handwriting', variants: ['600', '700'], popularFor: 'Personal Diary / Notes' },
  { family: 'Pacifico', category: 'handwriting', variants: ['400'], popularFor: 'Lifestyle & Summer' },
  { family: 'JetBrains Mono', category: 'monospace', variants: ['500', '700'], popularFor: 'Data / Receipt / Lab Style' },
];

export const STUDIO_ALLOWED_FONT_EXTENSIONS = new Set([
  '.ttf',
  '.otf',
  '.woff2',
  '.woff',
]);

export const STUDIO_MAX_FONT_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MiB

const installGoogleFontSchema = z.object({
  family: z.string().trim().min(1).max(120),
  category: z.string().trim().max(40).optional(),
  setAsDefault: z.boolean().optional(),
});

const sanitizeFontFamily = (raw: string): string =>
  raw
    .replace(/["'<>\\;{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const buildGoogleFontsCssUrl = (family: string): string => {
  const encoded = encodeURIComponent(family).replace(/%20/g, '+');
  return `https://fonts.googleapis.com/css2?family=${encoded}:wght@400;600;700;800&display=swap`;
};

@Injectable()
export class DeliveryStudioFontsService {
  private readonly logger = new Logger(DeliveryStudioFontsService.name);
  private tableEnsured = false;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly delivery: DeliveryService,
    private readonly storage: FileStorageDriverFactory,
    private readonly twentyConfig: TwentyConfigService,
  ) {}

  private async ensureTable(manager: EntityManager = this.dataSource.manager) {
    if (this.tableEnsured) return;
    try {
      await manager.query(`
        CREATE TABLE IF NOT EXISTS "core"."deliveryStudioFont" (
          "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
          "workspaceId" uuid NOT NULL,
          "family" text NOT NULL,
          "displayName" text NOT NULL,
          "source" text NOT NULL DEFAULT 'GOOGLE_FONTS',
          "category" text NOT NULL DEFAULT 'sans-serif',
          "variantsJson" jsonb NOT NULL DEFAULT '["400","700"]'::jsonb,
          "storageKey" text,
          "mimeType" text,
          "sizeBytes" bigint NOT NULL DEFAULT 0,
          "googleCssUrl" text,
          "isDefault" boolean NOT NULL DEFAULT false,
          "archived" boolean NOT NULL DEFAULT false,
          "createdById" uuid,
          "createdAt" timestamptz NOT NULL DEFAULT now(),
          "updatedAt" timestamptz NOT NULL DEFAULT now(),
          CONSTRAINT "PK_deliveryStudioFont" PRIMARY KEY ("id"),
          CONSTRAINT "CHK_deliveryStudioFont_source" CHECK ("source" IN ('GOOGLE_FONTS','UPLOADED','SYSTEM')),
          CONSTRAINT "FK_deliveryStudioFont_workspace" FOREIGN KEY ("workspaceId") REFERENCES "core"."workspace"("id") ON DELETE CASCADE
        )
      `);
      this.tableEnsured = true;
    } catch (err) {
      this.logger.warn(
        `Could not auto-ensure deliveryStudioFont table: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private identity(auth: WorkspaceAuthContext) {
    if (auth.type !== 'user' || !auth.workspaceMemberId) {
      throw new ForbiddenException('Sign in to manage AI Studio fonts.');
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

  private signedFontUrl(workspaceId: string, fontId: string): string {
    const secret = this.twentyConfig.get('APP_SECRET') || '';
    const token = signStudioMediaToken(secret, {
      w: workspaceId,
      t: 'studio-font',
      id: fontId,
    });
    return `/delivery-studio/media/studio-font/${encodeURIComponent(fontId)}?token=${encodeURIComponent(token)}`;
  }

  private mapFont(row: DeliveryStudioFontEntity) {
    return {
      id: row.id,
      family: row.family,
      displayName: row.displayName,
      source: row.source,
      category: row.category,
      variants: row.variantsJson ?? ['400', '700'],
      googleCssUrl: row.googleCssUrl,
      fontFileUrl: row.storageKey
        ? this.signedFontUrl(row.workspaceId, row.id)
        : null,
      mimeType: row.mimeType,
      sizeBytes: Number(row.sizeBytes ?? 0),
      isDefault: row.isDefault,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listFonts(auth: WorkspaceAuthContext, search?: string | null) {
    const id = this.identity(auth);
    const manager = this.dataSource.manager;
    await this.resolveActor(manager, id);
    await this.ensureTable(manager);

    const installedRows = await manager
      .getRepository(DeliveryStudioFontEntity)
      .find({
        where: { workspaceId: id.workspaceId, archived: false },
        order: { isDefault: 'DESC', displayName: 'ASC' },
      });

    const q = (search ?? '').trim().toLowerCase();
    const installed = installedRows.map((row) => this.mapFont(row));
    const installedFamilies = new Set(
      installed.map((f) => f.family.toLowerCase()),
    );

    const catalog = CURATED_GOOGLE_FONTS.filter((entry) => {
      if (!q) return true;
      return (
        entry.family.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.popularFor.toLowerCase().includes(q)
      );
    }).map((entry) => ({
      ...entry,
      googleCssUrl: buildGoogleFontsCssUrl(entry.family),
      installed: installedFamilies.has(entry.family.toLowerCase()),
    }));

    return {
      installed,
      catalog,
    };
  }

  async installGoogleFont(auth: WorkspaceAuthContext, rawInput: unknown) {
    const parsed = installGoogleFontSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Enter a valid Google Font family name.',
      );
    }
    const family = sanitizeFontFamily(parsed.data.family);
    if (!family) {
      throw new BadRequestException('Invalid font family name.');
    }

    const id = this.identity(auth);
    const manager = this.dataSource.manager;
    await this.resolveActor(manager, id);
    await this.ensureTable(manager);

    const curated = CURATED_GOOGLE_FONTS.find(
      (c) => c.family.toLowerCase() === family.toLowerCase(),
    );
    const canonicalFamily = curated?.family ?? family;
    const category = parsed.data.category || curated?.category || 'sans-serif';
    const googleCssUrl = buildGoogleFontsCssUrl(canonicalFamily);

    // Attempt to fetch Google Fonts CSS (using legacy UA to obtain .ttf URLs when possible)
    let storageKey: string | null = null;
    let mimeType: string | null = null;
    let sizeBytes = 0;

    try {
      const cssRes = await fetch(googleCssUrl, {
        headers: {
          // Legacy UA encourages Google Fonts to return direct .ttf font URLs
          'User-Agent': 'Mozilla/4.0 (compatible; MSIE 8.0; Windows NT 6.1)',
        },
      });
      if (cssRes.ok) {
        const cssText = await cssRes.text();
        // Prefer 700 weight URL if available, else first font URL
        const matches = Array.from(
          cssText.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g),
        ).map((m) => m[1]);
        const fontUrl = matches[matches.length - 1] ?? matches[0];
        if (fontUrl) {
          const binRes = await fetch(fontUrl);
          if (binRes.ok) {
            const buf = Buffer.from(await binRes.arrayBuffer());
            if (buf.length > 0 && buf.length <= STUDIO_MAX_FONT_UPLOAD_BYTES) {
              const ext = fontUrl.endsWith('.woff2')
                ? '.woff2'
                : fontUrl.endsWith('.otf')
                  ? '.otf'
                  : '.ttf';
              mimeType =
                ext === '.woff2'
                  ? 'font/woff2'
                  : ext === '.otf'
                    ? 'font/otf'
                    : 'font/ttf';
              const slug = canonicalFamily
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-');
              const filename = `${slug}-${v4().slice(0, 8)}${ext}`;
              const folderPath = `${id.workspaceId}/delivery-studio/fonts`;
              const driver = this.storage.getCurrentDriver();
              await driver.writeFile({
                sourceFile: buf,
                filePath: `${folderPath}/${filename}`,
                mimeType,
              });
              storageKey = `${folderPath}/${filename}`;
              sizeBytes = buf.length;

              // Also mirror .ttf into local tmp cache for server-side fontconfig fallback
              if (ext === '.ttf' || ext === '.otf') {
                const cacheDir = path.join(os.tmpdir(), 'otogrow-studio-fonts');
                await fs.mkdir(cacheDir, { recursive: true }).catch(() => undefined);
                await fs
                  .writeFile(path.join(cacheDir, `${slug}${ext}`), buf)
                  .catch(() => undefined);
              }
            }
          }
        }
      }
    } catch (err) {
      this.logger.warn(
        `Could not download Google Font binary for "${canonicalFamily}", saving CSS link anyway: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const repo = manager.getRepository(DeliveryStudioFontEntity);
    let row = await repo.findOne({
      where: {
        workspaceId: id.workspaceId,
        family: canonicalFamily,
        archived: false,
      },
    });
    if (!row) {
      row = repo.create({
        workspaceId: id.workspaceId,
        family: canonicalFamily,
        displayName: canonicalFamily,
        source: 'GOOGLE_FONTS' as StudioFontSource,
        category,
        variantsJson: curated?.variants ?? ['400', '600', '700', '800'],
        googleCssUrl,
        storageKey,
        mimeType,
        sizeBytes: String(sizeBytes),
        isDefault: Boolean(parsed.data.setAsDefault),
        archived: false,
        createdById: id.memberId,
      });
    } else {
      row.googleCssUrl = googleCssUrl;
      if (storageKey) {
        row.storageKey = storageKey;
        row.mimeType = mimeType;
        row.sizeBytes = String(sizeBytes);
      }
      if (parsed.data.setAsDefault) {
        row.isDefault = true;
      }
    }

    if (parsed.data.setAsDefault) {
      await repo.update(
        { workspaceId: id.workspaceId, isDefault: true },
        { isDefault: false },
      );
      row.isDefault = true;
    }

    const saved = await repo.save(row);
    return this.mapFont(saved);
  }

  async uploadCustomFont(
    auth: WorkspaceAuthContext,
    params: {
      tempFilePath: string;
      originalFileName: string;
      sizeBytes: number;
      family?: string;
      category?: string;
      setAsDefault?: boolean;
    },
  ) {
    const id = this.identity(auth);
    const manager = this.dataSource.manager;
    await this.resolveActor(manager, id);
    await this.ensureTable(manager);

    const ext = path.extname(params.originalFileName || '').toLowerCase();
    if (!STUDIO_ALLOWED_FONT_EXTENSIONS.has(ext)) {
      throw new BadRequestException(
        'Upload a valid font file (.ttf, .otf, .woff2, or .woff).',
      );
    }
    if (!params.sizeBytes || params.sizeBytes > STUDIO_MAX_FONT_UPLOAD_BYTES) {
      throw new BadRequestException('Font file must be under 15 MiB.');
    }

    const baseName = path.basename(params.originalFileName, ext);
    const rawFamily =
      params.family?.trim() ||
      baseName.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    const family = sanitizeFontFamily(rawFamily);
    if (!family) {
      throw new BadRequestException('Provide a valid font name.');
    }

    const mimeType =
      ext === '.otf'
        ? 'font/otf'
        : ext === '.woff2'
          ? 'font/woff2'
          : ext === '.woff'
            ? 'font/woff'
            : 'font/ttf';

    const buf = await fs.readFile(params.tempFilePath);
    const slug = family.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const filename = `${slug}-${v4().slice(0, 8)}${ext}`;
    const folderPath = `${id.workspaceId}/delivery-studio/fonts`;
    const storageKey = `${folderPath}/${filename}`;

    const driver = this.storage.getCurrentDriver();
    await driver.writeFile({
      sourceFile: buf,
      filePath: storageKey,
      mimeType,
    });

    if (ext === '.ttf' || ext === '.otf') {
      const cacheDir = path.join(os.tmpdir(), 'otogrow-studio-fonts');
      await fs.mkdir(cacheDir, { recursive: true }).catch(() => undefined);
      await fs
        .writeFile(path.join(cacheDir, `${slug}${ext}`), buf)
        .catch(() => undefined);
    }

    const repo = manager.getRepository(DeliveryStudioFontEntity);
    if (params.setAsDefault) {
      await repo.update(
        { workspaceId: id.workspaceId, isDefault: true },
        { isDefault: false },
      );
    }

    let row = await repo.findOne({
      where: { workspaceId: id.workspaceId, family, archived: false },
    });
    if (!row) {
      row = repo.create({
        workspaceId: id.workspaceId,
        family,
        displayName: family,
        source: 'UPLOADED',
        category: params.category?.trim() || 'custom',
        variantsJson: ['400', '700'],
        storageKey,
        mimeType,
        sizeBytes: String(buf.length),
        googleCssUrl: null,
        isDefault: Boolean(params.setAsDefault),
        archived: false,
        createdById: id.memberId,
      });
    } else {
      row.storageKey = storageKey;
      row.mimeType = mimeType;
      row.sizeBytes = String(buf.length);
      row.source = 'UPLOADED';
      if (params.setAsDefault) row.isDefault = true;
    }

    const saved = await repo.save(row);
    return this.mapFont(saved);
  }

  async setDefaultFont(auth: WorkspaceAuthContext, fontId: string) {
    if (!isUuidString(fontId)) {
      throw new BadRequestException('Invalid font ID.');
    }
    const id = this.identity(auth);
    const manager = this.dataSource.manager;
    await this.resolveActor(manager, id);
    await this.ensureTable(manager);

    const repo = manager.getRepository(DeliveryStudioFontEntity);
    const row = await repo.findOne({
      where: { id: fontId, workspaceId: id.workspaceId, archived: false },
    });
    if (!row) throw new NotFoundException('Font not found.');

    await repo.update(
      { workspaceId: id.workspaceId, isDefault: true },
      { isDefault: false },
    );
    row.isDefault = true;
    const saved = await repo.save(row);
    return this.mapFont(saved);
  }

  async archiveFont(auth: WorkspaceAuthContext, fontId: string) {
    if (!isUuidString(fontId)) {
      throw new BadRequestException('Invalid font ID.');
    }
    const id = this.identity(auth);
    const manager = this.dataSource.manager;
    await this.resolveActor(manager, id);
    await this.ensureTable(manager);

    const repo = manager.getRepository(DeliveryStudioFontEntity);
    const row = await repo.findOne({
      where: { id: fontId, workspaceId: id.workspaceId, archived: false },
    });
    if (!row) throw new NotFoundException('Font not found.');
    row.archived = true;
    row.isDefault = false;
    await repo.save(row);
    return { archived: true, id: fontId };
  }

  async resolveFontMediaTarget(workspaceId: string, fontId: string) {
    if (!isUuidString(fontId)) return null;
    await this.ensureTable(this.dataSource.manager);
    const row = await this.dataSource
      .getRepository(DeliveryStudioFontEntity)
      .findOne({
        where: { id: fontId, workspaceId, archived: false },
      });
    if (!row?.storageKey) return null;
    return {
      storageKey: row.storageKey,
      mimeType: row.mimeType || 'font/ttf',
      sizeBytes: Number(row.sizeBytes ?? 0),
    };
  }
}
