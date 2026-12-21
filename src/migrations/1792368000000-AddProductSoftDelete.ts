import { MigrationInterface, QueryRunner } from "typeorm";

export class AddProductSoftDelete1792368000000 implements MigrationInterface {
  name = "AddProductSoftDelete1792368000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "products" ADD "deletedAt" TIMESTAMP NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_products_deletedAt" ON "products" ("deletedAt")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_products_deletedAt"`);
    await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "deletedAt"`);
  }
}
