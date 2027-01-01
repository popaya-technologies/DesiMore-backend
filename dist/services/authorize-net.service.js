"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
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
exports.AuthorizeNetService = void 0;
const AuthorizeNet = __importStar(require("authorizenet"));
const api_error_1 = require("../utils/api-error");
const data_source_1 = require("../data-source");
const payment_entity_1 = require("../entities/payment.entity");
const order_entity_1 = require("../entities/order.entity");
const order_item_entity_1 = require("../entities/order-item.entity");
const cancelled_order_entity_1 = require("../entities/cancelled-order.entity");
const coupon_usage_entity_1 = require("../entities/coupon-usage.entity");
const user_entity_1 = require("../entities/user.entity");
const cart_service_1 = require("./cart.service");
const gift_voucher_service_1 = require("./gift-voucher.service");
const inventory_service_1 = require("./inventory.service");
const product_pricing_service_1 = require("./product-pricing.service");
const email_1 = require("../utils/email");
const order_status_flow_service_1 = require("./order-status-flow.service");
const ApiContracts = AuthorizeNet.APIContracts;
const ApiControllers = AuthorizeNet.APIControllers;
const SDKConstants = AuthorizeNet.Constants;
// Gateway error for a charge that cannot be credited, usually because it has not
// settled yet (settlement runs once a day).
const NOT_SETTLED = "54";
// A refund that was interrupted, e.g. by a restart, can be resolved after this.
const REFUND_INTERRUPTED_MS = 5 * 60 * 1000;
// The gateway's own message, for a request it did not turn into a transaction. Its
// format errors quote the value that was sent, so card details are taken out.
const gatewayMessage = (response) => {
    var _a, _b, _c;
    const message = (_b = (_a = response === null || response === void 0 ? void 0 : response.getMessages()) === null || _a === void 0 ? void 0 : _a.getMessage()) === null || _b === void 0 ? void 0 : _b[0];
    return {
        code: message === null || message === void 0 ? void 0 : message.getCode(),
        text: String((_c = message === null || message === void 0 ? void 0 : message.getText()) !== null && _c !== void 0 ? _c : "")
            .replace(/\bvalue\s[\s\S]*?\sis invalid/gi, "value is invalid")
            .replace(/\d{12,}/g, "[removed]"),
    };
};
const money = (amount) => `$${Number(amount).toFixed(2)}`;
const paymentRepository = data_source_1.AppDataSource.getRepository(payment_entity_1.Payment);
const orderRepository = data_source_1.AppDataSource.getRepository(order_entity_1.Order);
class AuthorizeNetService {
    static getEnvironment() {
        return process.env.AUTHORIZE_ENVIRONMENT === "production"
            ? SDKConstants.endpoint.production
            : SDKConstants.endpoint.sandbox;
    }
    static createMerchantAuthentication() {
        const merchantAuthenticationType = new ApiContracts.MerchantAuthenticationType();
        merchantAuthenticationType.setName(process.env.AUTHORIZE_API_LOGIN_ID);
        merchantAuthenticationType.setTransactionKey(process.env.AUTHORIZE_TRANSACTION_KEY);
        return merchantAuthenticationType;
    }
    static createTransaction(orderId, paymentData) {
        return __awaiter(this, void 0, void 0, function* () {
            try {
                const order = yield orderRepository.findOne({
                    where: { id: orderId },
                    relations: ["user"],
                });
                if (!order) {
                    throw new Error("Order not found");
                }
                // Ensure amount is a valid number
                const amount = typeof paymentData.amount === "string"
                    ? parseFloat(paymentData.amount)
                    : paymentData.amount;
                if (isNaN(amount) || amount < 0) {
                    throw new api_error_1.ApiError(400, "Payment amount is invalid");
                }
                // Serialize payment attempts and retain PROCESSING on ambiguous gateway errors.
                const payment = yield data_source_1.AppDataSource.transaction((manager) => __awaiter(this, void 0, void 0, function* () {
                    const locked = yield manager
                        .getRepository(order_entity_1.Order)
                        .findOne({
                        where: { id: orderId },
                        lock: { mode: "pessimistic_write" },
                    });
                    if (!locked ||
                        [order_entity_1.OrderStatus.CANCELLED, order_entity_1.OrderStatus.REFUNDED].includes(locked.status))
                        throw new api_error_1.ApiError(400, "Order cannot be paid");
                    if ([payment_entity_1.PaymentStatus.PROCESSING, payment_entity_1.PaymentStatus.COMPLETED].includes(locked.paymentStatus))
                        throw new api_error_1.ApiError(409, "Payment already processing or completed");
                    const repo = manager.getRepository(payment_entity_1.Payment);
                    const existing = yield repo.findOneBy({ orderId });
                    if (existing && existing.status !== payment_entity_1.PaymentStatus.FAILED)
                        throw new api_error_1.ApiError(409, "Payment cannot be retried");
                    yield (0, gift_voucher_service_1.retakeGiftVoucher)(manager, locked);
                    const record = existing ||
                        repo.create({
                            orderId,
                            currency: "USD",
                            paymentMethod: payment_entity_1.PaymentMethod.CREDIT_CARD,
                        });
                    record.amount = Number(locked.total);
                    record.failureMessage = null;
                    // Nothing to charge when a coupon or gift voucher covers the whole order.
                    const free = record.amount === 0;
                    record.status = free
                        ? payment_entity_1.PaymentStatus.COMPLETED
                        : payment_entity_1.PaymentStatus.PROCESSING;
                    locked.paymentStatus = record.status;
                    if (free)
                        locked.status = order_entity_1.OrderStatus.CONFIRMED;
                    yield manager.getRepository(order_entity_1.Order).save(locked);
                    return repo.save(record);
                }));
                if (payment.status === payment_entity_1.PaymentStatus.COMPLETED)
                    return payment;
                // Create credit card object
                const creditCard = new ApiContracts.CreditCardType();
                creditCard.setCardNumber(paymentData.cardNumber.replace(/\s/g, ""));
                creditCard.setExpirationDate(paymentData.expirationDate);
                creditCard.setCardCode(paymentData.cardCode);
                // Create payment type
                const paymentType = new ApiContracts.PaymentType();
                paymentType.setCreditCard(creditCard);
                // Create order details
                const orderDetails = new ApiContracts.OrderType();
                orderDetails.setInvoiceNumber(order.orderNumber);
                orderDetails.setDescription(`Payment for order ${order.orderNumber}`);
                // Create transaction request
                const transactionRequestType = new ApiContracts.TransactionRequestType();
                transactionRequestType.setTransactionType(ApiContracts.TransactionTypeEnum.AUTHCAPTURETRANSACTION);
                transactionRequestType.setPayment(paymentType);
                transactionRequestType.setAmount(Number(payment.amount));
                transactionRequestType.setOrder(orderDetails);
                // Customer information
                const customer = new ApiContracts.CustomerDataType();
                customer.setEmail(order.user.email);
                transactionRequestType.setCustomer(customer);
                // Billing address
                const billingAddress = new ApiContracts.CustomerAddressType();
                billingAddress.setFirstName(order.billingAddress.firstName);
                billingAddress.setLastName(order.billingAddress.lastName);
                billingAddress.setAddress(order.billingAddress.address);
                billingAddress.setCity(order.billingAddress.city);
                billingAddress.setState(order.billingAddress.state);
                billingAddress.setZip(order.billingAddress.zipCode);
                billingAddress.setCountry(order.billingAddress.country);
                transactionRequestType.setBillTo(billingAddress);
                // Shipping address
                const shippingAddress = new ApiContracts.CustomerAddressType();
                shippingAddress.setFirstName(order.shippingAddress.firstName);
                shippingAddress.setLastName(order.shippingAddress.lastName);
                shippingAddress.setAddress(order.shippingAddress.address);
                shippingAddress.setCity(order.shippingAddress.city);
                shippingAddress.setState(order.shippingAddress.state);
                shippingAddress.setZip(order.shippingAddress.zipCode);
                shippingAddress.setCountry(order.shippingAddress.country);
                transactionRequestType.setShipTo(shippingAddress);
                // Create API request
                const createRequest = new ApiContracts.CreateTransactionRequest();
                createRequest.setMerchantAuthentication(AuthorizeNetService.createMerchantAuthentication());
                createRequest.setTransactionRequest(transactionRequestType);
                // Execute transaction
                const controller = new ApiControllers.CreateTransactionController(createRequest.getJSON());
                controller.setEnvironment(AuthorizeNetService.getEnvironment());
                let timer;
                let timedOut = false;
                try {
                    return yield new Promise((resolve, reject) => {
                        // The card may have been charged, so the payment stays PROCESSING.
                        timer = setTimeout(() => {
                            timedOut = true;
                            reject(new Error("No answer from the payment gateway in time"));
                        }, AuthorizeNetService.paymentTimeoutMs);
                        controller.execute(() => {
                            const apiResponse = controller.getResponse();
                            const response = new ApiContracts.CreateTransactionResponse(apiResponse);
                            // Update payment with response, also when it arrives after the time limit
                            AuthorizeNetService.handleTransactionResponse(payment.id, response, paymentData.cartId)
                                .then((updatedPayment) => resolve(updatedPayment))
                                .catch((error) => {
                                if (timedOut)
                                    console.error("Late payment answer not recorded:", orderId, error);
                                reject(error);
                            });
                        });
                    });
                }
                finally {
                    clearTimeout(timer);
                }
            }
            catch (error) {
                console.error("Authorize.net transaction error:", error);
                throw error;
            }
        });
    }
    static handleTransactionResponse(paymentId, response, cartId) {
        return __awaiter(this, void 0, void 0, function* () {
            return data_source_1.AppDataSource.transaction((manager) => __awaiter(this, void 0, void 0, function* () {
                var _a, _b, _c, _d;
                const payment = yield manager
                    .getRepository(payment_entity_1.Payment)
                    .findOneBy({ id: paymentId });
                if (!payment)
                    throw new Error("Payment not found");
                const transaction = response.getTransactionResponse();
                const code = transaction === null || transaction === void 0 ? void 0 : transaction.getResponseCode();
                const message = gatewayMessage(response);
                // The gateway refused the request itself, e.g. a card number it cannot read, so
                // nothing was charged. E00001 is a fault at the gateway, which does not say that.
                const refused = !code &&
                    ((_a = response.getMessages()) === null || _a === void 0 ? void 0 : _a.getResultCode()) === "Error" &&
                    !!message.code &&
                    message.code !== "E00001";
                if (code !== "1")
                    console.error("Payment not approved:", payment.orderId, `response code ${code !== null && code !== void 0 ? code : "none"}, ${message.code}: ${message.text}`);
                // Held-for-review or malformed responses require reconciliation, not an automatic retry.
                if (!refused && !["1", "2", "3"].includes(code))
                    throw new Error("Gateway outcome requires reconciliation");
                // A refusal can quote the card number, so only its cleaned message is kept.
                payment.authorizeNetResponse = refused ? message : response;
                if (code !== "1") {
                    payment.status = payment_entity_1.PaymentStatus.FAILED;
                    payment.failureMessage =
                        (refused
                            ? message.text
                            : (_d = (_c = (_b = transaction.getErrors()) === null || _b === void 0 ? void 0 : _b.getError()) === null || _c === void 0 ? void 0 : _c[0]) === null || _d === void 0 ? void 0 : _d.getErrorText()) ||
                            "Payment failed";
                    yield AuthorizeNetService.undoDeclinedOrder(manager, payment, cartId);
                }
                else {
                    const order = yield manager
                        .getRepository(order_entity_1.Order)
                        .findOne({
                        where: { id: payment.orderId },
                        lock: { mode: "pessimistic_write" },
                    });
                    if (!order)
                        throw new Error("Order not found");
                    payment.status = payment_entity_1.PaymentStatus.COMPLETED;
                    payment.transactionId = transaction.getTransId();
                    payment.authCode = transaction.getAuthCode();
                    payment.paymentDetails = {
                        lastFour: transaction.getAccountNumber(),
                        cardType: transaction.getAccountType(),
                    };
                    order.transactionId = payment.transactionId;
                    order.paymentStatus = payment.status;
                    // Staff cancelled it while the answer was missing: its stock is gone, so it
                    // stays cancelled and the charge has to be refunded.
                    if (order.status === order_entity_1.OrderStatus.CANCELLED) {
                        console.error("Card charged for a cancelled order:", order.id);
                        const history = manager.getRepository(cancelled_order_entity_1.OrderHistory);
                        yield history.save(history.create({
                            orderId: order.id,
                            previousStatus: order.status,
                            status: order.status,
                            comment: `The card was charged ${money(payment.amount)} after this order was cancelled. Refund this payment.`,
                            createdByName: "System",
                        }));
                    }
                    else
                        order.status = order_entity_1.OrderStatus.CONFIRMED;
                    yield manager.getRepository(order_entity_1.Order).save(order);
                }
                return manager.getRepository(payment_entity_1.Payment).save(payment);
            }));
        });
    }
    // A declined card places no order: stock, gift voucher and coupon are released
    // and the items go back to the cart. The order stays as a cancelled record with
    // payment status "failed", which only staff see in their lists.
    static undoDeclinedOrder(manager, payment, cartId) {
        return __awaiter(this, void 0, void 0, function* () {
            const orders = manager.getRepository(order_entity_1.Order);
            const { userId } = yield orders.findOneByOrFail({ id: payment.orderId });
            // Same lock order as checkout: user, then order, products and voucher.
            yield manager.getRepository(user_entity_1.User).findOneOrFail({
                where: { id: userId },
                lock: { mode: "pessimistic_write" },
            });
            const order = yield orders
                .createQueryBuilder("order")
                .addSelect("order.inventoryReservations")
                .where("order.id = :id", { id: payment.orderId })
                .setLock("pessimistic_write")
                .getOne();
            const previousStatus = order.status;
            yield (0, inventory_service_1.releaseInventory)(manager, order.inventoryReservations || []);
            yield (0, gift_voucher_service_1.returnGiftVoucher)(manager, order);
            yield manager.getRepository(coupon_usage_entity_1.CouponUsage).delete({ orderId: order.id });
            order.inventoryReservations = [];
            order.status = order_entity_1.OrderStatus.CANCELLED;
            order.paymentStatus = payment_entity_1.PaymentStatus.FAILED;
            yield orders.save(order);
            const history = manager.getRepository(cancelled_order_entity_1.OrderHistory);
            yield history.save(history.create({
                orderId: order.id,
                previousStatus,
                status: order.status,
                comment: "Card declined: " + payment.failureMessage,
                createdByName: "System",
            }));
            yield (0, cart_service_1.returnItemsToCart)(manager, userId, yield manager.getRepository(order_item_entity_1.OrderItem).findBy({ orderId: order.id }), cartId);
        });
    }
    static refundTransaction(paymentId_1, amount_1) {
        return __awaiter(this, arguments, void 0, function* (paymentId, amount, actor = {}) {
            const payment = yield AuthorizeNetService.reserveRefund(paymentId, amount);
            let outcome;
            try {
                outcome = yield AuthorizeNetService.sendRefund(payment);
                // A charge that has not settled cannot be refunded, only voided as a whole.
                // The gateway refuses to void a settled charge, so trying it is safe.
                if (outcome.result === "rejected" && outcome.code === NOT_SETTLED) {
                    if ((0, product_pricing_service_1.roundMoney)(amount) < Number(payment.amount))
                        outcome.reason =
                            "This charge cannot be partly refunded yet. Charges usually settle within a day: try again tomorrow, or refund the full amount to cancel it now.";
                    else {
                        payment.pendingRefund.type = "void";
                        yield paymentRepository.update(paymentId, {
                            pendingRefund: payment.pendingRefund,
                        });
                        const voided = yield AuthorizeNetService.sendRefund(payment);
                        if (voided.result !== "rejected")
                            outcome = voided;
                    }
                }
            }
            catch (error) {
                // Thrown while preparing a request, so that request was never sent.
                yield AuthorizeNetService.clearRefund(payment);
                throw error;
            }
            if (outcome.result === "rejected") {
                console.error("Refund rejected:", paymentId, outcome.reason);
                yield AuthorizeNetService.clearRefund(payment);
                throw new api_error_1.ApiError(400, outcome.reason);
            }
            if (outcome.result === "unclear") {
                yield AuthorizeNetService.markRefundUnclear(payment, actor);
                throw new api_error_1.ApiError(502, "It is not clear whether this refund went through. Check it in Authorize.net before trying again.");
            }
            try {
                return yield AuthorizeNetService.recordRefund(payment, actor);
            }
            catch (error) {
                console.error("Refund was sent but not recorded:", paymentId, error);
                throw new api_error_1.ApiError(500, "The money was refunded, but the order could not be updated. Do not refund it again.");
            }
        });
    }
    // Staff checked a refund without a clear answer at the gateway: record it when
    // it went through, otherwise allow a new one.
    static resolveRefund(paymentId_1, sent_1) {
        return __awaiter(this, arguments, void 0, function* (paymentId, sent, actor = {}) {
            const payment = yield paymentRepository.findOneBy({ id: paymentId });
            if (!payment)
                throw new api_error_1.ApiError(404, "Payment not found");
            const pending = payment.pendingRefund;
            if (!pending)
                throw new api_error_1.ApiError(409, "There is no refund to check");
            if (!pending.unclear &&
                Date.now() - Date.parse(pending.startedAt) < REFUND_INTERRUPTED_MS)
                throw new api_error_1.ApiError(409, "This refund is still being processed");
            if (sent)
                return AuthorizeNetService.recordRefund(payment, actor);
            return data_source_1.AppDataSource.transaction((manager) => __awaiter(this, void 0, void 0, function* () {
                const { order, current } = yield AuthorizeNetService.lockRefund(manager, payment);
                current.pendingRefund = null;
                yield AuthorizeNetService.addRefundHistory(manager, order, order.status, `Refund of ${money(pending.amount)} was checked and did not go through`, actor);
                return {
                    payment: yield manager.getRepository(payment_entity_1.Payment).save(current),
                    notification: "not_requested",
                };
            }));
        });
    }
    // Marks the refund on the payment before any money is sent, so a second request
    // at the same time, or after an unclear answer, is stopped.
    static reserveRefund(paymentId, amount) {
        return __awaiter(this, void 0, void 0, function* () {
            const found = yield paymentRepository.findOneBy({ id: paymentId });
            if (!found)
                throw new api_error_1.ApiError(404, "Payment not found");
            return data_source_1.AppDataSource.transaction((manager) => __awaiter(this, void 0, void 0, function* () {
                const order = yield manager.getRepository(order_entity_1.Order).findOneOrFail({
                    where: { id: found.orderId },
                    lock: { mode: "pessimistic_write" },
                });
                const payment = yield manager
                    .getRepository(payment_entity_1.Payment)
                    .findOneByOrFail({ id: paymentId });
                if (!payment.transactionId)
                    throw new api_error_1.ApiError(400, "This payment has no card charge to refund");
                // The gateway answers with ID 0 in Test Mode, where it saves no charge.
                if (payment.transactionId === "0")
                    throw new api_error_1.ApiError(400, "This was a test payment, so there is nothing to refund");
                if (payment.status !== payment_entity_1.PaymentStatus.COMPLETED)
                    throw new api_error_1.ApiError(400, "Only a completed payment can be refunded");
                if (payment.pendingRefund)
                    throw new api_error_1.ApiError(409, `A refund of ${money(payment.pendingRefund.amount)} is in progress or was not confirmed. Check it in Authorize.net before sending another.`);
                const remaining = (0, product_pricing_service_1.roundMoney)(Number(payment.amount) - Number(payment.refundedAmount));
                const refundAmount = (0, product_pricing_service_1.roundMoney)(amount);
                if (refundAmount <= 0 || refundAmount > remaining)
                    throw new api_error_1.ApiError(400, `The refund must be between 0.01 and ${remaining.toFixed(2)}`);
                payment.pendingRefund = {
                    amount: refundAmount,
                    type: "refund",
                    startedAt: new Date().toISOString(),
                };
                return manager.getRepository(payment_entity_1.Payment).save(payment);
            }));
        });
    }
    // Nothing was sent or the gateway refused, so another refund may be tried.
    static clearRefund(payment) {
        return data_source_1.AppDataSource.transaction((manager) => __awaiter(this, void 0, void 0, function* () {
            const { current } = yield AuthorizeNetService.lockRefund(manager, payment);
            current.pendingRefund = null;
            yield manager.getRepository(payment_entity_1.Payment).save(current);
        }));
    }
    // Sends the payment's pending refund or void.
    static sendRefund(payment) {
        return __awaiter(this, void 0, void 0, function* () {
            var _a, _b;
            const { amount, type } = payment.pendingRefund;
            const transactionRequestType = new ApiContracts.TransactionRequestType();
            transactionRequestType.setRefTransId(payment.transactionId);
            if (type === "void") {
                transactionRequestType.setTransactionType(ApiContracts.TransactionTypeEnum.VOIDTRANSACTION);
            }
            else {
                // The gateway needs the card's last four digits; the expiry date is masked.
                const creditCard = new ApiContracts.CreditCardType();
                creditCard.setCardNumber((_b = (_a = payment.paymentDetails) === null || _a === void 0 ? void 0 : _a.lastFour) === null || _b === void 0 ? void 0 : _b.slice(-4));
                creditCard.setExpirationDate("XXXX");
                const paymentType = new ApiContracts.PaymentType();
                paymentType.setCreditCard(creditCard);
                transactionRequestType.setTransactionType(ApiContracts.TransactionTypeEnum.REFUNDTRANSACTION);
                transactionRequestType.setAmount(amount);
                transactionRequestType.setPayment(paymentType);
            }
            const createRequest = new ApiContracts.CreateTransactionRequest();
            createRequest.setMerchantAuthentication(AuthorizeNetService.createMerchantAuthentication());
            createRequest.setTransactionRequest(transactionRequestType);
            const controller = new ApiControllers.CreateTransactionController(createRequest.getJSON());
            controller.setEnvironment(AuthorizeNetService.getEnvironment());
            let timer;
            try {
                return yield new Promise((resolve) => {
                    timer = setTimeout(() => resolve({ result: "unclear" }), AuthorizeNetService.refundTimeoutMs);
                    controller.execute(() => resolve(AuthorizeNetService.readRefundOutcome(controller.getResponse())));
                });
            }
            finally {
                clearTimeout(timer);
            }
        });
    }
    static readRefundOutcome(response) {
        var _a, _b, _c, _d;
        const transaction = response === null || response === void 0 ? void 0 : response.transactionResponse;
        const responseCode = String(transaction === null || transaction === void 0 ? void 0 : transaction.responseCode);
        if (responseCode === "1")
            return { result: "accepted" };
        const error = (_a = transaction === null || transaction === void 0 ? void 0 : transaction.errors) === null || _a === void 0 ? void 0 : _a[0];
        const message = (_c = (_b = response === null || response === void 0 ? void 0 : response.messages) === null || _b === void 0 ? void 0 : _b.message) === null || _c === void 0 ? void 0 : _c[0];
        // E00001 is a fault at the gateway itself, which does not say what was done.
        const refused = ["2", "3"].includes(responseCode) ||
            (((_d = response === null || response === void 0 ? void 0 : response.messages) === null || _d === void 0 ? void 0 : _d.resultCode) === "Error" &&
                responseCode !== "4" &&
                (message === null || message === void 0 ? void 0 : message.code) !== "E00001");
        if (!refused)
            return { result: "unclear" };
        return {
            result: "rejected",
            code: (error === null || error === void 0 ? void 0 : error.errorCode) && String(error.errorCode),
            reason: (error === null || error === void 0 ? void 0 : error.errorText) ||
                (message === null || message === void 0 ? void 0 : message.text) ||
                "The payment gateway did not accept the refund",
        };
    }
    // Locks the order and reads the payment again, making sure this refund is still
    // the pending one, so it is recorded or cleared only once.
    static lockRefund(manager, payment) {
        return __awaiter(this, void 0, void 0, function* () {
            var _a;
            const order = yield manager
                .getRepository(order_entity_1.Order)
                .createQueryBuilder("order")
                .addSelect("order.inventoryReservations")
                .where("order.id = :id", { id: payment.orderId })
                .setLock("pessimistic_write")
                .getOne();
            const current = yield manager
                .getRepository(payment_entity_1.Payment)
                .findOneByOrFail({ id: payment.id });
            if (((_a = current.pendingRefund) === null || _a === void 0 ? void 0 : _a.startedAt) !== payment.pendingRefund.startedAt)
                throw new api_error_1.ApiError(409, "This refund was already handled");
            return { order, current };
        });
    }
    static addRefundHistory(manager, order, previousStatus, comment, actor) {
        const history = manager.getRepository(cancelled_order_entity_1.OrderHistory);
        return history.save(history.create(Object.assign({ orderId: order.id, previousStatus, status: order.status, comment }, actor)));
    }
    static markRefundUnclear(payment, actor) {
        return __awaiter(this, void 0, void 0, function* () {
            try {
                yield data_source_1.AppDataSource.transaction((manager) => __awaiter(this, void 0, void 0, function* () {
                    const { order, current } = yield AuthorizeNetService.lockRefund(manager, payment);
                    current.pendingRefund = Object.assign(Object.assign({}, current.pendingRefund), { unclear: true });
                    yield manager.getRepository(payment_entity_1.Payment).save(current);
                    yield AuthorizeNetService.addRefundHistory(manager, order, order.status, `Refund of ${money(current.pendingRefund.amount)} was not confirmed by the payment gateway`, actor);
                }));
            }
            catch (error) {
                // The refund stays pending, so it still cannot be sent twice.
                console.error("Unclear refund could not be marked:", payment.id, error);
            }
        });
    }
    // A partial refund only adds to refundedAmount. A full refund returns the gift
    // voucher amount and, unless the order was sent out, cancels it and returns its
    // stock.
    static recordRefund(payment, actor) {
        return __awaiter(this, void 0, void 0, function* () {
            const { amount, type } = payment.pendingRefund;
            const saved = yield data_source_1.AppDataSource.transaction((manager) => __awaiter(this, void 0, void 0, function* () {
                const { order, current } = yield AuthorizeNetService.lockRefund(manager, payment);
                const previousStatus = order.status;
                current.pendingRefund = null;
                current.refundedAmount = (0, product_pricing_service_1.roundMoney)(Number(current.refundedAmount) + amount);
                if (current.refundedAmount >= Number(current.amount)) {
                    current.status = payment_entity_1.PaymentStatus.REFUNDED;
                    yield (0, gift_voucher_service_1.returnGiftVoucher)(manager, order);
                    if (!(0, order_status_flow_service_1.isSentOut)(order.status, yield (0, order_status_flow_service_1.loadOrderStatuses)(manager))) {
                        yield (0, inventory_service_1.releaseInventory)(manager, order.inventoryReservations || []);
                        order.inventoryReservations = [];
                        order.status = order_entity_1.OrderStatus.CANCELLED;
                    }
                    order.paymentStatus = payment_entity_1.PaymentStatus.REFUNDED;
                    yield manager.getRepository(order_entity_1.Order).save(order);
                }
                const refundText = type === "void"
                    ? `Card payment of ${money(amount)} cancelled before it settled`
                    : `Refunded ${money(amount)} to the card (${money(current.refundedAmount)} of ${money(current.amount)} in total)`;
                const history = yield AuthorizeNetService.addRefundHistory(manager, order, previousStatus, refundText, actor);
                return {
                    payment: yield manager.getRepository(payment_entity_1.Payment).save(current),
                    order,
                    history,
                };
            }));
            return {
                payment: saved.payment,
                notification: yield AuthorizeNetService.notifyRefund(saved.order, saved.history, amount, type),
            };
        });
    }
    // The refund is already done, so a failed email never fails the request.
    static notifyRefund(order, history, amount, type) {
        return __awaiter(this, void 0, void 0, function* () {
            var _a;
            try {
                const to = (_a = order.shippingAddress) === null || _a === void 0 ? void 0 : _a.email;
                if (!to)
                    throw new Error("Order has no customer email address");
                yield (0, email_1.sendEmail)({
                    to,
                    subject: `Refund for order ${order.orderNumber}`,
                    html: (type === "void"
                        ? `<p>The card payment of <strong>${money(amount)}</strong> for your order <strong>${(0, email_1.escapeHtml)(order.orderNumber)}</strong> has been cancelled. If your bank shows it as pending, it will disappear within a few days.</p>`
                        : `<p>We have refunded <strong>${money(amount)}</strong> to your card for your order <strong>${(0, email_1.escapeHtml)(order.orderNumber)}</strong>. It can take a few business days to appear on your statement.</p>`),
                });
                yield data_source_1.AppDataSource.getRepository(cancelled_order_entity_1.OrderHistory).update(history.id, {
                    customerNotified: true,
                });
                return "sent";
            }
            catch (error) {
                console.error("Refund notification error:", error);
                return "failed";
            }
        });
    }
    static getTransactionDetails(transactionId) {
        return __awaiter(this, void 0, void 0, function* () {
            try {
                const getRequest = new ApiContracts.GetTransactionDetailsRequest();
                getRequest.setMerchantAuthentication(AuthorizeNetService.createMerchantAuthentication());
                getRequest.setTransId(transactionId);
                const controller = new ApiControllers.GetTransactionDetailsController(getRequest.getJSON());
                controller.setEnvironment(AuthorizeNetService.getEnvironment());
                return new Promise((resolve, reject) => {
                    controller.execute(() => {
                        const apiResponse = controller.getResponse();
                        const response = new ApiContracts.GetTransactionDetailsResponse(apiResponse);
                        resolve(response);
                    });
                });
            }
            catch (error) {
                console.error("Get transaction details error:", error);
                throw error;
            }
        });
    }
}
exports.AuthorizeNetService = AuthorizeNetService;
// The SDK never calls back when the connection fails, so stop waiting ourselves.
AuthorizeNetService.refundTimeoutMs = 45000;
// Shorter than the storefront proxy's 30 seconds, so the customer still gets our
// answer with the order ID.
AuthorizeNetService.paymentTimeoutMs = 25000;
