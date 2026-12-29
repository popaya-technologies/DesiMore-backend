import { plainToInstance } from "class-transformer";
import { validate, ValidationError } from "class-validator";
import { AppDataSource } from "../data-source";
import {
  CreateGuestOrderDto,
  GuestContactDto,
  MAX_AMOUNT,
} from "../dto/guest-order.dto";
import { OrderHistory } from "../entities/cancelled-order.entity";
import { Cart } from "../entities/cart.entity";
import { CartItem } from "../entities/cart-item.entity";
import { OrderItem } from "../entities/order-item.entity";
import { OrderStatus as OrderStatusSetting } from "../entities/order-status.entity";
import { Order, OrderStatus, PaymentStatus } from "../entities/order.entity";
import { ApiError } from "../utils/api-error";
import { generateOrderNumber } from "../utils/reference-number.util";
import { reserveCartInventory } from "./inventory.service";
import { resolvePricingContext, roundMoney } from "./product-pricing.service";

type Audit = Pick<
  OrderHistory,
  "createdBy" | "createdByName" | "createdByAccountType"
>;

const ADDRESS_FIELDS = ["address", "city", "state", "zipCode", "country"] as const;

// First readable message, e.g. "items.0.quantity must not be less than 1".
const firstMessage = (errors: ValidationError[], path = ""): string => {
  const [error] = errors;
  if (error.children?.length)
    return firstMessage(error.children, path + error.property + ".");
  return path + (Object.values(error.constraints ?? {})[0] ?? "is invalid");
};

const readInput = async (input: unknown): Promise<CreateGuestOrderDto> => {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new ApiError(400, "Invalid guest order data");
  const dto = plainToInstance(CreateGuestOrderDto, input);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
    validationError: { target: false, value: false },
  });
  if (errors.length) throw new ApiError(400, firstMessage(errors), errors);
  for (const item of dto.items)
    if (item.discountedPrice != null && item.discountedPrice > item.price)
      throw new ApiError(400, "Discounted price cannot be more than the price");
  return dto;
};

const contact = (from: GuestContactDto) => ({
  firstName: from.firstName,
  lastName: from.lastName,
  email: from.email || "",
  phone: from.phone,
});
const fullAddress = (from: GuestContactDto) => ({
  ...contact(from),
  address: from.address || "",
  city: from.city || "",
  state: from.state || "",
  zipCode: from.zipCode || "",
  country: from.country || "",
});

// An order handed over in person keeps the contact with an empty address, which
// is what marks it as a hand-over.
const readShippingAddress = (dto: CreateGuestOrderDto) => {
  const source = dto.shippingAddress ?? dto.billingAddress;
  if (dto.fulfillmentMethod === "handover")
    return fullAddress(contact(source));
  const missing = ADDRESS_FIELDS.filter((field) => !source[field]);
  if (missing.length)
    throw new ApiError(400, "Delivery needs: " + missing.join(", "));
  return fullAddress(source);
};

// Creates an order without a user, on behalf of a guest. Products follow the
// retail stock and option rules; prices, tax, shipping and discount are the
// amounts the admin entered.
export const createGuestOrder = async (input: unknown, audit: Audit) => {
  const dto = await readInput(input);
  const shippingAddress = readShippingAddress(dto);

  return AppDataSource.transaction(async (manager) => {
    const statuses = manager.getRepository(OrderStatusSetting);
    const status = dto.status
      ? await statuses.findOne({ where: { code: dto.status, isActive: true } })
      : await statuses.findOne({ where: { isDefault: true, isActive: true } });
    if (dto.status && !status)
      throw new ApiError(400, "Select an enabled order status");
    const statusCode = (status?.code ?? OrderStatus.PENDING) as OrderStatus;
    if ([OrderStatus.CANCELLED, OrderStatus.REFUNDED].includes(statusCode))
      throw new ApiError(400, "A new order cannot be cancelled or refunded");

    // The cart is never saved; it only runs the retail stock and option checks.
    const cart = manager.getRepository(Cart).create({ items: [] });
    cart.items = dto.items.map((item) =>
      manager.getRepository(CartItem).create({
        productId: item.productId,
        quantity: item.quantity,
        selectedOptions: item.selectedOptions ?? [],
      }),
    );
    const inventoryReservations = await reserveCartInventory(
      manager,
      cart,
      await resolvePricingContext(manager, null, false),
    );

    const items = cart.items.map((item, index) => {
      const { price, discountedPrice = null } = dto.items[index];
      return manager.getRepository(OrderItem).create({
        productId: item.productId,
        productName: item.product.title,
        productImages: item.product.images ?? [],
        quantity: item.quantity,
        price,
        discountedPrice,
        total: roundMoney((discountedPrice ?? price) * item.quantity),
        selectedOptions: item.selectedOptions,
      });
    });
    const subtotal = roundMoney(items.reduce((sum, i) => sum + i.total, 0));
    const tax = dto.tax ?? 0;
    const discount = dto.discount ?? 0;
    const shipping =
      dto.fulfillmentMethod === "handover" ? 0 : (dto.shipping ?? 0);
    if (discount > subtotal)
      throw new ApiError(400, "Discount cannot be more than the subtotal");
    const total = roundMoney(subtotal - discount + shipping + tax);
    if (subtotal > MAX_AMOUNT || total > MAX_AMOUNT)
      throw new ApiError(400, "Order total exceeds the supported limit");

    const order = await manager.getRepository(Order).save(
      manager.getRepository(Order).create({
        userId: null,
        orderNumber: await generateOrderNumber(manager),
        items,
        subtotal,
        tax,
        shipping,
        discount,
        total,
        status: statusCode,
        paymentStatus: dto.paymentStatus as PaymentStatus,
        paymentMethod: dto.paymentMethod,
        transactionId: dto.transactionId || null,
        billingAddress: fullAddress(dto.billingAddress),
        shippingAddress,
        notes: dto.customerNote || null,
        inventoryReservations,
      }),
    );
    // Records who created the order, with the admin's private note.
    await manager.getRepository(OrderHistory).save(
      manager.getRepository(OrderHistory).create({
        orderId: order.id,
        previousStatus: null,
        status: statusCode,
        comment: dto.adminNote || "",
        ...audit,
      }),
    );
    return manager
      .getRepository(Order)
      .findOne({ where: { id: order.id }, relations: ["items"] });
  });
};
