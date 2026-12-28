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
exports.AddReviewUserId1792972800000 = void 0;
// Records who wrote each review so authors can edit/delete their own.
// Existing reviews keep NULL and stay manageable by admins only.
class AddReviewUserId1792972800000 {
    constructor() {
        this.name = "AddReviewUserId1792972800000";
    }
    up(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            yield queryRunner.query(`ALTER TABLE "reviews" ADD "userId" uuid`);
            yield queryRunner.query(`ALTER TABLE "reviews" ADD CONSTRAINT "FK_reviews_userId" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL`);
            yield queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_reviews_userId" ON "reviews" ("userId")`);
        });
    }
    down(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            yield queryRunner.query(`DROP INDEX IF EXISTS "IDX_reviews_userId"`);
            yield queryRunner.query(`ALTER TABLE "reviews" DROP CONSTRAINT "FK_reviews_userId"`);
            yield queryRunner.query(`ALTER TABLE "reviews" DROP COLUMN "userId"`);
        });
    }
}
exports.AddReviewUserId1792972800000 = AddReviewUserId1792972800000;
