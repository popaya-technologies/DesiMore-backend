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
exports.RecalculateProductInStock1792886400000 = void 0;
// Recalculates products."inStock" with the rule used by computeInStock():
// a product is in stock when its stock is not tracked ("subtractStock" off)
// or its retail quantity is above 0. Products with quantity 0 (or a
// non-numeric quantity) and stock tracking on become out of stock.
class RecalculateProductInStock1792886400000 {
    constructor() {
        this.name = "RecalculateProductInStock1792886400000";
    }
    up(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            // CASE keeps the numeric cast from running on non-numeric quantities.
            yield queryRunner.query(`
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
        });
    }
    down() {
        return __awaiter(this, void 0, void 0, function* () {
            // Data-only fix: the previous "inStock" values are not kept, so there is
            // nothing to restore.
        });
    }
}
exports.RecalculateProductInStock1792886400000 = RecalculateProductInStock1792886400000;
