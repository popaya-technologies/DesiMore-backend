import { EntityManager } from "typeorm";
import { Order, OrderStatus, PaymentStatus } from "../entities/order.entity";
import { OrderStatus as OrderStatusSetting } from "../entities/order-status.entity";
import { ApiError } from "../utils/api-error";

// The built-in steps in their fixed order. Orders only move forward.
const STEPS: string[] = [
  OrderStatus.PENDING,
  OrderStatus.CONFIRMED,
  OrderStatus.PROCESSING,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
];
const SHIPPED_STEP = STEPS.indexOf(OrderStatus.SHIPPED);
const CLOSED: string[] = [OrderStatus.CANCELLED, OrderStatus.REFUNDED];

type FlowOrder = Pick<Order, "status" | "paymentStatus" | "userId" | "total">;

export const loadOrderStatuses = (manager: EntityManager) =>
  manager.getRepository(OrderStatusSetting).find();

const sortOrderOf = (statuses: OrderStatusSetting[], code: string) =>
  statuses.find((status) => status.code === code)?.sortOrder ??
  STEPS.indexOf(code) + 1;

// A status an admin added comes after the last built-in step with a lower sort
// order. Delivered is always last, so a status sorted after it (or after
// Cancelled and Refunded) comes right before it and can still be delivered.
const position = (code: string, statuses: OrderStatusSetting[]) => {
  const step = STEPS.indexOf(code);
  if (step >= 0) return { step, sortOrder: -1 };
  const sortOrder = sortOrderOf(statuses, code);
  let previous = -1;
  for (let index = 0; index <= SHIPPED_STEP; index++)
    if (sortOrderOf(statuses, STEPS[index]) < sortOrder) previous = index;
  return { step: previous, sortOrder };
};

const isLater = (to: string, from: string, statuses: OrderStatusSetting[]) => {
  const a = position(to, statuses);
  const b = position(from, statuses);
  return a.step === b.step ? a.sortOrder > b.sortOrder : a.step > b.step;
};

// Shipped, delivered, or an added status sorted between the two. These orders are
// not cancelled and their stock does not come back by itself.
export const isSentOut = (code: string, statuses: OrderStatusSetting[]) => {
  if (STEPS.includes(code)) return STEPS.indexOf(code) >= SHIPPED_STEP;
  if (CLOSED.includes(code)) return false;
  return (
    position(code, statuses).step === SHIPPED_STEP &&
    sortOrderOf(statuses, code) < sortOrderOf(statuses, OrderStatus.DELIVERED)
  );
};

const cancelProblem = (order: FlowOrder, statuses: OrderStatusSetting[]) => {
  if (order.status === OrderStatus.REFUNDED)
    return "A refunded order cannot be changed";
  if (isSentOut(order.status, statuses))
    return "A shipped or delivered order cannot be cancelled, only refunded";
  if (order.paymentStatus === PaymentStatus.PROCESSING)
    return "The card payment is not confirmed yet, so this order cannot be cancelled";
  // An order with a total of 0 has no money to give back.
  if (
    order.paymentStatus === PaymentStatus.COMPLETED &&
    Number(order.total) > 0
  )
    return "This order cannot be cancelled; paid orders require a refund";
  return null;
};

const statusProblem = (
  order: FlowOrder,
  code: string,
  statuses: OrderStatusSetting[],
) => {
  if (order.status === OrderStatus.CANCELLED)
    return "Cancelled orders cannot be reopened";
  if (code === OrderStatus.CANCELLED) return cancelProblem(order, statuses);
  if (order.status === OrderStatus.REFUNDED)
    return "A refunded order cannot be changed";
  if (code === OrderStatus.REFUNDED)
    return "Use the payment refund to refund an order";
  if (!isLater(code, order.status, statuses))
    return "An order can only move forward to a later status";
  // Payment only matters until the order is sent out.
  if (isSentOut(order.status, statuses))
    return isSentOut(code, statuses)
      ? null
      : "An order that was sent out cannot go back to an earlier step";
  if (order.paymentStatus === PaymentStatus.REFUNDED)
    return "This order was refunded and can only be cancelled";
  // Guest payments are collected by hand, possibly on delivery.
  if (order.userId && order.paymentStatus !== PaymentStatus.COMPLETED)
    return "This order must be paid before it can move forward";
  return null;
};

export const assertCanCancel = (
  order: FlowOrder,
  statuses: OrderStatusSetting[],
) => {
  const problem = cancelProblem(order, statuses);
  if (problem) throw new ApiError(400, problem);
};

export const assertStatusChange = (
  order: FlowOrder,
  code: string,
  statuses: OrderStatusSetting[],
) => {
  const problem = statusProblem(order, code, statuses);
  if (problem) throw new ApiError(400, problem);
};

// Codes staff can choose next, in the order of the flow; cancelled comes last.
export const nextStatuses = (
  order: FlowOrder,
  statuses: OrderStatusSetting[],
) =>
  statuses
    .filter(
      ({ code, isActive }) =>
        isActive &&
        code !== order.status &&
        !statusProblem(order, code, statuses),
    )
    .map(({ code }) => code)
    .sort((a, b) =>
      a === OrderStatus.CANCELLED
        ? 1
        : b === OrderStatus.CANCELLED
          ? -1
          : isLater(a, b, statuses)
            ? 1
            : -1,
    );
