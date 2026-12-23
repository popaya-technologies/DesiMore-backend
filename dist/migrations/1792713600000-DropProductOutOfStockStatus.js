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
exports.DropProductOutOfStockStatus1792713600000 = void 0;
// products.outOfStockStatus was a legacy copy of the product's stock status.
// The stock status table ("stockStatusId") is now the only source.
class DropProductOutOfStockStatus1792713600000 {
    constructor() {
        this.name = "DropProductOutOfStockStatus1792713600000";
    }
    up(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            yield queryRunner.query(`ALTER TABLE "products" DROP COLUMN IF EXISTS "outOfStockStatus"`);
        });
    }
    down(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            yield queryRunner.query(`ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "outOfStockStatus" varchar(30) NOT NULL DEFAULT 'out_of_stock'`);
        });
    }
}
exports.DropProductOutOfStockStatus1792713600000 = DropProductOutOfStockStatus1792713600000;
