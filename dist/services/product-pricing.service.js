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
exports.selectionKey = exports.quoteProduct = exports.effectivePrice = exports.retailPrice = exports.freight = exports.roundWeight = exports.roundMoney = exports.pricingContextFor = exports.resolvePricingContext = exports.loadStoreStockSettings = exports.computeInStock = exports.isSoldWholesale = exports.isWholesaler = void 0;
const store_entity_1 = require("../entities/store.entity");
const api_error_1 = require("../utils/api-error");
const class_validator_1 = require("class-validator");
const customer_group_service_1 = require("./customer-group.service");
// The account's role decides the wholesale channel (wholesale price, stock, minimums).
const isWholesaler = (user) => {
    var _a;
    return (user === null || user === void 0 ? void 0 : user.userRole) === "wholesaler" ||
        ((_a = user === null || user === void 0 ? void 0 : user.roles) === null || _a === void 0 ? void 0 : _a.some((r) => r.name === "wholesaler"));
};
exports.isWholesaler = isWholesaler;
// A product is sold wholesale only when it has a wholesale price above 0.
const isSoldWholesale = (product) => Number(product === null || product === void 0 ? void 0 : product.wholesalePrice) > 0;
exports.isSoldWholesale = isSoldWholesale;
// A product whose stock is not tracked (subtractStock off) is always in stock.
const computeInStock = (product) => product.subtractStock === false || Number(product.quantity) > 0;
exports.computeInStock = computeInStock;
// The main (first created) store's stock options.
const loadStoreStockSettings = (manager) => __awaiter(void 0, void 0, void 0, function* () {
    const [store] = yield manager.getRepository(store_entity_1.Store).find({
        select: ["id", "displayStock", "stockCheckout"],
        order: { createdAt: "ASC" },
        take: 1,
    });
    return {
        displayStock: (store === null || store === void 0 ? void 0 : store.displayStock) === true,
        stockCheckout: (store === null || store === void 0 ? void 0 : store.stockCheckout) === true,
    };
});
exports.loadStoreStockSettings = loadStoreStockSettings;
// Uses the account's own group; an account without one falls back to the
// default "Customer" / "Wholesaler" group for its channel.
const resolvePricingContext = (manager, customerGroupId, wholesale) => __awaiter(void 0, void 0, void 0, function* () {
    const ownGroupId = customerGroupId !== null && customerGroupId !== void 0 ? customerGroupId : (yield (0, customer_group_service_1.findDefaultCustomerGroupId)(wholesale ? "wholesaler" : "customer", manager));
    return {
        wholesale,
        customerGroupId: ownGroupId,
        wholesaleGroupId: wholesale
            ? ownGroupId
            : yield (0, customer_group_service_1.findDefaultCustomerGroupId)("wholesaler", manager),
        allowOutOfStockCheckout: wholesale || (yield (0, exports.loadStoreStockSettings)(manager)).stockCheckout,
    };
});
exports.resolvePricingContext = resolvePricingContext;
// Pricing context for an authenticated request's user.
const pricingContextFor = (manager, user) => (0, exports.resolvePricingContext)(manager, user === null || user === void 0 ? void 0 : user.customerGroupId, (0, exports.isWholesaler)(user));
exports.pricingContextFor = pricingContextFor;
const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
exports.roundMoney = roundMoney;
// Weights keep up to 3 decimals.
const roundWeight = (value) => Math.round((value + Number.EPSILON) * 1000) / 1000;
exports.roundWeight = roundWeight;
const freight = (value) => value >= 3500
    ? 0
    : value >= 3000
        ? 75
        : value >= 2500
            ? 95
            : value >= 1500
                ? 125
                : value >= 1200
                    ? 150
                    : value > 0
                        ? 199
                        : 0;
exports.freight = freight;
// Retail price without customer group discounts. An empty discounted price
// means the product has no discount; 0 means it is free.
const retailPrice = (product) => product.discountPrice === null || product.discountPrice === undefined
    ? product.price
    : product.discountPrice;
