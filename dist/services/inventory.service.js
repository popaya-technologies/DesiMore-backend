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
exports.releaseInventory = exports.reserveWholesaleStock = exports.wholesaleStockLines = exports.reserveCartInventory = void 0;
const product_entity_1 = require("../entities/product.entity");
const product_option_entity_1 = require("../entities/product-option.entity");
const cart_service_1 = require("./cart.service");
const product_pricing_service_1 = require("./product-pricing.service");
const api_error_1 = require("../utils/api-error");
// Locks live products, in id order so concurrent requests cannot deadlock, and
// loads their options. Deleted products are left out.
const lockProducts = (manager, productIds) => __awaiter(void 0, void 0, void 0, function* () {
    const products = new Map();
    for (const id of [...new Set(productIds)].sort()) {
        const product = yield manager
            .getRepository(product_entity_1.Product)
            .findOne({ where: { id }, lock: { mode: "pessimistic_write" } });
        if (!product)
            continue;
        product.options = yield manager
            .getRepository(product_option_entity_1.ProductOption)
            .findBy({ productId: id });
        products.set(id, product);
    }
    return products;
});
const saveStock = (manager, products) => __awaiter(void 0, void 0, void 0, function* () {
    for (const product of products) {
        yield manager.getRepository(product_entity_1.Product).save(product);
        if (product.options.length)
            yield manager.getRepository(product_option_entity_1.ProductOption).save(product.options);
    }
});
// Takes the selected option values out of stock and returns the ids deducted.
const deductOptions = (product, selections, quantity) => {
    const deducted = [];
    for (const selection of selections || []) {
        const option = product.options.find((o) => o.id === selection.optionId);
        for (const id of selection.valueIds || []) {
            const value = option === null || option === void 0 ? void 0 : option.values.find((v) => v.id === id);
            if (value === null || value === void 0 ? void 0 : value.subtractStock) {
                value.quantity -= quantity;
                deducted.push(id);
            }
        }
    }
    return deducted;
};
// Validates a retail cart and takes its items out of stock.
const reserveCartInventory = (manager, cart, pricing) => __awaiter(void 0, void 0, void 0, function* () {
    const products = yield lockProducts(manager, cart.items.map((i) => i.productId));
    for (const [id, product] of products) {
        const load = (relation) => manager
            .getRepository(product_entity_1.Product)
            .createQueryBuilder("product")
            .relation(product_entity_1.Product, relation)
            .of(id)
            .loadMany();
        product.discounts = yield load("discounts");
        // Checkout checks coupons limited to categories against these.
        product.categories = yield load("categories");
    }
    for (const item of cart.items) {
        item.product = products.get(item.productId);
        if (!item.product)
            throw new api_error_1.ApiError(400, "Product no longer exists");
    }
    (0, cart_service_1.assertCartValid)((0, cart_service_1.repriceCart)(cart, pricing));
    const reservations = [];
    for (const item of cart.items) {
        const product = item.product;
        const productDeducted = product.subtractStock !== false;
        if (productDeducted) {
            product.quantity = String(Number(product.quantity) - item.quantity);
            product.inStock = (0, product_pricing_service_1.computeInStock)(product);
        }
        reservations.push({
            productId: product.id,
            quantity: item.quantity,
            wholesale: false,
            productDeducted,
            optionValueIds: deductOptions(product, item.selectedOptions, item.quantity),
        });
    }
    yield saveStock(manager, products.values());
    return reservations;
});
exports.reserveCartInventory = reserveCartInventory;
// Adds up the boxes of all items per product and per option value.
const wholesaleStockLines = (items, products) => {
    var _a;
    const lines = new Map();
    const need = (key, boxes, line) => {
        var _a;
        const current = (_a = lines.get(key)) !== null && _a !== void 0 ? _a : Object.assign(Object.assign({}, line), { needed: 0, short: 0 });
        current.needed += boxes;
        current.short = Math.max(0, current.needed - current.available);
        lines.set(key, current);
    };
    for (const item of items) {
        const product = products.get(item.productId);
        const common = {
            productId: item.productId,
            productName: item.productName,
            deleted: !product,
        };
        need(item.productId, item.requestedBoxes, Object.assign(Object.assign({}, common), { option: null, available: (_a = product === null || product === void 0 ? void 0 : product.wholesaleQuantity) !== null && _a !== void 0 ? _a : 0 }));
        for (const selection of item.selectedOptions || []) {
            const option = product === null || product === void 0 ? void 0 : product.options.find((o) => o.id === selection.optionId);
            for (const id of selection.valueIds || []) {
                const value = option === null || option === void 0 ? void 0 : option.values.find((v) => v.id === id);
                if (value === null || value === void 0 ? void 0 : value.subtractStock)
                    need(item.productId + ":" + id, item.requestedBoxes, Object.assign(Object.assign({}, common), { option: {
                            id: option.id,
                            name: option.name,
                            valueId: id,
                            value: value.value,
                        }, available: value.quantity }));
            }
        }
    }
    return [...lines.values()];
};
exports.wholesaleStockLines = wholesaleStockLines;
// Takes the boxes of a wholesale request out of stock when it is approved. If
// there are not enough, it fails with the shortages, or first adds exactly the
// missing boxes when incrementStock is set.
const reserveWholesaleStock = (manager, items, incrementStock) => __awaiter(void 0, void 0, void 0, function* () {
    const products = yield lockProducts(manager, items.map((item) => item.productId));
    const stock = (0, exports.wholesaleStockLines)(items, products);
    if (stock.some((line) => line.deleted))
        throw new api_error_1.ApiError(409, "A product in this request was deleted. The request can only be rejected.", { code: "PRODUCT_DELETED", stock });
    const shortages = stock.filter((line) => line.short > 0);
    if (shortages.length && !incrementStock)
        throw new api_error_1.ApiError(409, "Not enough wholesale stock to approve", {
            code: "INSUFFICIENT_STOCK",
            stock,
        });
    for (const line of shortages) {
        const product = products.get(line.productId);
        if (!line.option)
            product.wholesaleQuantity += line.short;
        else
            product.options
                .find((o) => o.id === line.option.id)
                .values.find((v) => v.id === line.option.valueId).quantity +=
                line.short;
    }
    const reservations = items.map((item) => {
        const product = products.get(item.productId);
        product.wholesaleQuantity -= item.requestedBoxes;
        return {
            productId: product.id,
            quantity: item.requestedBoxes,
            wholesale: true,
            productDeducted: true,
            optionValueIds: deductOptions(product, item.selectedOptions, item.requestedBoxes),
        };
    });
    yield saveStock(manager, products.values());
    return reservations;
});
exports.reserveWholesaleStock = reserveWholesaleStock;
const releaseInventory = (manager, reservations) => __awaiter(void 0, void 0, void 0, function* () {
    for (const id of [...new Set(reservations.map((r) => r.productId))].sort()) {
        const product = yield manager
            .getRepository(product_entity_1.Product)
            .findOne({ where: { id }, lock: { mode: "pessimistic_write" } });
        if (!product)
            continue;
        const options = yield manager
            .getRepository(product_option_entity_1.ProductOption)
            .findBy({ productId: id });
        for (const row of reservations.filter((r) => r.productId === id)) {
            if (row.productDeducted) {
                if (row.wholesale)
                    product.wholesaleQuantity += row.quantity;
                else {
                    product.quantity = String(Number(product.quantity) + row.quantity);
                    product.inStock = (0, product_pricing_service_1.computeInStock)(product);
                }
            }
            for (const option of options)
                for (const value of option.values)
                    if (row.optionValueIds.includes(value.id))
                        value.quantity += row.quantity;
        }
        yield manager.getRepository(product_entity_1.Product).save(product);
        if (options.length)
            yield manager.getRepository(product_option_entity_1.ProductOption).save(options);
    }
});
exports.releaseInventory = releaseInventory;
