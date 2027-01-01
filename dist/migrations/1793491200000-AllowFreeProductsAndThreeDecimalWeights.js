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
exports.AllowFreeProductsAndThreeDecimalWeights1793491200000 = void 0;
// A "discountPrice" of 0 used to mean "no discount" and now means "free", so
// existing zeros become NULL to keep those products at their regular price.
// Weights get a third decimal.
class AllowFreeProductsAndThreeDecimalWeights1793491200000 {
    constructor() {
        this.name = "AllowFreeProductsAndThreeDecimalWeights1793491200000";
    }
    up(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            yield queryRunner.query(`UPDATE "products" SET "discountPrice" = NULL WHERE "discountPrice" = 0`);
            yield queryRunner.query(`ALTER TABLE "products"
        ALTER COLUMN "weight" TYPE numeric(11,3),
        ALTER COLUMN "wholesaleWeight" TYPE numeric(11,3)`);
        });
    }
    // Rounds weights back to 2 decimals. The old zero discounts are not restored:
    // NULL means the same to the earlier version.
    down(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            yield queryRunner.query(`ALTER TABLE "products"
        ALTER COLUMN "weight" TYPE numeric(10,2),
        ALTER COLUMN "wholesaleWeight" TYPE numeric(10,2)`);
        });
    }
}
exports.AllowFreeProductsAndThreeDecimalWeights1793491200000 = AllowFreeProductsAndThreeDecimalWeights1793491200000;
