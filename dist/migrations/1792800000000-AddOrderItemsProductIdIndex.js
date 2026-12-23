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
exports.AddOrderItemsProductIdIndex1792800000000 = void 0;
// Speeds up per-product order totals (the "best_selling" product sort) and
// other order_items lookups by product.
class AddOrderItemsProductIdIndex1792800000000 {
    constructor() {
        this.name = "AddOrderItemsProductIdIndex1792800000000";
    }
    up(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            yield queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_order_items_productId" ON "order_items" ("productId")`);
        });
    }
    down(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            yield queryRunner.query(`DROP INDEX IF EXISTS "IDX_order_items_productId"`);
        });
    }
}
exports.AddOrderItemsProductIdIndex1792800000000 = AddOrderItemsProductIdIndex1792800000000;
