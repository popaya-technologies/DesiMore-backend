import { MigrationInterface, QueryRunner } from "typeorm";

// Speeds up per-product order totals (the "best_selling" product sort) and
// other order_items lookups by product.
export class AddOrderItemsProductIdIndex1792800000000 implements MigrationInterface {
  name = "AddOrderItemsProductIdIndex1792800000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_order_items_productId" ON "order_items" ("productId")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_order_items_productId"`);
  }
}