exports.retailPrice = retailPrice;
const effectivePrice = (product, quantity, wholesale = false, customerGroupId = null, today = new Date().toISOString().slice(0, 10)) => {
    const rules = (product.discounts || []).filter((d) => customerGroupId !== null &&
        d.customerGroupId === customerGroupId &&
        quantity >= d.quantity &&
        (!d.dateStart || d.dateStart <= today) &&
        (!d.dateEnd || d.dateEnd >= today));
    // Largest applicable quantity break, then lowest priority number, then lowest price.
    rules.sort((a, b) => b.quantity - a.quantity ||
        a.priority - b.priority ||
        Number(a.price) - Number(b.price));
    const price = rules.length
        ? Number(rules[0].price)
        : Number(wholesale
            ? product.wholesalePrice
            : (0, exports.retailPrice)(product));
    if (wholesale && !(0, exports.isSoldWholesale)(product))
        throw new api_error_1.ApiError(400, "Product is not available for wholesale");
    if (!Number.isFinite(price) || price < 0)
        throw new api_error_1.ApiError(400, "Invalid product price");
    return price;
};
exports.effectivePrice = effectivePrice;
const quoteProduct = (product, quantity, selected = [], wholesale = false, customerGroupId = null, allowOutOfStock = false) => {
    var _a, _b;
    const today = new Date().toISOString().slice(0, 10);
    if (!product || !product.isActive)
        throw new api_error_1.ApiError(400, "Product is unavailable");
    const date = wholesale
        ? product.wholesaleDateAvailable
        : product.dateAvailable;
    if (date && date > today)
        throw new api_error_1.ApiError(400, "Product is not available yet");
    const minimum = (_a = (wholesale ? product.wholesaleMinimumQuantity : product.minimumQuantity)) !== null && _a !== void 0 ? _a : 1;
    if (!Number.isInteger(quantity) || quantity < minimum)
        throw new api_error_1.ApiError(400, "Minimum quantity is " + minimum);
    if (!allowOutOfStock) {
        if (!(0, exports.computeInStock)(product))
            throw new api_error_1.ApiError(400, "Product is out of stock");
        const available = Number(product.quantity);
        if (product.subtractStock !== false &&
            (!Number.isFinite(available) || quantity > available))
            throw new api_error_1.ApiError(400, "Insufficient stock");
    }
    const options = product.options || [];
    if (new Set(selected.map((s) => s.optionId)).size !== selected.length)
        throw new api_error_1.ApiError(400, "Duplicate option selection");
    if (selected.some((s) => !options.some((o) => o.id === s.optionId)))
        throw new api_error_1.ApiError(400, "Unknown product option");
    let adjustment = 0, weight = 0;
    const snapshot = [];
    for (const option of options) {
        const selection = selected.find((s) => s.optionId === option.id);
        const choice = ["checkbox", "select", "radio"].includes(option.type);
        const ids = (selection === null || selection === void 0 ? void 0 : selection.valueIds) || [];
        const text = (_b = selection === null || selection === void 0 ? void 0 : selection.text) === null || _b === void 0 ? void 0 : _b.trim();
        if (choice && text)
            throw new api_error_1.ApiError(400, "Choice option cannot contain text");
        if (!choice && ids.length)
            throw new api_error_1.ApiError(400, "Text option cannot contain value IDs");
        if (option.required && (choice ? !ids.length : !text))
            throw new api_error_1.ApiError(400, "Required option: " + option.name);
        if (!selection || (choice ? !ids.length : !text))
            continue;
        if (new Set(ids).size !== ids.length ||
            (option.type !== "checkbox" && ids.length > 1))
            throw new api_error_1.ApiError(400, "Invalid option selection");
        if (!choice && ["date", "time", "datetime"].includes(option.type)) {
            const valid = option.type === "time"
                ? /^([01]\d|2[0-3]):[0-5]\d$/.test(text)
                : option.type === "date"
                    ? /^\d{4}-\d{2}-\d{2}$/.test(text) &&
                        (0, class_validator_1.isISO8601)(text, { strict: true })
                    : (0, class_validator_1.isISO8601)(text, { strict: true });
            if (!valid)
                throw new api_error_1.ApiError(400, "Invalid date/time option");
        }
        let priceDelta = 0, weightDelta = 0;
        const values = ids.map((id) => {
            const value = option.values.find((v) => v.id === id);
            if (!value)
                throw new api_error_1.ApiError(400, "Unknown option value");
            if (!allowOutOfStock && value.subtractStock && quantity > value.quantity)
                throw new api_error_1.ApiError(400, "Insufficient option stock");
            priceDelta += (value.pricePrefix === "-" ? -1 : 1) * Number(value.price);
            weightDelta +=
                (value.weightPrefix === "-" ? -1 : 1) * Number(value.weight);
            return value.value;
        });
        adjustment += priceDelta;
        weight += weightDelta;
        snapshot.push(Object.assign(Object.assign({ optionId: option.id, name: option.name }, (choice ? { valueIds: ids, values } : { text })), { priceAdjustment: (0, exports.roundMoney)(priceDelta), weightAdjustment: (0, exports.roundWeight)(weightDelta) }));
    }
    const price = (0, exports.roundMoney)((0, exports.effectivePrice)(product, quantity, wholesale, customerGroupId) + adjustment);
    if (price < 0)
        throw new api_error_1.ApiError(400, "Option adjustments produce a negative price");
    return {
        price,
        selectedOptions: snapshot,
        weight: (0, exports.roundWeight)(Number(wholesale ? product.wholesaleWeight || 0 : product.weight || 0) +
            weight),
        requiresShipping: wholesale
            ? product.wholesaleRequiresShipping !== false
            : product.requiresShipping !== false,
    };
};
exports.quoteProduct = quoteProduct;
const selectionKey = (selections = []) => JSON.stringify(selections
    .map((s) => {
    var _a;
    return ({
        optionId: s.optionId,
        valueIds: [...(s.valueIds || [])].sort(),
        text: ((_a = s.text) === null || _a === void 0 ? void 0 : _a.trim()) || "",
    });
})
    .sort((a, b) => a.optionId.localeCompare(b.optionId)));
exports.selectionKey = selectionKey;
