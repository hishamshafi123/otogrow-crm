import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type PortalDriveReviewDecision =
  | 'PENDING'
  | 'APPROVED'
  | 'CHANGES_REQUESTED'
  | 'COMMENT';

export type PortalDriveReviewAuthorType = 'CLIENT' | 'TEAM';

@Entity({ name: 'deliveryPortalDriveReview', schema: 'core' })
@Index('IDX_deliveryPortalDriveReview_ws_company_root', [
  'workspaceId',
  'companyId',
  'driveRootFolderId',
])
@Index('IDX_deliveryPortalDriveReview_ws_company_file', [
  'workspaceId',
  'companyId',
  'driveFileId',
])
export class DeliveryPortalDriveReviewEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  workspaceId: string;

  @Column({ type: 'uuid' })
  companyId: string;

  @Column({ type: 'text' })
  driveRootFolderId: string;

  @Column({ type: 'text', default: '' })
  projectLabel: string;

  @Column({ type: 'text', nullable: true })
  driveFolderId: string | null;

  @Column({ type: 'text', default: '' })
  driveFolderName: string;

  @Column({ type: 'text' })
  driveFileId: string;

  @Column({ type: 'text' })
  driveFileName: string;

  @Column({ type: 'text', nullable: true })
  driveWebUrl: string | null;

  @Column({ type: 'text', default: 'PENDING' })
  decision: PortalDriveReviewDecision;

  @Column({ type: 'boolean', default: false })
  isWinner: boolean;

  @Column({ type: 'text', default: 'Client' })
  authorName: string;

  @Column({ type: 'text', default: 'CLIENT' })
  authorType: PortalDriveReviewAuthorType;

  @Column({ type: 'text', default: '' })
  comment: string;

  @Column({ type: 'double precision', nullable: true })
  timestampSec: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  seenByClientAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  resolvedById: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
