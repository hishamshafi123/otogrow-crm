import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { WorkspaceRelatedEntity } from 'src/engine/workspace-manager/types/workspace-related-entity';

export type StudioFontSource = 'GOOGLE_FONTS' | 'UPLOADED' | 'SYSTEM';

@Entity({ name: 'deliveryStudioFont', schema: 'core' })
@Index(['workspaceId', 'family'])
export class DeliveryStudioFontEntity extends WorkspaceRelatedEntity {
  @PrimaryGeneratedColumn('uuid') id: string;

  @Column({ type: 'text' })
  family: string;

  @Column({ type: 'text' })
  displayName: string;

  @Column({ type: 'text', default: 'GOOGLE_FONTS' })
  source: StudioFontSource;

  @Column({ type: 'text', default: 'sans-serif' })
  category: string;

  @Column({ type: 'jsonb', default: () => `'["400","700"]'::jsonb` })
  variantsJson: string[];

  @Column({ type: 'text', nullable: true })
  storageKey: string | null;

  @Column({ type: 'text', nullable: true })
  mimeType: string | null;

  @Column({ type: 'bigint', default: 0 })
  sizeBytes: string;

  @Column({ type: 'text', nullable: true })
  googleCssUrl: string | null;

  @Column({ type: 'boolean', default: false })
  isDefault: boolean;

  @Column({ type: 'boolean', default: false })
  archived: boolean;

  @Column({ type: 'uuid', nullable: true })
  createdById: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
