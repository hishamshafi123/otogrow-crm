import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { z } from 'zod';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { DeliveryService } from 'src/modules/delivery/delivery.service';
import { DeliveryMemberEntity } from 'src/modules/delivery/entities/delivery-member.entity';
import { DeliveryStudioCreditAccountEntity } from 'src/modules/delivery/studio/entities/delivery-studio-credit-account.entity';
import {
  DeliveryStudioCreditLedgerEntity,
  type StudioCreditActionKind,
} from 'src/modules/delivery/studio/entities/delivery-studio-credit-ledger.entity';

export const STUDIO_CREDITS_PER_USD = 10;
export const DEFAULT_STUDIO_ALLOTMENT_CREDITS = 500;

export const usdToStudioCredits = (usd: number): number => {
  if (!Number.isFinite(usd) || usd <= 0) return 0;
  return Math.round(usd * STUDIO_CREDITS_PER_USD * 100) / 100;
};

export const computeAccountBalanceCredits = (
  account: Pick<
    DeliveryStudioCreditAccountEntity,
    'allottedCredits' | 'bonusCredits' | 'usedCredits'
  >,
): number => {
  const raw =
    Number(account.allottedCredits || 0) +
    Number(account.bonusCredits || 0) -
    Number(account.usedCredits || 0);
  return Math.round(raw * 100) / 100;
};

const adminAdjustCreditsSchema = z.object({
  memberId: z.string().uuid(),
  memberName: z.string().trim().max(160).optional(),
  memberEmail: z.string().trim().max(180).optional(),
  addBonusCredits: z.number().min(-100000).max(100000).optional(),
  setAllottedCredits: z.number().min(0).max(1000000).optional(),
  setMonthlyAllotmentCredits: z.number().min(0).max(1000000).optional(),
  resetCycleUsage: z.boolean().optional(),
  notes: z.string().trim().max(400).optional(),
});

