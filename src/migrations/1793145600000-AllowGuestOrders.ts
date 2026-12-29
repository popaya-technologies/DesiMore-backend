import { MigrationInterface, QueryRunner } from "typeorm";

// Guest orders are created by an admin for someone without an account, so they
// have no user.
export class AllowGuestOrders1793145600000 implements MigrationInterface {
  name = "AllowGuestOrders1793145600000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "orders" ALTER COLUMN "userId" DROP NOT NULL`,
    );
  }

  // Fails while guest orders exist; they are never deleted automatically.
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "orders" ALTER COLUMN "userId" SET NOT NULL`,
    );
  }
}
