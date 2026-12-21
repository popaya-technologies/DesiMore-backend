import { MigrationInterface, QueryRunner } from "typeorm";

// Links each user to a customer group. New shoppers join "Customer",
// wholesalers join "Wholesaler"; existing users are backfilled by role.
export class AddUserCustomerGroup1792454400000 implements MigrationInterface {
  name = "AddUserCustomerGroup1792454400000";

  async up(queryRunner: QueryRunner): Promise<void> {
    // Default groups (skipped if one already exists with any letter case).
    for (const [name, description, sortOrder] of [
      ["Customer", "Default group for registered customers", 0],
      ["Wholesaler", "Default group for wholesale accounts", 1],
    ] as const) {
      await queryRunner.query(
        `INSERT INTO "customer_groups" ("name", "description", "sortOrder")
         SELECT $1::varchar, $2::text, $3::integer
         WHERE NOT EXISTS (
           SELECT 1 FROM "customer_groups" WHERE LOWER("name") = LOWER($1::varchar)
         )`,
        [name, description, sortOrder],
      );
    }

    await queryRunner.query(
      `ALTER TABLE "users" ADD "customerGroupId" UUID NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "FK_users_customerGroupId"
       FOREIGN KEY ("customerGroupId") REFERENCES "customer_groups"("id")
       ON DELETE RESTRICT`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_users_customerGroupId" ON "users" ("customerGroupId")`,
    );

    await queryRunner.query(
      `UPDATE "users" SET "customerGroupId" = (
         SELECT "id" FROM "customer_groups" WHERE LOWER("name") = 'wholesaler' LIMIT 1
       )
       WHERE "userRole" = 'wholesaler' AND "customerGroupId" IS NULL`,
    );
    await queryRunner.query(
      `UPDATE "users" SET "customerGroupId" = (
         SELECT "id" FROM "customer_groups" WHERE LOWER("name") = 'customer' LIMIT 1
       )
       WHERE "userRole" IN ('user', 'customer') AND "customerGroupId" IS NULL`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_users_customerGroupId"`);
    await queryRunner.query(
      `ALTER TABLE "users" DROP CONSTRAINT "FK_users_customerGroupId"`,
    );
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "customerGroupId"`);
    // The "Customer" / "Wholesaler" groups are kept: admins may have edited them.
  }
}
