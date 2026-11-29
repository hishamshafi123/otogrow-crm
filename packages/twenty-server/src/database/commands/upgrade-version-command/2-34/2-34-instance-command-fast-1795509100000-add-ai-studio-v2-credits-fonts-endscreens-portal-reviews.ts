import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { type FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.34.0', 1795509100000)
export class AddAiStudioV2CreditsFontsEndscreensPortalReviewsFastInstanceCommand
  implements FastInstanceCommand
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Expand CHECK constraints on Studio presets, assets, and jobs for End Screens, Avatars, and Environments
    await queryRunner.query(`
      ALTER TABLE "core"."deliveryStudioPreset"
      DROP CONSTRAINT IF EXISTS "CHK_deliveryStudioPreset_kind"
    `);
    await queryRunner.query(`
      ALTER TABLE "core"."deliveryStudioPreset"
      ADD CONSTRAINT "CHK_deliveryStudioPreset_kind"
      CHECK ("kind" IN ('CHARACTER_SHEET','VIDEO_GENERATION','TEXT_HOOK','CASTING_PERSONA','ENVIRONMENT','END_SCREEN'))
    `);

    await queryRunner.query(`
      ALTER TABLE "core"."deliveryStudioAsset"
      DROP CONSTRAINT IF EXISTS "CHK_deliveryStudioAsset_kind"
    `);
    await queryRunner.query(`
      ALTER TABLE "core"."deliveryStudioAsset"
      ADD CONSTRAINT "CHK_deliveryStudioAsset_kind"
      CHECK ("kind" IN ('CHARACTER_SHEET','GENERATED_VIDEO','END_SCREEN_IMAGE','END_SCREEN_VIDEO','AVATAR_IMAGE','ENVIRONMENT_IMAGE'))
    `);

    await queryRunner.query(`
      ALTER TABLE "core"."deliveryStudioJob"
      DROP CONSTRAINT IF EXISTS "CHK_deliveryStudioJob_kind"
    `);
    await queryRunner.query(`
      ALTER TABLE "core"."deliveryStudioJob"
      ADD CONSTRAINT "CHK_deliveryStudioJob_kind"
      CHECK ("jobKind" IN ('CHARACTER_SHEET','VIDEO_GENERATION','END_SCREEN_IMAGE','END_SCREEN_VIDEO','AVATAR_PIPELINE','ENVIRONMENT_CLEANUP'))
    `);

    // 2. Studio Credits Account (Soft Tracking: balance = allottedCredits + bonusCredits - usedCredits, negative allowed)
    await queryRunner.query(`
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
    await queryRunner.query(
      'CREATE UNIQUE INDEX IF NOT EXISTS "UQ_deliveryStudioCreditAccount_ws_member" ON "core"."deliveryStudioCreditAccount" ("workspaceId", "memberId")',
    );
    await queryRunner.query(
      'CREATE INDEX IF NOT EXISTS "IDX_deliveryStudioCreditAccount_ws_uwid" ON "core"."deliveryStudioCreditAccount" ("workspaceId", "userWorkspaceId")',
    );

    // 3. Studio Credits Ledger (immutable spend & allotment audit log)
    await queryRunner.query(`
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
    await queryRunner.query(
      'CREATE INDEX IF NOT EXISTS "IDX_deliveryStudioCreditLedger_ws_member_created" ON "core"."deliveryStudioCreditLedger" ("workspaceId", "memberId", "createdAt" DESC)',
    );
    await queryRunner.query(
      'CREATE INDEX IF NOT EXISTS "IDX_deliveryStudioCreditLedger_ws_created" ON "core"."deliveryStudioCreditLedger" ("workspaceId", "createdAt" DESC)',
    );
    await queryRunner.query(
      'CREATE INDEX IF NOT EXISTS "IDX_deliveryStudioCreditLedger_ws_job" ON "core"."deliveryStudioCreditLedger" ("workspaceId", "jobId")',
    );

    // 4. Studio Custom & Downloaded Fonts (Google Fonts + uploaded TTF/OTF)
    await queryRunner.query(`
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
    await queryRunner.query(
      'CREATE UNIQUE INDEX IF NOT EXISTS "UQ_deliveryStudioFont_ws_family" ON "core"."deliveryStudioFont" ("workspaceId", "family") WHERE "archived" = false',
    );

    // 5. Universal Google Drive Video Reviews for Client Dashboard Portal V3
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "core"."deliveryPortalDriveReview" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "workspaceId" uuid NOT NULL,
        "companyId" uuid NOT NULL,
        "driveRootFolderId" text NOT NULL,
        "projectLabel" text NOT NULL DEFAULT '',
        "driveFolderId" text,
        "driveFolderName" text NOT NULL DEFAULT '',
        "driveFileId" text NOT NULL,
        "driveFileName" text NOT NULL,
        "driveWebUrl" text,
        "decision" text NOT NULL DEFAULT 'PENDING',
        "isWinner" boolean NOT NULL DEFAULT false,
        "authorName" text NOT NULL DEFAULT 'Client',
        "authorType" text NOT NULL DEFAULT 'CLIENT',
        "comment" text NOT NULL DEFAULT '',
        "timestampSec" double precision,
        "seenByClientAt" timestamptz,
        "resolvedAt" timestamptz,
        "resolvedById" uuid,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_deliveryPortalDriveReview" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_deliveryPortalDriveReview_decision" CHECK ("decision" IN ('PENDING','APPROVED','CHANGES_REQUESTED','COMMENT')),
        CONSTRAINT "CHK_deliveryPortalDriveReview_authorType" CHECK ("authorType" IN ('CLIENT','TEAM')),
        CONSTRAINT "FK_deliveryPortalDriveReview_workspace" FOREIGN KEY ("workspaceId") REFERENCES "core"."workspace"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      'CREATE INDEX IF NOT EXISTS "IDX_deliveryPortalDriveReview_ws_company_root" ON "core"."deliveryPortalDriveReview" ("workspaceId", "companyId", "driveRootFolderId")',
    );
    await queryRunner.query(
      'CREATE INDEX IF NOT EXISTS "IDX_deliveryPortalDriveReview_ws_company_file" ON "core"."deliveryPortalDriveReview" ("workspaceId", "companyId", "driveFileId", "createdAt" DESC)',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP TABLE IF EXISTS "core"."deliveryPortalDriveReview"',
    );
    await queryRunner.query('DROP TABLE IF EXISTS "core"."deliveryStudioFont"');
    await queryRunner.query(
      'DROP TABLE IF EXISTS "core"."deliveryStudioCreditLedger"',
    );
    await queryRunner.query(
      'DROP TABLE IF EXISTS "core"."deliveryStudioCreditAccount"',
    );
  }
}
