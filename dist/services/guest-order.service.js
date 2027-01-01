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
exports.createGuestOrder = void 0;
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const data_source_1 = require("../data-source");
const guest_order_dto_1 = require("../dto/guest-order.dto");
const cancelled_order_entity_1 = require("../entities/cancelled-order.entity");
const cart_entity_1 = require("../entities/cart.entity");
const cart_item_entity_1 = require("../entities/cart-item.entity");
const order_item_entity_1 = require("../entities/order-item.entity");
const order_status_entity_1 = require("../entities/order-status.entity");
const order_entity_1 = require("../entities/order.entity");
const api_error_1 = require("../utils/api-error");
const reference_number_util_1 = require("../utils/reference-number.util");
const inventory_service_1 = require("./inventory.service");
const product_pricing_service_1 = require("./product-pricing.service");
const ADDRESS_FIELDS = ["address", "city", "state", "zipCode", "country"];
// First readable message, e.g. "items.0.quantity must not be less than 1".
const firstMessage = (errors, path = "") => {
    var _a, _b, _c;
    const [error] = errors;
    if ((_a = error.children) === null || _a === void 0 ? void 0 : _a.length)
        return firstMessage(error.children, path + error.property + ".");
    return path + ((_c = Object.values((_b = error.constraints) !== null && _b !== void 0 ? _b : {})[0]) !== null && _c !== void 0 ? _c : "is invalid");
};
const readInput = (input) => __awaiter(void 0, void 0, void 0, function* () {
    if (!input || typeof input !== "object" || Array.isArray(input))
        throw new api_error_1.ApiError(400, "Invalid guest order data");
    const dto = (0, class_transformer_1.plainToInstance)(guest_order_dto_1.CreateGuestOrderDto, input);
    const errors = yield (0, class_validator_1.validate)(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
        validationError: { target: false, value: false },
    });
    if (errors.length)
        throw new api_error_1.ApiError(400, firstMessage(errors), errors);
    for (const item of dto.items)
        if (item.discountedPrice != null && item.discountedPrice > item.price)
            throw new api_error_1.ApiError(400, "Discounted price cannot be more than the price");
    return dto;
});
const contact = (from) => ({
    firstName: from.firstName,
    lastName: from.lastName,
    email: from.email || "",
    phone: from.phone,
});
const fullAddress = (from) => (Object.assign(Object.assign({}, contact(from)), { address: from.address || "", city: from.city || "", state: from.state || "", zipCode: from.zipCode || "", country: from.country || "" }));
// An order handed over in person keeps the contact with an empty address, which
// is what marks it as a hand-over.
const readShippingAddress = (dto) => {
    var _a;
    const source = (_a = dto.shippingAddress) !== null && _a !== void 0 ? _a : dto.billingAddress;
    if (dto.fulfillmentMethod === "handover")
        return fullAddress(contact(source));
    const missing = ADDRESS_FIELDS.filter((field) => !source[field]);
    if (missing.length)
        throw new api_error_1.ApiError(400, "Delivery needs: " + missing.join(", "));
    return fullAddress(source);
};
// Creates an order without a user, on behalf of a guest. Products follow the
// retail stock and option rules; prices, tax, shipping and discount are the
// amounts the admin entered.
const createGuestOrder = (input, audit) => __awaiter(void 0, void 0, void 0, function* () {
    const dto = yield readInput(input);
    const shippingAddress = readShippingAddress(dto);
    return data_source_1.AppDataSource.transaction((manager) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b, _c, _d;
        const statuses = manager.getRepository(order_status_entity_1.OrderStatus);
        const status = dto.status
            ? yield statuses.findOne({ where: { code: dto.status, isActive: true } })
            : yield statuses.findOne({ where: { isDefault: true, isActive: true } });
        if (dto.status && !status)
            throw new api_error_1.ApiError(400, "Select an enabled order status");
        const statusCode = ((_a = status === null || status === void 0 ? void 0 : status.code) !== null && _a !== void 0 ? _a : order_entity_1.OrderStatus.PENDING);
        if ([order_entity_1.OrderStatus.CANCELLED, order_entity_1.OrderStatus.REFUNDED].includes(statusCode))
            throw new api_error_1.ApiError(400, "A new order cannot be cancelled or refunded");
        // The cart is never saved; it only runs the retail stock and option checks.
        const cart = manager.getRepository(cart_entity_1.Cart).create({ items: [] });
        cart.items = dto.items.map((item) => {
            var _a;
            return manager.getRepository(cart_item_entity_1.CartItem).create({
                productId: item.productId,
                quantity: item.quantity,
                selectedOptions: (_a = item.selectedOptions) !== null && _a !== void 0 ? _a : [],
            });
        });
        const inventoryReservations = yield (0, inventory_service_1.reserveCartInventory)(manager, cart, yield (0, product_pricing_service_1.resolvePricingContext)(manager, null, false));
        const items = cart.items.map((item, index) => {
            var _a;
            const { price, discountedPrice = null } = dto.items[index];
            return manager.getRepository(order_item_entity_1.OrderItem).create({
                productId: item.productId,
                productName: item.product.title,
                productImages: (_a = item.product.images) !== null && _a !== void 0 ? _a : [],
                quantity: item.quantity,
                price,
                discountedPrice,
                total: (0, product_pricing_service_1.roundMoney)((discountedPrice !== null && discountedPrice !== void 0 ? discountedPrice : price) * item.quantity),
                selectedOptions: item.selectedOptions,
            });
        });
        const subtotal = (0, product_pricing_service_1.roundMoney)(items.reduce((sum, i) => sum + i.total, 0));
        const tax = (_b = dto.tax) !== null && _b !== void 0 ? _b : 0;
        const discount = (_c = dto.discount) !== null && _c !== void 0 ? _c : 0;
        const shipping = dto.fulfillmentMethod === "handover" ? 0 : ((_d = dto.shipping) !== null && _d !== void 0 ? _d : 0);
        if (discount > subtotal)
            throw new api_error_1.ApiError(400, "Discount cannot be more than the subtotal");
        const total = (0, product_pricing_service_1.roundMoney)(subtotal - discount + shipping + tax);
        if (subtotal > guest_order_dto_1.MAX_AMOUNT || total > guest_order_dto_1.MAX_AMOUNT)
            throw new api_error_1.ApiError(400, "Order total exceeds the supported limit");
        const order = yield manager.getRepository(order_entity_1.Order).save(manager.getRepository(order_entity_1.Order).create({
            userId: null,
            orderNumber: yield (0, reference_number_util_1.generateOrderNumber)(manager),
            items,
            subtotal,
            tax,
            shipping,
            discount,
            total,
            status: statusCode,
            paymentStatus: dto.paymentStatus,
            paymentMethod: dto.paymentMethod,
            transactionId: dto.transactionId || null,
            billingAddress: fullAddress(dto.billingAddress),
            shippingAddress,
            notes: dto.customerNote || null,
            inventoryReservations,
        }));
        // Records who created the order, with the admin's private note.
        yield manager.getRepository(cancelled_order_entity_1.OrderHistory).save(manager.getRepository(cancelled_order_entity_1.OrderHistory).create(Object.assign({ orderId: order.id, previousStatus: null, status: statusCode, comment: dto.adminNote || "" }, audit)));
        return manager
            .getRepository(order_entity_1.Order)
            .findOne({ where: { id: order.id }, relations: ["items"] });
    }));
});
exports.createGuestOrder = createGuestOrder;
