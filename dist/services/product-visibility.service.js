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
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.wishlistForShopper = exports.cartForShopper = exports.rowsForShopper = exports.productsForShopper = void 0;
const data_source_1 = require("../data-source");
const customer_group_service_1 = require("./customer-group.service");
const product_pricing_service_1 = require("./product-pricing.service");
// Products as a shopper or guest may see them: wholesale fields only for
// wholesalers, and only the discounts of the viewer's own customer group.
// Wholesalers get no stock amounts: an admin checks stock when approving.
// Returns copies, so entities that are still being saved are not changed.
const productsForShopper = (user, products) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const wholesaler = (0, product_pricing_service_1.isWholesaler)(user);
    const groupId = products.some((product) => { var _a; return (_a = product === null || product === void 0 ? void 0 : product.discounts) === null || _a === void 0 ? void 0 : _a.length; })
        ? ((_a = user === null || user === void 0 ? void 0 : user.customerGroupId) !== null && _a !== void 0 ? _a : (yield (0, customer_group_service_1.findDefaultCustomerGroupId)(wholesaler ? "wholesaler" : "customer", data_source_1.AppDataSource.manager)))
        : null;
    return products.map((product) => {
        if (!product)
            return product;
        const visible = wholesaler
            ? withoutStockFields(product)
            : withoutWholesaleFields(product);
        if (visible.discounts)
            visible.discounts = visible.discounts.filter((discount) => discount.customerGroupId === groupId);
        return visible;
    });
});
exports.productsForShopper = productsForShopper;
const withoutStockFields = (_a) => {
    var { quantity, wholesaleQuantity, stockStatus, stockStatusId } = _a, product = __rest(_a, ["quantity", "wholesaleQuantity", "stockStatus", "stockStatusId"]);
    return (Object.assign(Object.assign(Object.assign({}, product), { inStock: (0, product_pricing_service_1.isSoldWholesale)(product) }), (product.options
        ? {
            options: product.options.map((option) => (Object.assign(Object.assign({}, option), { values: option.values.map((_a) => {
                    var { quantity, subtractStock } = _a, value = __rest(_a, ["quantity", "subtractStock"]);
                    return value;
                }) }))),
        }
        : {})));
};
const withoutWholesaleFields = (source) => Object.fromEntries(Object.entries(source).filter(([key]) => !key.startsWith("wholesale")));
// Copies rows that carry a `product` (cart items, wishlist items, reviews).
const rowsForShopper = (user, rows) => __awaiter(void 0, void 0, void 0, function* () {
    const products = yield (0, exports.productsForShopper)(user, rows.map((row) => row.product));
    return rows.map((row, index) => row.product ? Object.assign(Object.assign({}, row), { product: products[index] }) : Object.assign({}, row));
});
exports.rowsForShopper = rowsForShopper;
// The wholesale totals would reveal the wholesale price, so they go too.
const cartForShopper = (user, cart) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    return (Object.assign(Object.assign({}, ((0, product_pricing_service_1.isWholesaler)(user) ? cart : withoutWholesaleFields(cart))), { items: yield (0, exports.rowsForShopper)(user, (_a = cart.items) !== null && _a !== void 0 ? _a : []) }));
});
exports.cartForShopper = cartForShopper;
const wishlistForShopper = (user, wishlist) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    return (Object.assign(Object.assign({}, wishlist), { items: yield (0, exports.rowsForShopper)(user, (_a = wishlist.items) !== null && _a !== void 0 ? _a : []) }));
});
exports.wishlistForShopper = wishlistForShopper;
