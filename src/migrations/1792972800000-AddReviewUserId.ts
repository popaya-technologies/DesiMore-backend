import { MigrationInterface, QueryRunner } from "typeorm";

// Records who wrote each review so authors can edit/delete their own.
// Existing reviews keep NULL and stay manageable by admins only.
export class AddReviewUserId1792972800000 implements MigrationInterface {
  name = "AddReviewUserId1792972800000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "reviews" ADD "userId" uuid`);
    await queryRunner.query(
      `ALTER TABLE "reviews" ADD CONSTRAINT "FK_reviews_userId" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_reviews_userId" ON "reviews" ("userId")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_reviews_userId"`);
    await queryRunner.query(`ALTER TABLE "reviews" DROP CONSTRAINT "FK_reviews_userId"`);
    await queryRunner.query(`ALTER TABLE "reviews" DROP COLUMN "userId"`);
  }
}
