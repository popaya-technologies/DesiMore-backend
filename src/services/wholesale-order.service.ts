import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { AppDataSource } from "../data-source";
import { Cart, CartType } from "../entities/cart.entity";
import { CartItem } from "../entities/cart-item.entity";
import { User } from "../entities/user.entity";
import {
  WholesaleOrderRequest,
  WholesaleOrderRequestStatus,
} from "../entities/wholesale-order-request.entity";
import { WholesaleOrderItem } from "../entities/wholesale-order-item.entity";
import { CreateWholesaleOrderRequestDto } from "../dto/wholesale-order.dto";
import { ApiError } from "../utils/api-error";
import { assertCartValid, cartRelations, repriceCart } from "./cart.service";
import {
  releaseInventory,
  reserveWholesaleStock,
  wholesaleStockLines,
  WholesaleStockLine,
} from "./inventory.service";
import { Product } from "../entities/product.entity";
import { In } from "typeorm";
import { generateWholesaleRequestNumber } from "../utils/reference-number.util";
import { roundMoney, freight, resolvePricingContext } from "./product-pricing.service";
const TRANSITIONS: Record<
  WholesaleOrderRequestStatus,
  WholesaleOrderRequestStatus[]
> = {
  [WholesaleOrderRequestStatus.PENDING]: [
    WholesaleOrderRequestStatus.APPROVED,
    WholesaleOrderRequestStatus.REJECTED,
  ],
  [WholesaleOrderRequestStatus.APPROVED]: [
    WholesaleOrderRequestStatus.PROCESSING,
    WholesaleOrderRequestStatus.DELIVERED,
    WholesaleOrderRequestStatus.REJECTED,
  ],
  [WholesaleOrderRequestStatus.PROCESSING]: [
    WholesaleOrderRequestStatus.DELIVERED,
    WholesaleOrderRequestStatus.REJECTED,
  ],
  [WholesaleOrderRequestStatus.REJECTED]: [],
  [WholesaleOrderRequestStatus.DELIVERED]: [],
};
export const wholesaleNextStatuses = (status: WholesaleOrderRequestStatus) =>
  TRANSITIONS[status] ?? [];

// Places a request without checking or taking stock; that happens on approval.
export const createWholesaleRequest = async (userId: string, input: any) => {
  const dto = plainToInstance(CreateWholesaleOrderRequestDto, input);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
    validationError: { target: false, value: false },
  });
  if (errors.length || !dto.shippingAddress)
    throw new ApiError(400, "Invalid wholesale request", errors);
  return AppDataSource.transaction(async (manager) => {
    const user = await manager
      .getRepository(User)
      .findOneOrFail({
        where: { id: userId },
        lock: { mode: "pessimistic_write" },
      });
    const cart = await manager
      .getRepository(Cart)
      .findOne({
        where: dto.cartId
          ? { id: dto.cartId, userId }
          : { userId, type: CartType.REGULAR },
        relations: cartRelations,
      });
    if (!cart?.items.length) throw new ApiError(400, "Cart is empty");
    assertCartValid(
      repriceCart(
        cart,
        await resolvePricingContext(manager, user.customerGroupId, true),
      ),
    );
    const request = manager.getRepository(WholesaleOrderRequest).create({
      userId,
      requestNumber: await generateWholesaleRequestNumber(manager),
      shippingAddress: dto.shippingAddress,
      billingAddress: dto.billingAddress || dto.shippingAddress,
      notes: dto.notes || null,
      status: WholesaleOrderRequestStatus.PENDING,
      inventoryReservations: [],
    });
    request.items = cart.items.map((item) => {
      const row = manager.getRepository(WholesaleOrderItem).create({
        productId: item.productId,
        productName: item.product.title,
        productImages: item.product.images,
        requestedBoxes: item.quantity,
        wholesaleOrderQuantity: item.product.wholesaleOrderQuantity,
        unitsPerCarton: item.product.unitsPerCarton,
        wholesalePrice: item.product.wholesalePrice,
        effectivePricePerCarton: item.price,
        selectedOptions: item.selectedOptions,
      });
      row.calculateTotals();
      return row;
    });
    request.subtotal = roundMoney(
      request.items.reduce((sum, item) => sum + item.total, 0),
    );
    request.discount = roundMoney(request.subtotal * 0.02);
    request.tax = 0;
    const discounted = Math.max(0, request.subtotal - request.discount);
    request.shipping = cart.items.some(
      (i) => i.product.wholesaleRequiresShipping !== false,
    )
      ? freight(discounted)
      : 0;
    request.total = roundMoney(discounted + request.shipping);
    await manager.getRepository(WholesaleOrderRequest).save(request);
    await manager.getRepository(CartItem).delete({ cartId: cart.id });
    cart.items = [];
    cart.calculateTotal();
    await manager.getRepository(Cart).save(cart);
    return manager
      .getRepository(WholesaleOrderRequest)
      .findOne({ where: { id: request.id }, relations: ["items"] });
  });
};
// Boxes needed and left per product for a pending request, so an admin can see
// shortages before approving. Null once stock was taken or the request is closed.
export const getWholesaleStock = async (
  id: string,
): Promise<WholesaleStockLine[] | null> => {
  const request = await AppDataSource.getRepository(WholesaleOrderRequest)
    .createQueryBuilder("request")
    .addSelect("request.inventoryReservations")
    .leftJoinAndSelect("request.items", "item")
    .where("request.id = :id", { id })
    .getOne();
  if (
    request?.status !== WholesaleOrderRequestStatus.PENDING ||
    request.inventoryReservations?.length
  )
    return null;
  const products = await AppDataSource.getRepository(Product).find({
    where: { id: In(request.items.map((item) => item.productId)) },
    relations: ["options"],
  });
  return wholesaleStockLines(
    request.items,
    new Map(products.map((product) => [product.id, product])),
  );
};
export const changeWholesaleStatus = async (
  id: string,
  status: WholesaleOrderRequestStatus,
  adminNotes?: string,
  incrementStock = false,
) =>
  AppDataSource.transaction(async (manager) => {
    const repo = manager.getRepository(WholesaleOrderRequest);
    const request = await repo
      .createQueryBuilder("request")
      .addSelect("request.inventoryReservations")
      .where("request.id = :id", { id })
      .setLock("pessimistic_write")
      .getOne();
    if (!request) throw new ApiError(404, "Wholesale request not found");
    const changed = request.status !== status;
    if (changed && !TRANSITIONS[request.status].includes(status))
      throw new ApiError(
        400,
        `Cannot change a wholesale request from ${request.status} to ${status}`,
      );
    if (
      status === WholesaleOrderRequestStatus.REJECTED &&
      (changed || adminNotes !== undefined) &&
      !adminNotes?.trim()
    )
      throw new ApiError(400, "adminNotes is required when rejecting a request");
    // Requests placed while stock was still taken at placement already hold it.
    if (
      changed &&
      status === WholesaleOrderRequestStatus.APPROVED &&
      !request.inventoryReservations?.length
    )
      request.inventoryReservations = await reserveWholesaleStock(
        manager,
        await manager
          .getRepository(WholesaleOrderItem)
          .findBy({ requestId: id }),
        incrementStock,
      );
    if (changed && status === WholesaleOrderRequestStatus.REJECTED) {
      await releaseInventory(manager, request.inventoryReservations || []);
      request.inventoryReservations = [];
    }
    request.status = status;
    // Hidden control characters are removed (line breaks and tabs are kept).
    if (adminNotes !== undefined)
      request.adminNotes =
        adminNotes.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim() || null;
    await repo.save(request);
    return repo.findOne({ where: { id }, relations: ["items"] });
  });
