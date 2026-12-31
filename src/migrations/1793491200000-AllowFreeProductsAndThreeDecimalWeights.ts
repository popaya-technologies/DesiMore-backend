import { MigrationInterface, QueryRunner } from "typeorm";

// A "discountPrice" of 0 used to mean "no discount" and now means "free", so
// existing zeros become NULL to keep those products at their regular price.
// Weights get a third decimal.
export class AllowFreeProductsAndThreeDecimalWeights1793491200000
  implements MigrationInterface
{
  name = "AllowFreeProductsAndThreeDecimalWeights1793491200000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "products" SET "discountPrice" = NULL WHERE "discountPrice" = 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "products"
        ALTER COLUMN "weight" TYPE numeric(11,3),
        ALTER COLUMN "wholesaleWeight" TYPE numeric(11,3)`,
    );
  }

  // Rounds weights back to 2 decimals. The old zero discounts are not restored:
  // NULL means the same to the earlier version.
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "products"
        ALTER COLUMN "weight" TYPE numeric(10,2),
        ALTER COLUMN "wholesaleWeight" TYPE numeric(10,2)`,
    );
  }
}
