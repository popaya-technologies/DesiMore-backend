import { EntityManager } from "typeorm";
import { Cart } from "../entities/cart.entity";
import { GiftVoucher } from "../entities/gift_voucher.entity";
import { Order } from "../entities/order.entity";
import { ApiError } from "../utils/api-error";
import { roundMoney } from "./product-pricing.service";

export type GiftVoucherCalculation = {
  voucherId: string;
  voucherCode: string;
  amount: number;
  discount: number;
  remainingBalance: number;
};

export const calculateGiftVoucher = async (
  manager: EntityManager,
  code: string,
  cart: Cart,
  existingDiscount = 0,
  lock = false,
): Promise<GiftVoucherCalculation> => {
  const normalizedCode = String(code || "").trim().toUpperCase();
  if (!normalizedCode) throw new ApiError(400, "Enter a gift voucher code");

  const query = manager
    .getRepository(GiftVoucher)
    .createQueryBuilder("voucher")
    .where("UPPER(voucher.code) = :code", { code: normalizedCode });
  if (lock) query.setLock("pessimistic_write");
  const voucher = await query.getOne();
  if (!voucher) throw new ApiError(404, "Gift voucher code is invalid");
  if (!voucher.isActive) throw new ApiError(400, "Gift voucher is not active");

  const amount = roundMoney(Number(voucher.amount || 0));
  if (amount <= 0) throw new ApiError(400, "Gift voucher has no remaining balance");
  const subtotal = roundMoney(
    (cart.items || []).reduce(
      (sum, item) => sum + Number(item.price) * item.quantity,
      0,
    ),
  );
  if (subtotal <= 0) throw new ApiError(400, "Cart is empty");
  const payableSubtotal = roundMoney(Math.max(0, subtotal - existingDiscount));
  const discount = roundMoney(Math.min(amount, payableSubtotal));

  return {
    voucherId: voucher.id,
    voucherCode: voucher.code,
    amount,
    discount,
    remainingBalance: roundMoney(amount - discount),
  };
};

const lockOrderVoucher = (manager: EntityManager, order: Order) =>
  manager
    .getRepository(GiftVoucher)
    .createQueryBuilder("voucher")
    .where("UPPER(voucher.code) = :code", {
      code: order.giftVoucherCode.toUpperCase(),
    })
    .setLock("pessimistic_write")
    .getOne();

const addToVoucher = async (
  manager: EntityManager,
  order: Order,
  amount: number,
) => {
  const voucher = await lockOrderVoucher(manager, order);
  if (!voucher) return false;
  const balance = Number(voucher.amount);
  voucher.amount = roundMoney(balance + amount);
  // Spending the last balance disables a voucher; one with balance left was
  // disabled by an admin and stays disabled.
  if (balance <= 0) voucher.isActive = true;
  await manager.getRepository(GiftVoucher).save(voucher);
  return true;
};

// Puts the amount an order used back on its voucher, once. The caller holds the
// order lock and saves the order.
export const returnGiftVoucher = async (
  manager: EntityManager,
  order: Order,
) => {
  if (!order.giftVoucherCode || !(Number(order.giftVoucherAmount) > 0)) return;
  if (order.giftVoucherReturned) return;
  if (!(await addToVoucher(manager, order, Number(order.giftVoucherAmount)))) return;
  order.giftVoucherReturned = true;
};

// Takes a returned amount off the voucher again when the order is paid after all.
export const retakeGiftVoucher = async (
  manager: EntityManager,
  order: Order,
) => {
  if (!order.giftVoucherReturned) return;
  const used = Number(order.giftVoucherAmount);
  const voucher = await lockOrderVoucher(manager, order);
  if (!voucher?.isActive || Number(voucher.amount) < used)
    throw new ApiError(
      409,
      "The gift voucher on this order can no longer be used. Please place a new order.",
    );
  voucher.amount = roundMoney(Number(voucher.amount) - used);
  voucher.isActive = voucher.amount > 0;
  await manager.getRepository(GiftVoucher).save(voucher);
  order.giftVoucherReturned = false;
};
