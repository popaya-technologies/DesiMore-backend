import { MigrationInterface, QueryRunner } from "typeorm";

// Run this before starting code that uses it: every payment query reads the column.
export class AddPendingRefund1793318400000 implements MigrationInterface {
  name = "AddPendingRefund1793318400000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "payments" ADD "pendingRefund" jsonb`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "pendingRefund"`);
  }
}
