import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type StudioCreditActionKind =
  | 'CHARACTER_SHEET'
  | 'VIDEO_GENERATION'
  | 'END_SCREEN_IMAGE'
  | 'END_SCREEN_VIDEO'
  | 'AVATAR_PIPELINE'
  | 'ENVIRONMENT_CLEANUP'
  | 'PROMPT_AI'
  | 'HOOK_AI'
  | 'ADMIN_TOP_UP'
  | 'ADMIN_ADJUSTMENT';

@Entity({ name: 'deliveryStudioCreditLedger', schema: 'core' })
@Index('IDX_deliveryStudioCreditLedger_ws_member_created', [
  'workspaceId',
  'memberId',
  'createdAt',
])
@Index('IDX_deliveryStudioCreditLedger_ws_created', ['workspaceId', 'createdAt'])
export class DeliveryStudioCreditLedgerEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  workspaceId: string;

  @Column({ type: 'uuid' })
  memberId: string;

  @Column({ type: 'uuid', nullable: true })
  companyId: string | null;

  @Column({ type: 'uuid', nullable: true })
  jobId: string | null;

  @Column({ type: 'text' })
  actionKind: StudioCreditActionKind;

  @Column({ type: 'text', nullable: true })
  modelKey: string | null;

  @Column({ type: 'text', nullable: true })
  providerUsed: string | null;

  @Column({ type: 'double precision' })
  creditsDelta: number;

  @Column({ type: 'double precision', default: 0 })
  actualUsdCost: number;

  @Column({ type: 'double precision' })
  balanceAfter: number;

  @Column({ type: 'text', default: '' })
  description: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  metadataJson: Record<string, unknown>;

  @Column({ type: 'uuid', nullable: true })
  createdById: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
