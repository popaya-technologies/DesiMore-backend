import { MigrationInterface, QueryRunner } from "typeorm";

// Recalculates products."inStock" with the rule used by computeInStock():
// a product is in stock when its stock is not tracked ("subtractStock" off)
// or its retail quantity is above 0. Products with quantity 0 (or a
// non-numeric quantity) and stock tracking on become out of stock.
export class RecalculateProductInStock1792886400000 implements MigrationInterface {
  name = "RecalculateProductInStock1792886400000";

  async up(queryRunner: QueryRunner): Promise<void> {
    // CASE keeps the numeric cast from running on non-numeric quantities.
    await queryRunner.query(`
      WITH computed AS (
        SELECT
          "id",
          (
            "subtractStock" = false
            OR CASE
              WHEN TRIM(COALESCE("quantity", '')) ~ '^-?[0-9]+(\\.[0-9]+)?$'
                THEN TRIM("quantity")::numeric > 0
              ELSE false
            END
          ) AS "inStock"
        FROM "products"
      )
      UPDATE "products" AS product
      SET "inStock" = computed."inStock"
      FROM computed
      WHERE product."id" = computed."id"
        AND product."inStock" IS DISTINCT FROM computed."inStock"
    `);
  }

  async down(): Promise<void> {
    // Data-only fix: the previous "inStock" values are not kept, so there is
    // nothing to restore.
  }
}
