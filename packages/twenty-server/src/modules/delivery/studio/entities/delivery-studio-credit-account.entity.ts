import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'deliveryStudioCreditAccount', schema: 'core' })
@Index('UQ_deliveryStudioCreditAccount_ws_member', ['workspaceId', 'memberId'], {
  unique: true,
})
export class DeliveryStudioCreditAccountEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  workspaceId: string;

  @Column({ type: 'uuid' })
  memberId: string;

  @Column({ type: 'uuid', nullable: true })
  userWorkspaceId: string | null;

  @Column({ type: 'text', default: '' })
  memberName: string;

  @Column({ type: 'text', default: '' })
  memberEmail: string;

  @Column({ type: 'double precision', default: 500 })
  allottedCredits: number;

  @Column({ type: 'double precision', default: 0 })
  bonusCredits: number;

  @Column({ type: 'double precision', default: 0 })
  usedCredits: number;

  @Column({ type: 'double precision', default: 0 })
  actualUsdSpent: number;

  @Column({ type: 'double precision', default: 500 })
  monthlyAllotmentCredits: number;

  @Column({ type: 'text', default: '' })
  notes: string;

  @Column({ type: 'uuid', nullable: true })
  updatedById: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
