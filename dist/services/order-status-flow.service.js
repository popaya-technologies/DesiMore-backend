"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nextStatuses = exports.assertStatusChange = exports.assertCanCancel = exports.isSentOut = exports.loadOrderStatuses = void 0;
const order_entity_1 = require("../entities/order.entity");
const order_status_entity_1 = require("../entities/order-status.entity");
const api_error_1 = require("../utils/api-error");
// The built-in steps in their fixed order. Orders only move forward.
const STEPS = [
    order_entity_1.OrderStatus.PENDING,
    order_entity_1.OrderStatus.CONFIRMED,
    order_entity_1.OrderStatus.PROCESSING,
    order_entity_1.OrderStatus.SHIPPED,
    order_entity_1.OrderStatus.DELIVERED,
];
const SHIPPED_STEP = STEPS.indexOf(order_entity_1.OrderStatus.SHIPPED);
const CLOSED = [order_entity_1.OrderStatus.CANCELLED, order_entity_1.OrderStatus.REFUNDED];
const loadOrderStatuses = (manager) => manager.getRepository(order_status_entity_1.OrderStatus).find();
exports.loadOrderStatuses = loadOrderStatuses;
const sortOrderOf = (statuses, code) => {
    var _a, _b;
    return (_b = (_a = statuses.find((status) => status.code === code)) === null || _a === void 0 ? void 0 : _a.sortOrder) !== null && _b !== void 0 ? _b : STEPS.indexOf(code) + 1;
};
// A status an admin added comes after the last built-in step with a lower sort
// order. Delivered is always last, so a status sorted after it (or after
// Cancelled and Refunded) comes right before it and can still be delivered.
const position = (code, statuses) => {
    const step = STEPS.indexOf(code);
    if (step >= 0)
        return { step, sortOrder: -1 };
    const sortOrder = sortOrderOf(statuses, code);
    let previous = -1;
    for (let index = 0; index <= SHIPPED_STEP; index++)
        if (sortOrderOf(statuses, STEPS[index]) < sortOrder)
            previous = index;
    return { step: previous, sortOrder };
};
const isLater = (to, from, statuses) => {
    const a = position(to, statuses);
    const b = position(from, statuses);
    return a.step === b.step ? a.sortOrder > b.sortOrder : a.step > b.step;
};
// Shipped, delivered, or an added status sorted between the two. These orders are
// not cancelled and their stock does not come back by itself.
const isSentOut = (code, statuses) => {
    if (STEPS.includes(code))
        return STEPS.indexOf(code) >= SHIPPED_STEP;
    if (CLOSED.includes(code))
        return false;
    return (position(code, statuses).step === SHIPPED_STEP &&
        sortOrderOf(statuses, code) < sortOrderOf(statuses, order_entity_1.OrderStatus.DELIVERED));
};
exports.isSentOut = isSentOut;
const cancelProblem = (order, statuses) => {
    if (order.status === order_entity_1.OrderStatus.REFUNDED)
        return "A refunded order cannot be changed";
    if ((0, exports.isSentOut)(order.status, statuses))
        return "A shipped or delivered order cannot be cancelled, only refunded";
    if (order.paymentStatus === order_entity_1.PaymentStatus.PROCESSING)
        return "The card payment is not confirmed yet, so this order cannot be cancelled";
    // An order with a total of 0 has no money to give back.
    if (order.paymentStatus === order_entity_1.PaymentStatus.COMPLETED &&
        Number(order.total) > 0)
        return "This order cannot be cancelled; paid orders require a refund";
    return null;
};
const statusProblem = (order, code, statuses) => {
    if (order.status === order_entity_1.OrderStatus.CANCELLED)
        return "Cancelled orders cannot be reopened";
    if (code === order_entity_1.OrderStatus.CANCELLED)
        return cancelProblem(order, statuses);
    if (order.status === order_entity_1.OrderStatus.REFUNDED)
        return "A refunded order cannot be changed";
    if (code === order_entity_1.OrderStatus.REFUNDED)
        return "Use the payment refund to refund an order";
    if (!isLater(code, order.status, statuses))
        return "An order can only move forward to a later status";
    // Payment only matters until the order is sent out.
    if ((0, exports.isSentOut)(order.status, statuses))
        return (0, exports.isSentOut)(code, statuses)
            ? null
            : "An order that was sent out cannot go back to an earlier step";
    if (order.paymentStatus === order_entity_1.PaymentStatus.REFUNDED)
        return "This order was refunded and can only be cancelled";
    // Guest payments are collected by hand, possibly on delivery.
    if (order.userId && order.paymentStatus !== order_entity_1.PaymentStatus.COMPLETED)
        return "This order must be paid before it can move forward";
    return null;
};
const assertCanCancel = (order, statuses) => {
    const problem = cancelProblem(order, statuses);
    if (problem)
        throw new api_error_1.ApiError(400, problem);
};
exports.assertCanCancel = assertCanCancel;
const assertStatusChange = (order, code, statuses) => {
    const problem = statusProblem(order, code, statuses);
    if (problem)
        throw new api_error_1.ApiError(400, problem);
};
exports.assertStatusChange = assertStatusChange;
// Codes staff can choose next, in the order of the flow; cancelled comes last.
const nextStatuses = (order, statuses) => statuses
    .filter(({ code, isActive }) => isActive &&
    code !== order.status &&
    !statusProblem(order, code, statuses))
    .map(({ code }) => code)
    .sort((a, b) => a === order_entity_1.OrderStatus.CANCELLED
    ? 1
    : b === order_entity_1.OrderStatus.CANCELLED
        ? -1
        : isLater(a, b, statuses)
            ? 1
            : -1);
exports.nextStatuses = nextStatuses;
