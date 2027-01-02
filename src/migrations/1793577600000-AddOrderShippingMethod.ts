import { MigrationInterface, QueryRunner } from "typeorm";

// Run this before starting code that uses it: every order query reads these.
// Existing orders keep NULL because their method was never saved.
export class AddOrderShippingMethod1793577600000 implements MigrationInterface {
  name = "AddOrderShippingMethod1793577600000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "orders"
        ADD "shippingCode" character varying(50),
        ADD "shippingMethod" character varying(100)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "orders" DROP COLUMN "shippingMethod", DROP COLUMN "shippingCode"`,
    );
  }
}