@Injectable()
export class DeliveryStudioCreditsService {
  private readonly logger = new Logger(DeliveryStudioCreditsService.name);
  private tablesEnsured = false;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly delivery: DeliveryService,
  ) {}

  private async ensureTables(manager: EntityManager = this.dataSource.manager) {
    if (this.tablesEnsured) return;
    try {
      await manager.query(`
        CREATE TABLE IF NOT EXISTS "core"."deliveryStudioCreditAccount" (
          "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
          "workspaceId" uuid NOT NULL,
          "memberId" uuid NOT NULL,
          "userWorkspaceId" uuid,
          "memberName" text NOT NULL DEFAULT '',
          "memberEmail" text NOT NULL DEFAULT '',
          "allottedCredits" double precision NOT NULL DEFAULT 500,
          "bonusCredits" double precision NOT NULL DEFAULT 0,
          "usedCredits" double precision NOT NULL DEFAULT 0,
          "actualUsdSpent" double precision NOT NULL DEFAULT 0,
          "monthlyAllotmentCredits" double precision NOT NULL DEFAULT 500,
          "notes" text NOT NULL DEFAULT '',
          "updatedById" uuid,
          "createdAt" timestamptz NOT NULL DEFAULT now(),
          "updatedAt" timestamptz NOT NULL DEFAULT now(),
          CONSTRAINT "PK_deliveryStudioCreditAccount" PRIMARY KEY ("id"),
          CONSTRAINT "FK_deliveryStudioCreditAccount_workspace" FOREIGN KEY ("workspaceId") REFERENCES "core"."workspace"("id") ON DELETE CASCADE
        )
      `);
      await manager.query(
        'CREATE UNIQUE INDEX IF NOT EXISTS "UQ_deliveryStudioCreditAccount_ws_member" ON "core"."deliveryStudioCreditAccount" ("workspaceId", "memberId")',
      );
      await manager.query(`
        CREATE TABLE IF NOT EXISTS "core"."deliveryStudioCreditLedger" (
          "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
          "workspaceId" uuid NOT NULL,
          "memberId" uuid NOT NULL,
          "companyId" uuid,
          "jobId" uuid,
          "actionKind" text NOT NULL,
          "modelKey" text,
          "providerUsed" text,
          "creditsDelta" double precision NOT NULL,
          "actualUsdCost" double precision NOT NULL DEFAULT 0,
          "balanceAfter" double precision NOT NULL,
          "description" text NOT NULL DEFAULT '',
          "metadataJson" jsonb NOT NULL DEFAULT '{}'::jsonb,
          "createdById" uuid,
          "createdAt" timestamptz NOT NULL DEFAULT now(),
          CONSTRAINT "PK_deliveryStudioCreditLedger" PRIMARY KEY ("id"),
          CONSTRAINT "FK_deliveryStudioCreditLedger_workspace" FOREIGN KEY ("workspaceId") REFERENCES "core"."workspace"("id") ON DELETE CASCADE
        )
      `);
      this.tablesEnsured = true;
    } catch (err) {
      this.logger.warn(
        `Could not auto-ensure credit tables: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private identity(auth: WorkspaceAuthContext) {
    if (auth.type !== 'user' || !auth.workspaceMemberId) {
      throw new ForbiddenException('Sign in to view AI Studio credits.');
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

  private async resolveMemberProfile(
    manager: EntityManager,
    workspaceId: string,
    memberId: string,
  ): Promise<{ name: string; email: string }> {
    let fallbackLabel = '';
    try {
      const dm = await manager.getRepository(DeliveryMemberEntity).findOne({
        where: { workspaceId, workspaceMemberId: memberId },
      });
      if (dm?.roleLabel) {
        fallbackLabel = dm.roleLabel;
      }
    } catch {
      // ignore
    }
    try {
      const ws = await manager
        .getRepository(WorkspaceEntity)
        .findOne({ where: { id: workspaceId }, select: ['id', 'databaseSchema'] });
      if (ws?.databaseSchema) {
        const safeSchema = ws.databaseSchema.replace(/[^a-zA-Z0-9_]/g, '');
        const rows = (await manager.query(
          `SELECT "nameFirstName", "nameLastName", "userEmail"
           FROM "${safeSchema}"."workspaceMember"
           WHERE "id" = $1
           LIMIT 1`,
          [memberId],
        )) as Array<{
          nameFirstName?: string;
          nameLastName?: string;
          userEmail?: string;
        }>;
        if (rows[0]) {
          const fullName =
            `${rows[0].nameFirstName ?? ''} ${rows[0].nameLastName ?? ''}`.trim();
          return {
            name: fullName || rows[0].userEmail || fallbackLabel || 'Team Member',
            email: rows[0].userEmail ?? '',
          };
        }
      }
    } catch {
      // Fallback below
    }
    return { name: fallbackLabel || 'Team Member', email: '' };
  }

  async ensureAccount(
    workspaceId: string,
    memberId: string,
    options?: {
      userWorkspaceId?: string | null;
      memberName?: string;
      memberEmail?: string;
    },
    manager: EntityManager = this.dataSource.manager,
  ): Promise<DeliveryStudioCreditAccountEntity> {
    await this.ensureTables(manager);
    const repo = manager.getRepository(DeliveryStudioCreditAccountEntity);
    let account = await repo.findOne({ where: { workspaceId, memberId } });
    if (account) {
      let dirty = false;
      if (options?.userWorkspaceId && !account.userWorkspaceId) {
        account.userWorkspaceId = options.userWorkspaceId;
        dirty = true;
      }
      if (options?.memberName && !account.memberName) {
        account.memberName = options.memberName;
        dirty = true;
      }
      if (options?.memberEmail && !account.memberEmail) {
        account.memberEmail = options.memberEmail;
        dirty = true;
      }
      if (dirty) {
        account = await repo.save(account);
      }
      return account;
    }

    const profile =
      options?.memberName
        ? { name: options.memberName, email: options.memberEmail ?? '' }
        : await this.resolveMemberProfile(manager, workspaceId, memberId);

    account = repo.create({
      workspaceId,
      memberId,
      userWorkspaceId: options?.userWorkspaceId ?? null,
      memberName: profile.name || 'Team Member',
      memberEmail: profile.email || '',
      allottedCredits: DEFAULT_STUDIO_ALLOTMENT_CREDITS,
      bonusCredits: 0,
      usedCredits: 0,
      actualUsdSpent: 0,
      monthlyAllotmentCredits: DEFAULT_STUDIO_ALLOTMENT_CREDITS,
      notes: '',
      updatedById: memberId,
    });
    try {
      return await repo.save(account);
    } catch {
      const existing = await repo.findOne({ where: { workspaceId, memberId } });
      if (existing) return existing;
      throw new BadRequestException('Could not initialize credit account.');
    }
  }

  /**
   * Soft-tracking credit deduction: NEVER blocks generation even when balance
   * hits 0 or goes negative (e.g. -14 cr).
   */
  async recordUsage(params: {
    workspaceId: string;
    memberId: string | null | undefined;
    companyId?: string | null;
    jobId?: string | null;
    actionKind: StudioCreditActionKind;
    modelKey?: string | null;
    providerUsed?: string | null;
    usdCost: number;
    creditsOverride?: number;
    description: string;
    metadata?: Record<string, unknown>;
  }): Promise<{ creditsCharged: number; balanceAfter: number } | null> {
    if (!params.memberId) return null;
    const safeUsd =
      Number.isFinite(params.usdCost) && params.usdCost > 0
        ? Math.round(params.usdCost * 10000) / 10000
        : 0;
    const creditsUsed =
      typeof params.creditsOverride === 'number' &&
      Number.isFinite(params.creditsOverride)
        ? Math.max(0, Math.round(params.creditsOverride * 100) / 100)
        : usdToStudioCredits(safeUsd);

    if (creditsUsed <= 0 && safeUsd <= 0) return null;

    try {
      return await this.dataSource.transaction(async (manager) => {
        const account = await this.ensureAccount(
          params.workspaceId,
          params.memberId!,
          undefined,
          manager,
        );
        account.usedCredits =
          Math.round((Number(account.usedCredits || 0) + creditsUsed) * 100) /
          100;
        account.actualUsdSpent =
          Math.round((Number(account.actualUsdSpent || 0) + safeUsd) * 10000) /
          10000;
        const savedAccount = await manager
          .getRepository(DeliveryStudioCreditAccountEntity)
          .save(account);

        const balanceAfter = computeAccountBalanceCredits(savedAccount);
        const ledger = manager
          .getRepository(DeliveryStudioCreditLedgerEntity)
          .create({
            workspaceId: params.workspaceId,
            memberId: params.memberId!,
            companyId: params.companyId ?? null,
            jobId: params.jobId ?? null,
            actionKind: params.actionKind,
            modelKey: params.modelKey ?? null,
            providerUsed: params.providerUsed ?? null,
            creditsDelta: -creditsUsed,
            actualUsdCost: safeUsd,
            balanceAfter,
            description: params.description.slice(0, 300),
            metadataJson: params.metadata ?? {},
            createdById: params.memberId!,
          });
        await manager.getRepository(DeliveryStudioCreditLedgerEntity).save(ledger);
        return { creditsCharged: creditsUsed, balanceAfter };
      });
    } catch (err) {
      this.logger.warn(
        `Failed to record studio credit usage: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  private serializeAccount(
    account: DeliveryStudioCreditAccountEntity,
    includeUsd: boolean,
  ) {
    const balanceCredits = computeAccountBalanceCredits(account);
    return {
      id: account.id,
      memberId: account.memberId,
      memberName: account.memberName || 'Team Member',
      memberEmail: account.memberEmail || '',
      allottedCredits: Number(account.allottedCredits || 0),
      bonusCredits: Number(account.bonusCredits || 0),
      usedCredits: Number(account.usedCredits || 0),
      balanceCredits,
      isNegative: balanceCredits < 0,
      monthlyAllotmentCredits: Number(account.monthlyAllotmentCredits || 0),
      notes: account.notes || '',
      updatedAt: account.updatedAt,
      ...(includeUsd
        ? {
            actualUsdSpent:
              Math.round(Number(account.actualUsdSpent || 0) * 10000) / 10000,
          }
        : {}),
    };
  }

  private serializeLedgerRow(
    row: DeliveryStudioCreditLedgerEntity,
    includeUsd: boolean,
    memberNameMap?: Map<string, string>,
  ) {
    return {
      id: row.id,
      memberId: row.memberId,
      memberName: memberNameMap?.get(row.memberId) ?? null,
      companyId: row.companyId,
      jobId: row.jobId,
      actionKind: row.actionKind,
      modelKey: row.modelKey,
      creditsDelta: Number(row.creditsDelta || 0),
      balanceAfter: Number(row.balanceAfter || 0),
      description: row.description,
      createdAt: row.createdAt,
      ...(includeUsd
        ? {
            providerUsed: row.providerUsed,
            actualUsdCost:
              Math.round(Number(row.actualUsdCost || 0) * 10000) / 10000,
          }
        : {}),
    };
  }

  async getMyCredits(auth: WorkspaceAuthContext) {
    const id = this.identity(auth);
    const manager = this.dataSource.manager;
    const actor = await this.resolveActor(manager, id);
    const account = await this.ensureAccount(
      id.workspaceId,
      id.memberId,
      { userWorkspaceId: id.userWorkspaceId },
      manager,
    );
    const recentLedger = await manager
      .getRepository(DeliveryStudioCreditLedgerEntity)
      .find({
        where: { workspaceId: id.workspaceId, memberId: id.memberId },
        order: { createdAt: 'DESC' },
        take: 25,
      });

    return {
      creditsPerUsd: actor.isAdmin ? STUDIO_CREDITS_PER_USD : undefined,
      isAdmin: actor.isAdmin,
      softTracking: true,
      account: this.serializeAccount(account, actor.isAdmin),
      recentLedger: recentLedger.map((row) =>
        this.serializeLedgerRow(row, actor.isAdmin),
      ),
    };
  }

  async getAdminCreditsOverview(auth: WorkspaceAuthContext) {
    const id = this.identity(auth);
    const manager = this.dataSource.manager;
    const actor = await this.resolveActor(manager, id);
    if (!actor.isAdmin) {
      throw new ForbiddenException(
        'Only workspace admins can inspect team credit spend and USD costs.',
      );
    }

    await this.ensureTables(manager);
    // Ensure all delivery members appear in the admin overview
    const deliveryMembers = await manager
      .getRepository(DeliveryMemberEntity)
      .find({
        where: { workspaceId: id.workspaceId },
      });

    for (const dm of deliveryMembers) {
      if (dm.workspaceMemberId) {
        await this.ensureAccount(
          id.workspaceId,
          dm.workspaceMemberId,
          undefined,
          manager,
        );
      }
    }
    await this.ensureAccount(
      id.workspaceId,
      id.memberId,
      { userWorkspaceId: id.userWorkspaceId },
      manager,
    );

    const accounts = await manager
      .getRepository(DeliveryStudioCreditAccountEntity)
      .find({
        where: { workspaceId: id.workspaceId },
        order: { usedCredits: 'DESC', memberName: 'ASC' },
      });

    const memberNameMap = new Map<string, string>();
    for (const acc of accounts) {
      if (acc.memberName) {
        memberNameMap.set(acc.memberId, acc.memberName);
      }
    }

    const recentLedger = await manager
      .getRepository(DeliveryStudioCreditLedgerEntity)
      .find({
        where: { workspaceId: id.workspaceId },
        order: { createdAt: 'DESC' },
        take: 100,
      });

    const serializedAccounts = accounts.map((acc) =>
      this.serializeAccount(acc, true),
    );

    const totalAllottedCredits = serializedAccounts.reduce(
      (sum, a) => sum + a.allottedCredits + a.bonusCredits,
      0,
    );
    const totalUsedCredits = serializedAccounts.reduce(
      (sum, a) => sum + a.usedCredits,
      0,
    );
    const totalActualUsdSpent = serializedAccounts.reduce(
      (sum, a) => sum + (a.actualUsdSpent ?? 0),
      0,
    );
    const negativeAccountCount = serializedAccounts.filter(
      (a) => a.isNegative,
    ).length;

    return {
      creditsPerUsd: STUDIO_CREDITS_PER_USD,
      softTracking: true,
      totals: {
        totalAllottedCredits: Math.round(totalAllottedCredits * 100) / 100,
        totalUsedCredits: Math.round(totalUsedCredits * 100) / 100,
        totalBalanceCredits:
          Math.round((totalAllottedCredits - totalUsedCredits) * 100) / 100,
        totalActualUsdSpent: Math.round(totalActualUsdSpent * 10000) / 10000,
        memberCount: serializedAccounts.length,
        negativeAccountCount,
      },
      accounts: serializedAccounts,
      recentLedger: recentLedger.map((row) =>
        this.serializeLedgerRow(row, true, memberNameMap),
      ),
    };
  }

  async adminAdjustCredits(auth: WorkspaceAuthContext, rawInput: unknown) {
    const id = this.identity(auth);
    const input = adminAdjustCreditsSchema.parse(rawInput);

    return this.dataSource.transaction(async (manager) => {
      const actor = await this.resolveActor(manager, id);
      if (!actor.isAdmin) {
        throw new ForbiddenException(
          'Only workspace admins can adjust team member credit allotments.',
        );
      }

      const account = await this.ensureAccount(
        id.workspaceId,
        input.memberId,
        {
          memberName: input.memberName,
          memberEmail: input.memberEmail,
        },
        manager,
      );

      const prevBalance = computeAccountBalanceCredits(account);
      const notesParts: string[] = [];

      if (typeof input.setAllottedCredits === 'number') {
        account.allottedCredits = Math.round(input.setAllottedCredits * 100) / 100;
        notesParts.push(`Allotment set to ${account.allottedCredits} cr`);
      }
      if (typeof input.setMonthlyAllotmentCredits === 'number') {
        account.monthlyAllotmentCredits =
          Math.round(input.setMonthlyAllotmentCredits * 100) / 100;
        notesParts.push(
          `Monthly allotment set to ${account.monthlyAllotmentCredits} cr`,
        );
      }
      if (typeof input.addBonusCredits === 'number' && input.addBonusCredits !== 0) {
        account.bonusCredits =
          Math.round(
            (Number(account.bonusCredits || 0) + input.addBonusCredits) * 100,
          ) / 100;
        notesParts.push(
          `${input.addBonusCredits > 0 ? '+' : ''}${input.addBonusCredits} cr bonus`,
        );
      }
      if (input.resetCycleUsage) {
        account.usedCredits = 0;
        account.bonusCredits = 0;
        account.allottedCredits = Number(
          account.monthlyAllotmentCredits || DEFAULT_STUDIO_ALLOTMENT_CREDITS,
        );
        notesParts.push(
          `Cycle reset (balance → ${account.allottedCredits} cr)`,
        );
      }
      if (typeof input.notes === 'string') {
        account.notes = input.notes;
      }
      account.updatedById = id.memberId;

      const saved = await manager
        .getRepository(DeliveryStudioCreditAccountEntity)
        .save(account);
      const nextBalance = computeAccountBalanceCredits(saved);
      const delta = Math.round((nextBalance - prevBalance) * 100) / 100;

      const ledger = manager
        .getRepository(DeliveryStudioCreditLedgerEntity)
        .create({
          workspaceId: id.workspaceId,
          memberId: input.memberId,
          actionKind:
            typeof input.addBonusCredits === 'number' &&
            input.addBonusCredits > 0
              ? 'ADMIN_TOP_UP'
              : 'ADMIN_ADJUSTMENT',
          creditsDelta: delta,
          actualUsdCost: 0,
          balanceAfter: nextBalance,
          description:
            input.notes ||
            notesParts.join(' · ') ||
            'Admin credit adjustment',
          metadataJson: {
            prevBalance,
            nextBalance,
            resetCycleUsage: Boolean(input.resetCycleUsage),
          },
          createdById: id.memberId,
        });
      await manager.getRepository(DeliveryStudioCreditLedgerEntity).save(ledger);

      return {
        account: this.serializeAccount(saved, true),
      };
    });
  }
}
