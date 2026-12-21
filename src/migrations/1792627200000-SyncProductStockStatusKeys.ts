import { MigrationInterface, QueryRunner } from "typeorm";

// products.outOfStockStatus is a legacy copy of the product's stock status,
// kept as a key of its name ("In Stock" -> "in_stock"). It could drift from
// "stockStatusId"; recompute it the way the product service now writes it.
export class SyncProductStockStatusKeys1792627200000 implements MigrationInterface {
  name = "SyncProductStockStatusKeys1792627200000";

  async up(queryRunner: QueryRunner): Promise<void> {
    // Stock statuses predate migrations; skip databases without them.
    if (
      !(await queryRunner.hasTable("stock_statuses")) ||
      !(await queryRunner.hasColumn("products", "stockStatusId"))
    )
      return;
    await queryRunner.query(
      `UPDATE "products" p SET "outOfStockStatus" = COALESCE(
         NULLIF(LEFT(TRIM(BOTH '_' FROM REGEXP_REPLACE(LOWER(TRIM(s."name")), '[^a-z0-9]+', '_', 'g')), 30), ''),
         'out_of_stock'
       )
       FROM "stock_statuses" s
       WHERE s."id" = p."stockStatusId"`,
    );
  }

  async down(): Promise<void> {
    // Data only: the previous values were out of date and are not restored.
  }
}
