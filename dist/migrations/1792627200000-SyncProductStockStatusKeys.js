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
exports.SyncProductStockStatusKeys1792627200000 = void 0;
// products.outOfStockStatus is a legacy copy of the product's stock status,
// kept as a key of its name ("In Stock" -> "in_stock"). It could drift from
// "stockStatusId"; recompute it the way the product service now writes it.
class SyncProductStockStatusKeys1792627200000 {
    constructor() {
        this.name = "SyncProductStockStatusKeys1792627200000";
    }
    up(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            // Stock statuses predate migrations; skip databases without them.
            if (!(yield queryRunner.hasTable("stock_statuses")) ||
                !(yield queryRunner.hasColumn("products", "stockStatusId")))
                return;
            yield queryRunner.query(`UPDATE "products" p SET "outOfStockStatus" = COALESCE(
         NULLIF(LEFT(TRIM(BOTH '_' FROM REGEXP_REPLACE(LOWER(TRIM(s."name")), '[^a-z0-9]+', '_', 'g')), 30), ''),
         'out_of_stock'
       )
       FROM "stock_statuses" s
       WHERE s."id" = p."stockStatusId"`);
        });
    }
    down() {
        return __awaiter(this, void 0, void 0, function* () {
            // Data only: the previous values were out of date and are not restored.
        });
    }
}
exports.SyncProductStockStatusKeys1792627200000 = SyncProductStockStatusKeys1792627200000;
