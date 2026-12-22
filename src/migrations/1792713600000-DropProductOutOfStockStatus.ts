import { MigrationInterface, QueryRunner } from "typeorm";

// products.outOfStockStatus was a legacy copy of the product's stock status.
// The stock status table ("stockStatusId") is now the only source.
export class DropProductOutOfStockStatus1792713600000 implements MigrationInterface {
  name = "DropProductOutOfStockStatus1792713600000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "products" DROP COLUMN IF EXISTS "outOfStockStatus"`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "outOfStockStatus" varchar(30) NOT NULL DEFAULT 'out_of_stock'`,
    );
  }
}
