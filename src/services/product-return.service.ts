import { ClassConstructor, plainToInstance } from "class-transformer";
import { isUUID, validate, ValidationError } from "class-validator";
import { In } from "typeorm";
import { AppDataSource } from "../data-source";
import { CreateProductReturnDto, UpdateProductReturnDto } from "../dto/product-return.dto";
import { OrderItem } from "../entities/order-item.entity";
import { Order, OrderStatus } from "../entities/order.entity";
import { ProductReturnItem } from "../entities/product-return-item.entity";
import { ProductReturn } from "../entities/product-return.entity";
import { Product } from "../entities/product.entity";
import { ApiError } from "../utils/api-error";

const firstMessage = ([error]: ValidationError[]): string =>
  error.constraints
    ? Object.values(error.constraints)[0]
    : firstMessage(error.children ?? []);

const validated = async <T extends object>(type: ClassConstructor<T>, input: unknown) => {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new ApiError(400, "Invalid return data");
  const dto = plainToInstance(type, input);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
    validationError: { target: false, value: false },
  });
  if (errors.length) throw new ApiError(400, firstMessage(errors), errors);
  return dto;
};

const validateId = (id: string) => {
  if (!isUUID(id)) throw new ApiError(400, "Invalid identifier");
};

const optionsLabel = (item: OrderItem) =>
  (item.selectedOptions ?? [])
    .map(({ name, values, text }) => {
      const value = values?.length
        ? values.join(", ")
        : text?.startsWith("/uploads/")
          ? "Uploaded file"
          : text;
      return value ? (name || "Option") + ": " + value : "";
    })
    .filter(Boolean)
    .join(", ") || null;

export const getReturnableOrder = async (id: string) => {
  validateId(id);
  const order = await AppDataSource.getRepository(Order).findOne({
    where: { id },
    relations: ["items"],
  });
  if (!order) throw new ApiError(404, "Order not found");
  const contact = order.billingAddress ?? order.shippingAddress;
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    createdAt: order.createdAt,
    customer: {
      name: [contact?.firstName, contact?.lastName].filter(Boolean).join(" "),
      email: contact?.email ?? "",
      phone: contact?.phone ?? "",
    },
    items: order.items.map((item) => ({
      id: item.id,
      productName: item.productName,
      options: optionsLabel(item),
      quantity: item.quantity,
    })),
  };
};

export const getProductReturn = async (id: string) => {
  validateId(id);
  const productReturn = await AppDataSource.getRepository(ProductReturn).findOne({
    where: { id },
    relations: ["items"],
  });
  if (!productReturn) throw new ApiError(404, "Product return not found");
  return productReturn;
};

export const createProductReturn = async (input: unknown) => {
  const dto = await validated(CreateProductReturnDto, input);
  return AppDataSource.transaction(async (manager) => {
    const order = await manager.getRepository(Order).findOne({
      where: { id: dto.orderId },
      relations: ["items"],
    });
    if (!order) throw new ApiError(404, "Order not found");
    if (order.status !== OrderStatus.DELIVERED)
      throw new ApiError(400, "Only a delivered order can be returned");

    const products = await manager.getRepository(Product).find({
      where: { id: In(order.items.map(({ productId }) => productId)) },
      select: ["id", "model"],
      withDeleted: true,
    });
    const items = dto.items.map((row) => {
      const item = order.items.find(({ id }) => id === row.orderItemId);
      if (!item) throw new ApiError(400, "An item is not part of this order");
      if (row.quantity > item.quantity)
        throw new ApiError(400, "Return quantity exceeds the purchased quantity");
      return manager.getRepository(ProductReturnItem).create({
        orderItemId: item.id,
        productName: item.productName,
        model: products.find(({ id }) => id === item.productId)?.model ?? null,
        options: optionsLabel(item),
        quantity: row.quantity,
        returnReason: row.returnReason?.trim() || null,
        opened: row.opened ?? false,
      });
    });

    const contact = order.billingAddress ?? order.shippingAddress;
    const [first] = items;
    const repository = manager.getRepository(ProductReturn);
    return repository.save(repository.create({
      linkedOrderId: order.id,
      orderId: order.orderNumber,
      orderDate: order.createdAt,
      firstName: contact?.firstName?.slice(0, 255) ?? "",
      lastName: contact?.lastName?.slice(0, 255) ?? "",
      customer: [contact?.firstName, contact?.lastName].filter(Boolean).join(" ").slice(0, 255) || null,
      email: (contact?.email || order.shippingAddress?.email || "").slice(0, 255),
      telephone: contact?.phone?.slice(0, 50) || null,
      product: items.map(({ productName }) => productName).join(", ").slice(0, 500),
      model: first.model?.slice(0, 255) ?? "",
      quantity: items.reduce((total, item) => total + item.quantity, 0),
      returnReason: first.returnReason,
      opened: items.some((item) => item.opened),
      comment: dto.comment?.trim() || null,
      returnStatus: dto.returnStatus.trim(),
      items,
    }));
  });
};

export const updateProductReturn = async (id: string, input: unknown) => {
  validateId(id);
  const dto = await validated(UpdateProductReturnDto, input);
  const result = await AppDataSource.getRepository(ProductReturn).update(id, {
    returnStatus: dto.returnStatus.trim(),
  });
  if (!result.affected) throw new ApiError(404, "Product return not found");
  return getProductReturn(id);
};

export const deleteProductReturn = async (id: string) => {
  validateId(id);
  const result = await AppDataSource.getRepository(ProductReturn).delete(id);
  if (!result.affected) throw new ApiError(404, "Product return not found");
};
