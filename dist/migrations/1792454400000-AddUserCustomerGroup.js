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
exports.AddUserCustomerGroup1792454400000 = void 0;
// Links each user to a customer group. New shoppers join "Customer",
// wholesalers join "Wholesaler"; existing users are backfilled by role.
class AddUserCustomerGroup1792454400000 {
    constructor() {
        this.name = "AddUserCustomerGroup1792454400000";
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
            yield queryRunner.query(`ALTER TABLE "users" ADD "customerGroupId" UUID NULL`);
            yield queryRunner.query(`ALTER TABLE "users" ADD CONSTRAINT "FK_users_customerGroupId"
       FOREIGN KEY ("customerGroupId") REFERENCES "customer_groups"("id")
       ON DELETE RESTRICT`);
            yield queryRunner.query(`CREATE INDEX "IDX_users_customerGroupId" ON "users" ("customerGroupId")`);
            yield queryRunner.query(`UPDATE "users" SET "customerGroupId" = (
         SELECT "id" FROM "customer_groups" WHERE LOWER("name") = 'wholesaler' LIMIT 1
       )
       WHERE "userRole" = 'wholesaler' AND "customerGroupId" IS NULL`);
            yield queryRunner.query(`UPDATE "users" SET "customerGroupId" = (
         SELECT "id" FROM "customer_groups" WHERE LOWER("name") = 'customer' LIMIT 1
       )
       WHERE "userRole" IN ('user', 'customer') AND "customerGroupId" IS NULL`);
        });
    }
    down(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            yield queryRunner.query(`DROP INDEX "IDX_users_customerGroupId"`);
            yield queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "FK_users_customerGroupId"`);
            yield queryRunner.query(`ALTER TABLE "users" DROP COLUMN "customerGroupId"`);
            // The "Customer" / "Wholesaler" groups are kept: admins may have edited them.
        });
    }
}
exports.AddUserCustomerGroup1792454400000 = AddUserCustomerGroup1792454400000;
