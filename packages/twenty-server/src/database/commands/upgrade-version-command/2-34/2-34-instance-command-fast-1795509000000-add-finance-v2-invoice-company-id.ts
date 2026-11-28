import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { type FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.34.0', 1795509000000)
export class AddFinanceV2InvoiceCompanyIdFastInstanceCommand
  implements FastInstanceCommand
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "core"."deliveryFinanceV2Invoice"
      ADD COLUMN IF NOT EXISTS "companyId" uuid
    `);
    await queryRunner.query(`
      ALTER TABLE "core"."deliveryFinanceV2InvoiceSchedule"
      ADD COLUMN IF NOT EXISTS "companyId" uuid
    `);
    await queryRunner.query(
      'CREATE INDEX IF NOT EXISTS "IDX_deliveryFinanceV2Invoice_ws_company" ON "core"."deliveryFinanceV2Invoice" ("workspaceId", "companyId") WHERE "companyId" IS NOT NULL',
    );
    await queryRunner.query(
      'CREATE INDEX IF NOT EXISTS "IDX_deliveryFinanceV2InvoiceSchedule_ws_company" ON "core"."deliveryFinanceV2InvoiceSchedule" ("workspaceId", "companyId") WHERE "companyId" IS NOT NULL',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP INDEX IF EXISTS "core"."IDX_deliveryFinanceV2InvoiceSchedule_ws_company"',
    );
    await queryRunner.query(
      'DROP INDEX IF EXISTS "core"."IDX_deliveryFinanceV2Invoice_ws_company"',
    );
    await queryRunner.query(`
      ALTER TABLE "core"."deliveryFinanceV2InvoiceSchedule"
      DROP COLUMN IF EXISTS "companyId"
    `);
    await queryRunner.query(`
      ALTER TABLE "core"."deliveryFinanceV2Invoice"
      DROP COLUMN IF EXISTS "companyId"
    `);
  }
}
