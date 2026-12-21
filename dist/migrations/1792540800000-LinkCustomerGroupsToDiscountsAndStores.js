"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LinkCustomerGroupsToDiscountsAndStores1792540800000 = void 0;
// Product discounts and store account settings stored customer groups as plain
// names ("default" / "wholesaler", "Default"). They now reference the
// customer_groups table. Old names map to groups by name, ignoring case, and
// "default" (or an empty name) maps to the "Customer" group.
const groupName = (column) => `CASE WHEN LOWER(TRIM(${column})) IN ('', 'default') THEN 'customer' ELSE LOWER(TRIM(${column})) END`;
class LinkCustomerGroupsToDiscountsAndStores1792540800000 {
    constructor() {
        this.name = "LinkCustomerGroupsToDiscountsAndStores1792540800000";
    }
    up(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            // Default groups (skipped if one already exists with any letter case).
            for (const [name, description, sortOrder] of [
                ["Customer", "Default group for registered customers", 0],
                ["Wholesaler", "Default group for wholesale accounts", 1],
            ]) {
                yield queryRunner.query(`INSERT INTO "customer_groups" ("name", "description", "sortOrder")
         SELECT $1::varchar, $2::text, $3::integer
         WHERE NOT EXISTS (
           SELECT 1 FROM "customer_groups" WHERE LOWER("name") = LOWER($1::varchar)
         )`, [name, description, sortOrder]);
            }
            // Product discounts: "customerGroup" name -> "customerGroupId".
            yield queryRunner.query(`ALTER TABLE "product_discounts" ADD "customerGroupId" UUID NULL`);
            yield queryRunner.query(`UPDATE "product_discounts" d SET "customerGroupId" = (
         SELECT g."id" FROM "customer_groups" g
         WHERE LOWER(g."name") = ${groupName('d."customerGroup"')}
         LIMIT 1
       )`);
            const unmapped = yield queryRunner.query(`SELECT DISTINCT "customerGroup" FROM "product_discounts" WHERE "customerGroupId" IS NULL`);
            if (unmapped.length)
                throw new Error("Product discounts use customer groups that do not exist: " +
                    unmapped.map((row) => JSON.stringify(row.customerGroup)).join(", ") +
                    ". Create those groups (or fix the discounts) and run the migration again.");
            yield queryRunner.query(`ALTER TABLE "product_discounts" ALTER COLUMN "customerGroupId" SET NOT NULL`);
            yield queryRunner.query(`ALTER TABLE "product_discounts" ADD CONSTRAINT "FK_product_discounts_customerGroupId"
       FOREIGN KEY ("customerGroupId") REFERENCES "customer_groups"("id")
       ON DELETE RESTRICT`);
            yield queryRunner.query(`CREATE INDEX "IDX_product_discounts_customerGroupId" ON "product_discounts" ("customerGroupId")`);
            yield queryRunner.query(`ALTER TABLE "product_discounts" DROP COLUMN "customerGroup"`);
            // Stores: default group name -> "customerGroupId", offered group names ->
            // "store_customer_groups". The stores table predates migrations, so it is
            // only changed where it exists.
            if (!(yield queryRunner.hasTable("stores")))
                return;
            yield queryRunner.query(`ALTER TABLE "stores" ADD "customerGroupId" UUID NULL`);
            yield queryRunner.query(`ALTER TABLE "stores" ADD CONSTRAINT "FK_stores_customerGroupId"
       FOREIGN KEY ("customerGroupId") REFERENCES "customer_groups"("id")
       ON DELETE RESTRICT`);
            yield queryRunner.query(`CREATE INDEX "IDX_stores_customerGroupId" ON "stores" ("customerGroupId")`);
            yield queryRunner.query(`CREATE TABLE "store_customer_groups" (
         "storeId" UUID NOT NULL,
         "customerGroupId" UUID NOT NULL,
         CONSTRAINT "PK_store_customer_groups" PRIMARY KEY ("storeId", "customerGroupId"),
         CONSTRAINT "FK_store_customer_groups_storeId" FOREIGN KEY ("storeId")
           REFERENCES "stores"("id") ON DELETE CASCADE,
         CONSTRAINT "FK_store_customer_groups_customerGroupId" FOREIGN KEY ("customerGroupId")
           REFERENCES "customer_groups"("id") ON DELETE CASCADE
       )`);
            yield queryRunner.query(`CREATE INDEX "IDX_store_customer_groups_customerGroupId" ON "store_customer_groups" ("customerGroupId")`);
            // Default group: matched by name, else "Customer".
            const customerId = `(SELECT "id" FROM "customer_groups" WHERE LOWER("name") = 'customer' LIMIT 1)`;
            if (yield queryRunner.hasColumn("stores", "customerGroup")) {
                yield queryRunner.query(`UPDATE "stores" s SET "customerGroupId" = COALESCE(
           (SELECT g."id" FROM "customer_groups" g
            WHERE LOWER(g."name") = ${groupName('s."customerGroup"')} LIMIT 1),
           ${customerId}
         )`);
                yield queryRunner.query(`ALTER TABLE "stores" DROP COLUMN "customerGroup"`);
            }
            else {
                yield queryRunner.query(`UPDATE "stores" SET "customerGroupId" = ${customerId}`);
            }
            // Offered groups: names that match no group are dropped.
            if (yield queryRunner.hasColumn("stores", "customerGroups")) {
                yield queryRunner.query(`INSERT INTO "store_customer_groups" ("storeId", "customerGroupId")
         SELECT DISTINCT s."id", g."id"
         FROM "stores" s
         CROSS JOIN LATERAL UNNEST(s."customerGroups") AS old("name")
         JOIN "customer_groups" g ON LOWER(g."name") = ${groupName('old."name"')}
         ON CONFLICT DO NOTHING`);
                yield queryRunner.query(`ALTER TABLE "stores" DROP COLUMN "customerGroups"`);
            }
            // The default group is always one of the offered groups.
            yield queryRunner.query(`INSERT INTO "store_customer_groups" ("storeId", "customerGroupId")
       SELECT "id", "customerGroupId" FROM "stores" WHERE "customerGroupId" IS NOT NULL
       ON CONFLICT DO NOTHING`);
        });
    }
    down(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            if (yield queryRunner.hasTable("stores")) {
                yield queryRunner.query(`ALTER TABLE "stores" ADD "customerGroup" VARCHAR(150) NOT NULL DEFAULT 'Default'`);
                yield queryRunner.query(`ALTER TABLE "stores" ADD "customerGroups" TEXT[] NOT NULL DEFAULT ARRAY[]::text[]`);
                yield queryRunner.query(`UPDATE "stores" s SET "customerGroup" = COALESCE(
           (SELECT g."name" FROM "customer_groups" g WHERE g."id" = s."customerGroupId"),
           'Default'
         )`);
                yield queryRunner.query(`UPDATE "stores" s SET "customerGroups" = COALESCE(
           (SELECT ARRAY_AGG(g."name" ORDER BY g."sortOrder", g."name")
            FROM "store_customer_groups" sg
            JOIN "customer_groups" g ON g."id" = sg."customerGroupId"
            WHERE sg."storeId" = s."id"),
           ARRAY[]::text[]
         )`);
                yield queryRunner.query(`DROP TABLE "store_customer_groups"`);
                yield queryRunner.query(`DROP INDEX "IDX_stores_customerGroupId"`);
                yield queryRunner.query(`ALTER TABLE "stores" DROP CONSTRAINT "FK_stores_customerGroupId"`);
                yield queryRunner.query(`ALTER TABLE "stores" DROP COLUMN "customerGroupId"`);
            }
            // Discounts can only hold "default" / "wholesaler": the "Wholesaler" group
            // maps back to "wholesaler" and every other group to "default".
            yield queryRunner.query(`ALTER TABLE "product_discounts" ADD "customerGroup" VARCHAR(30) NULL`);
            yield queryRunner.query(`UPDATE "product_discounts" d SET "customerGroup" = CASE
         WHEN (SELECT LOWER(g."name") FROM "customer_groups" g WHERE g."id" = d."customerGroupId") = 'wholesaler'
         THEN 'wholesaler' ELSE 'default' END`);
            yield queryRunner.query(`ALTER TABLE "product_discounts" ALTER COLUMN "customerGroup" SET NOT NULL`);
            yield queryRunner.query(`DROP INDEX "IDX_product_discounts_customerGroupId"`);
            yield queryRunner.query(`ALTER TABLE "product_discounts" DROP CONSTRAINT "FK_product_discounts_customerGroupId"`);
            yield queryRunner.query(`ALTER TABLE "product_discounts" DROP COLUMN "customerGroupId"`);
            // The "Customer" / "Wholesaler" groups are kept: admins may have edited them.
        });
    }
}
exports.LinkCustomerGroupsToDiscountsAndStores1792540800000 = LinkCustomerGroupsToDiscountsAndStores1792540800000;
