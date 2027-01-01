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
exports.addCartItem = exports.assertCartValid = exports.assertItemValid = exports.cartProblemMessages = exports.repriceCart = exports.returnItemsToCart = exports.loadCart = exports.calculateCart = exports.cartSummary = exports.cartRelations = void 0;
const data_source_1 = require("../data-source");
const cart_entity_1 = require("../entities/cart.entity");
const cart_item_entity_1 = require("../entities/cart-item.entity");
const product_entity_1 = require("../entities/product.entity");
const user_entity_1 = require("../entities/user.entity");
const api_error_1 = require("../utils/api-error");
const product_pricing_service_1 = require("./product-pricing.service");
exports.cartRelations = [
    "items",
    "items.product",
    "items.product.options",
    "items.product.discounts",
    "items.product.categories",
];
const cartSummary = (cart) => (Object.assign(Object.assign({}, cart), { wholesaleSummary: {
        subtotal: Number(cart.wholesaleSubtotal),
        discount: Number(cart.wholesaleDiscount),
        shipping: Number(cart.wholesaleShipping),
        tax: 0,
        total: Number(cart.wholesaleTotal),
    } }));
exports.cartSummary = cartSummary;
// wholesaleGroupId: customer group whose discounts apply to the wholesale summary.
const calculateCart = (cart, wholesaleGroupId) => {
    cart.calculateTotal();
    cart.wholesaleSubtotal = (0, product_pricing_service_1.roundMoney)(cart.items.reduce((sum, item) => sum +
        (!(0, product_pricing_service_1.isSoldWholesale)(item.product)
            ? 0
            : (0, product_pricing_service_1.effectivePrice)(item.product, item.quantity, true, wholesaleGroupId) +
                (item.selectedOptions || []).reduce((n, o) => n + Number(o.priceAdjustment || 0), 0)) *
            item.quantity, 0));
    cart.wholesaleDiscount = (0, product_pricing_service_1.roundMoney)(cart.wholesaleSubtotal * 0.02);
    const discounted = Math.max(0, cart.wholesaleSubtotal - cart.wholesaleDiscount);
    cart.wholesaleShipping = cart.items.some((i) => { var _a; return ((_a = i.product) === null || _a === void 0 ? void 0 : _a.wholesaleRequiresShipping) !== false; })
        ? (0, product_pricing_service_1.freight)(discounted)
        : 0;
    cart.wholesaleTotal = (0, product_pricing_service_1.roundMoney)(discounted + cart.wholesaleShipping);
};
exports.calculateCart = calculateCart;
const loadCart = (manager_1, userId_1, type_1, ...args_1) => __awaiter(void 0, [manager_1, userId_1, type_1, ...args_1], void 0, function* (manager, userId, type, create = true) {
    // Serializes cart creation and mutations for a user.
    yield manager
        .getRepository(user_entity_1.User)
        .findOneOrFail({
        where: { id: userId },
        lock: { mode: "pessimistic_write" },
    });
    const repo = manager.getRepository(cart_entity_1.Cart);
    let cart = yield repo.findOne({
        where: { userId, type },
        relations: exports.cartRelations,
    });
    if (!cart && create)
        cart = yield repo.save(repo.create({ userId, type, items: [] }));
    if (!cart)
        throw new api_error_1.ApiError(404, "Cart not found");
    return cart;
});
exports.loadCart = loadCart;
// Puts the items of an order that was not placed back in the cart they came from.
// Items the customer has added again since then are left as they are.
const returnItemsToCart = (manager, userId, items, cartId) => __awaiter(void 0, void 0, void 0, function* () {
    const repo = manager.getRepository(cart_entity_1.Cart);
    const find = (id) => repo.findOne({ where: { id, userId }, relations: exports.cartRelations });
    let cart = (cartId && (yield find(cartId))) ||
        (yield (0, exports.loadCart)(manager, userId, cart_entity_1.CartType.REGULAR));
    const key = (item) => item.productId + (0, product_pricing_service_1.selectionKey)(item.selectedOptions);
    const present = new Set(cart.items.map(key));
    const itemRepository = manager.getRepository(cart_item_entity_1.CartItem);
    yield itemRepository.save(items
        .filter((item) => !present.has(key(item)))
        .map(({ productId, quantity, price, selectedOptions }) => itemRepository.create({
        cartId: cart.id,
        productId,
        quantity,
        price,
        selectedOptions,
    })));
    cart = yield find(cart.id);
    cart.calculateTotal();
    yield repo.save(cart);
});
exports.returnItemsToCart = returnItemsToCart;
// Reprices every item that can be bought and returns the problems of the others,
// which keep their last price. One bad item does not affect the rest.
const repriceCart = (cart, pricing) => {
    const problems = [];
    const totals = new Map();
    const optionTotals = new Map();
    for (const item of cart.items) {
        totals.set(item.productId, (totals.get(item.productId) || 0) + item.quantity);
        for (const selection of item.selectedOptions || [])
            for (const id of selection.valueIds || [])
                optionTotals.set(id, (optionTotals.get(id) || 0) + item.quantity);
    }
    for (const item of cart.items) {
        try {
            const result = (0, product_pricing_service_1.quoteProduct)(item.product, item.quantity, item.selectedOptions || [], pricing.wholesale, pricing.customerGroupId, pricing.allowOutOfStockCheckout);
            if (!pricing.allowOutOfStockCheckout) {
                if (item.product.subtractStock !== false &&
                    totals.get(item.productId) > Number(item.product.quantity))
                    throw new api_error_1.ApiError(400, "Combined cart quantity exceeds stock");
                for (const option of item.product.options || [])
                    for (const value of option.values)
                        if (value.subtractStock &&
                            (optionTotals.get(value.id) || 0) > value.quantity)
                            throw new api_error_1.ApiError(400, "Combined option quantity exceeds stock");
            }
            item.price = result.price;
            item.selectedOptions = result.selectedOptions;
        }
        catch (error) {
            if (!(error instanceof api_error_1.ApiError))
                throw error;
            problems.push({ item, message: error.message });
        }
    }
    (0, exports.calculateCart)(cart, pricing.wholesaleGroupId);
    if ([cart.total, cart.wholesaleTotal].some((value) => !Number.isFinite(Number(value)) || Number(value) > 99999999.99))
        problems.push({
            item: null,
            message: "Cart total exceeds the supported limit",
        });
    return problems;
};
exports.repriceCart = repriceCart;
// Problems as text that names the product, for responses about the whole cart.
const cartProblemMessages = (problems) => [
    ...new Set(problems.map(({ item, message }) => { var _a, _b; return item ? ((_b = (_a = item.product) === null || _a === void 0 ? void 0 : _a.title) !== null && _b !== void 0 ? _b : "Deleted product") + ": " + message : message; })),
];
exports.cartProblemMessages = cartProblemMessages;
// Adding or updating an item fails only for that item or for the cart total.
const assertItemValid = (problems, item) => {
    const problem = problems.find((p) => p.item === item || p.item === null);
    if (problem)
        throw new api_error_1.ApiError(400, problem.message);
};
exports.assertItemValid = assertItemValid;
// Checkout needs every item to be valid.
const assertCartValid = (problems) => {
    if (!problems.length)
        return;
    const messages = (0, exports.cartProblemMessages)(problems);
    throw new api_error_1.ApiError(400, messages.join("; "), messages);
};
exports.assertCartValid = assertCartValid;
const addCartItem = (user_1, productId_1, quantity_1, ...args_1) => __awaiter(void 0, [user_1, productId_1, quantity_1, ...args_1], void 0, function* (user, productId, quantity, selectedOptions = [], buyNow = false) {
    return data_source_1.AppDataSource.transaction((manager) => __awaiter(void 0, void 0, void 0, function* () {
        const cart = yield (0, exports.loadCart)(manager, user.id, buyNow ? cart_entity_1.CartType.BUY_NOW : cart_entity_1.CartType.REGULAR);
        const product = yield manager
            .getRepository(product_entity_1.Product)
            .findOne({
            where: { id: productId },
            relations: ["options", "discounts"],
        });
        if (!product)
            throw new api_error_1.ApiError(404, "Product not found");
        if (buyNow) {
            yield manager.getRepository(cart_item_entity_1.CartItem).delete({ cartId: cart.id });
            cart.items = [];
        }
        let item = cart.items.find((i) => i.productId === productId &&
            (0, product_pricing_service_1.selectionKey)(i.selectedOptions) === (0, product_pricing_service_1.selectionKey)(selectedOptions));
        if (item)
            item.quantity += quantity;
        else {
            item = manager.getRepository(cart_item_entity_1.CartItem).create({
                cartId: cart.id,
                productId,
                product,
                quantity,
                selectedOptions,
            });
            cart.items.push(item);
        }
        (0, exports.assertItemValid)((0, exports.repriceCart)(cart, yield (0, product_pricing_service_1.pricingContextFor)(manager, user)), item);
        yield manager.getRepository(cart_entity_1.Cart).save(cart);
        return (0, exports.cartSummary)(cart);
    }));
});
exports.addCartItem = addCartItem;
