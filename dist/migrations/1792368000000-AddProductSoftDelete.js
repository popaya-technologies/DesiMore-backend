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
exports.AddProductSoftDelete1792368000000 = void 0;
class AddProductSoftDelete1792368000000 {
    constructor() {
        this.name = "AddProductSoftDelete1792368000000";
    }
    up(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            yield queryRunner.query(`ALTER TABLE "products" ADD "deletedAt" TIMESTAMP NULL`);
            yield queryRunner.query(`CREATE INDEX "IDX_products_deletedAt" ON "products" ("deletedAt")`);
        });
    }
    down(queryRunner) {
        return __awaiter(this, void 0, void 0, function* () {
            yield queryRunner.query(`DROP INDEX "IDX_products_deletedAt"`);
            yield queryRunner.query(`ALTER TABLE "products" DROP COLUMN "deletedAt"`);
        });
    }
}
exports.AddProductSoftDelete1792368000000 = AddProductSoftDelete1792368000000;
