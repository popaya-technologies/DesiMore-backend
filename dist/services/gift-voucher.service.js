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
exports.retakeGiftVoucher = exports.returnGiftVoucher = exports.calculateGiftVoucher = void 0;
const gift_voucher_entity_1 = require("../entities/gift_voucher.entity");
const api_error_1 = require("../utils/api-error");
const product_pricing_service_1 = require("./product-pricing.service");
const calculateGiftVoucher = (manager_1, code_1, cart_1, ...args_1) => __awaiter(void 0, [manager_1, code_1, cart_1, ...args_1], void 0, function* (manager, code, cart, existingDiscount = 0, lock = false) {
    const normalizedCode = String(code || "").trim().toUpperCase();
    if (!normalizedCode)
        throw new api_error_1.ApiError(400, "Enter a gift voucher code");
    const query = manager
        .getRepository(gift_voucher_entity_1.GiftVoucher)
        .createQueryBuilder("voucher")
        .where("UPPER(voucher.code) = :code", { code: normalizedCode });
    if (lock)
        query.setLock("pessimistic_write");
    const voucher = yield query.getOne();
    if (!voucher)
        throw new api_error_1.ApiError(404, "Gift voucher code is invalid");
    if (!voucher.isActive)
        throw new api_error_1.ApiError(400, "Gift voucher is not active");
    const amount = (0, product_pricing_service_1.roundMoney)(Number(voucher.amount || 0));
    if (amount <= 0)
        throw new api_error_1.ApiError(400, "Gift voucher has no remaining balance");
    const subtotal = (0, product_pricing_service_1.roundMoney)((cart.items || []).reduce((sum, item) => sum + Number(item.price) * item.quantity, 0));
    if (subtotal <= 0)
        throw new api_error_1.ApiError(400, "Cart is empty");
    const payableSubtotal = (0, product_pricing_service_1.roundMoney)(Math.max(0, subtotal - existingDiscount));
    const discount = (0, product_pricing_service_1.roundMoney)(Math.min(amount, payableSubtotal));
    return {
        voucherId: voucher.id,
        voucherCode: voucher.code,
        amount,
        discount,
        remainingBalance: (0, product_pricing_service_1.roundMoney)(amount - discount),
    };
});
exports.calculateGiftVoucher = calculateGiftVoucher;
const lockOrderVoucher = (manager, order) => manager
    .getRepository(gift_voucher_entity_1.GiftVoucher)
    .createQueryBuilder("voucher")
    .where("UPPER(voucher.code) = :code", {
    code: order.giftVoucherCode.toUpperCase(),
})
    .setLock("pessimistic_write")
    .getOne();
const addToVoucher = (manager, order, amount) => __awaiter(void 0, void 0, void 0, function* () {
    const voucher = yield lockOrderVoucher(manager, order);
    if (!voucher)
        return false;
    const balance = Number(voucher.amount);
    voucher.amount = (0, product_pricing_service_1.roundMoney)(balance + amount);
    // Spending the last balance disables a voucher; one with balance left was
    // disabled by an admin and stays disabled.
    if (balance <= 0)
        voucher.isActive = true;
    yield manager.getRepository(gift_voucher_entity_1.GiftVoucher).save(voucher);
    return true;
});
// Puts the amount an order used back on its voucher, once. The caller holds the
// order lock and saves the order.
const returnGiftVoucher = (manager, order) => __awaiter(void 0, void 0, void 0, function* () {
    if (!order.giftVoucherCode || !(Number(order.giftVoucherAmount) > 0))
        return;
    if (order.giftVoucherReturned)
        return;
    if (!(yield addToVoucher(manager, order, Number(order.giftVoucherAmount))))
        return;
    order.giftVoucherReturned = true;
});
exports.returnGiftVoucher = returnGiftVoucher;
// Takes a returned amount off the voucher again when the order is paid after all.
const retakeGiftVoucher = (manager, order) => __awaiter(void 0, void 0, void 0, function* () {
    if (!order.giftVoucherReturned)
        return;
    const used = Number(order.giftVoucherAmount);
    const voucher = yield lockOrderVoucher(manager, order);
    if (!(voucher === null || voucher === void 0 ? void 0 : voucher.isActive) || Number(voucher.amount) < used)
        throw new api_error_1.ApiError(409, "The gift voucher on this order can no longer be used. Please place a new order.");
    voucher.amount = (0, product_pricing_service_1.roundMoney)(Number(voucher.amount) - used);
    voucher.isActive = voucher.amount > 0;
    yield manager.getRepository(gift_voucher_entity_1.GiftVoucher).save(voucher);
    order.giftVoucherReturned = false;
});
exports.retakeGiftVoucher = retakeGiftVoucher;
