import { MigrationInterface, QueryRunner } from "typeorm";

// Run this before starting code that uses it: every order and payment query
// reads these columns.
export class AddVoucherReturnAndRefundTracking1793232000000
  implements MigrationInterface
{
  name = "AddVoucherReturnAndRefundTracking1793232000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "orders" ADD "giftVoucherReturned" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD "refundedAmount" numeric(12,2) NOT NULL DEFAULT 0`,
    );
    // Cancelling an order already returned its voucher amount. A gateway refund
    // also cancelled the order, but did not return it.
    await queryRunner.query(
      `UPDATE "orders" SET "giftVoucherReturned" = true
       WHERE "giftVoucherAmount" > 0 AND "status" = 'cancelled' AND "paymentStatus" = 'cancelled'`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "refundedAmount"`);
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "giftVoucherReturned"`);
  }
}
