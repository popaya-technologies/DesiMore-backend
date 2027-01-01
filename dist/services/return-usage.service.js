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
exports.returnUsageMessage = exports.countReturnsUsing = void 0;
const data_source_1 = require("../data-source");
const product_return_entity_1 = require("../entities/product-return.entity");
const countReturnsUsing = (field_1, name_1, ...args_1) => __awaiter(void 0, [field_1, name_1, ...args_1], void 0, function* (field, name, manager = data_source_1.AppDataSource.manager) {
    const query = manager
        .getRepository(product_return_entity_1.ProductReturn)
        .createQueryBuilder("productReturn")
        .where(`LOWER(TRIM(productReturn.${field})) = LOWER(TRIM(:name))`, { name });
    // Returns linked to an order keep a reason per item.
    if (field === "returnReason")
        query.orWhere(`EXISTS (SELECT 1 FROM "product_return_items" "item"
        WHERE "item"."productReturnId" = "productReturn"."id"
          AND LOWER(TRIM("item"."returnReason")) = LOWER(TRIM(:name)))`);
    return query.getCount();
});
exports.countReturnsUsing = countReturnsUsing;
const returnUsageMessage = (name, count) => `${name} is used by ${count} return${count === 1 ? "" : "s"} and cannot be deleted`;
exports.returnUsageMessage = returnUsageMessage;
