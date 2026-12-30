import { EntityManager } from "typeorm";
import { Product } from "../entities/product.entity";
import { ProductOption } from "../entities/product-option.entity";
import { Cart } from "../entities/cart.entity";
import { WholesaleOrderItem } from "../entities/wholesale-order-item.entity";
import { assertCartValid, repriceCart } from "./cart.service";
import { PricingContext, computeInStock } from "./product-pricing.service";
import { ApiError } from "../utils/api-error";
export interface InventoryReservation {
  productId: string;
  quantity: number;
  wholesale: boolean;
  productDeducted: boolean;
  optionValueIds: string[];
}
// Locks live products, in id order so concurrent requests cannot deadlock, and
// loads their options. Deleted products are left out.
const lockProducts = async (manager: EntityManager, productIds: string[]) => {
  const products = new Map<string, Product>();
  for (const id of [...new Set(productIds)].sort()) {
    const product = await manager
      .getRepository(Product)
      .findOne({ where: { id }, lock: { mode: "pessimistic_write" } });
    if (!product) continue;
    product.options = await manager
      .getRepository(ProductOption)
      .findBy({ productId: id });
    products.set(id, product);
  }
  return products;
};
const saveStock = async (
  manager: EntityManager,
  products: Iterable<Product>,
) => {
  for (const product of products) {
    await manager.getRepository(Product).save(product);
    if (product.options.length)
      await manager.getRepository(ProductOption).save(product.options);
  }
};
// Takes the selected option values out of stock and returns the ids deducted.
const deductOptions = (
  product: Product,
  selections: { optionId: string; valueIds?: string[] }[],
  quantity: number,
) => {
  const deducted: string[] = [];
  for (const selection of selections || []) {
    const option = product.options.find((o) => o.id === selection.optionId);
    for (const id of selection.valueIds || []) {
      const value = option?.values.find((v) => v.id === id);
      if (value?.subtractStock) {
        value.quantity -= quantity;
        deducted.push(id);
      }
    }
  }
  return deducted;
};
// Validates a retail cart and takes its items out of stock.
export const reserveCartInventory = async (
  manager: EntityManager,
  cart: Cart,
  pricing: PricingContext,
): Promise<InventoryReservation[]> => {
  const products = await lockProducts(
    manager,
    cart.items.map((i) => i.productId),
  );
  for (const [id, product] of products) {
    const load = (relation: "discounts" | "categories") =>
      manager
        .getRepository(Product)
        .createQueryBuilder("product")
        .relation(Product, relation)
        .of(id)
        .loadMany();
    product.discounts = await load("discounts");
    // Checkout checks coupons limited to categories against these.
    product.categories = await load("categories");
  }
  for (const item of cart.items) {
    item.product = products.get(item.productId);
    if (!item.product) throw new ApiError(400, "Product no longer exists");
  }
  assertCartValid(repriceCart(cart, pricing));
  const reservations: InventoryReservation[] = [];
  for (const item of cart.items) {
    const product = item.product;
    const productDeducted = product.subtractStock !== false;
    if (productDeducted) {
      product.quantity = String(Number(product.quantity) - item.quantity);
      product.inStock = computeInStock(product);
    }
    reservations.push({
      productId: product.id,
      quantity: item.quantity,
      wholesale: false,
      productDeducted,
      optionValueIds: deductOptions(
        product,
        item.selectedOptions,
        item.quantity,
      ),
    });
  }
  await saveStock(manager, products.values());
  return reservations;
};
// Boxes needed and left for a product, or for one of its option values that
// tracks its own stock.
export interface WholesaleStockLine {
  productId: string;
  productName: string;
  option: { id: string; name: string; valueId: string; value: string } | null;
  needed: number;
  available: number;
  short: number;
  // The product was deleted, so the request can only be rejected.
  deleted: boolean;
}
type WholesaleStockItem = Pick<
  WholesaleOrderItem,
  "productId" | "productName" | "requestedBoxes" | "selectedOptions"
>;
// Adds up the boxes of all items per product and per option value.
export const wholesaleStockLines = (
  items: WholesaleStockItem[],
  products: Map<string, Product>,
): WholesaleStockLine[] => {
  const lines = new Map<string, WholesaleStockLine>();
  const need = (
    key: string,
    boxes: number,
    line: Omit<WholesaleStockLine, "needed" | "short">,
  ) => {
    const current = lines.get(key) ?? { ...line, needed: 0, short: 0 };
    current.needed += boxes;
    current.short = Math.max(0, current.needed - current.available);
    lines.set(key, current);
  };
  for (const item of items) {
    const product = products.get(item.productId);
    const common = {
      productId: item.productId,
      productName: item.productName,
      deleted: !product,
    };
    need(item.productId, item.requestedBoxes, {
      ...common,
      option: null,
      available: product?.wholesaleQuantity ?? 0,
    });
    for (const selection of item.selectedOptions || []) {
      const option = product?.options.find((o) => o.id === selection.optionId);
      for (const id of selection.valueIds || []) {
        const value = option?.values.find((v) => v.id === id);
        if (value?.subtractStock)
          need(item.productId + ":" + id, item.requestedBoxes, {
            ...common,
            option: {
              id: option.id,
              name: option.name,
              valueId: id,
              value: value.value,
            },
            available: value.quantity,
          });
      }
    }
  }
  return [...lines.values()];
};
// Takes the boxes of a wholesale request out of stock when it is approved. If
// there are not enough, it fails with the shortages, or first adds exactly the
// missing boxes when incrementStock is set.
export const reserveWholesaleStock = async (
  manager: EntityManager,
  items: WholesaleStockItem[],
  incrementStock: boolean,
): Promise<InventoryReservation[]> => {
  const products = await lockProducts(
    manager,
    items.map((item) => item.productId),
  );
  const stock = wholesaleStockLines(items, products);
  if (stock.some((line) => line.deleted))
    throw new ApiError(
      409,
      "A product in this request was deleted. The request can only be rejected.",
      { code: "PRODUCT_DELETED", stock },
    );
  const shortages = stock.filter((line) => line.short > 0);
  if (shortages.length && !incrementStock)
    throw new ApiError(409, "Not enough wholesale stock to approve", {
      code: "INSUFFICIENT_STOCK",
      stock,
    });
  for (const line of shortages) {
    const product = products.get(line.productId);
    if (!line.option) product.wholesaleQuantity += line.short;
    else
      product.options
        .find((o) => o.id === line.option.id)
        .values.find((v) => v.id === line.option.valueId).quantity +=
        line.short;
  }
  const reservations = items.map((item) => {
    const product = products.get(item.productId);
    product.wholesaleQuantity -= item.requestedBoxes;
    return {
      productId: product.id,
      quantity: item.requestedBoxes,
      wholesale: true,
      productDeducted: true,
      optionValueIds: deductOptions(
        product,
        item.selectedOptions,
        item.requestedBoxes,
      ),
    };
  });
  await saveStock(manager, products.values());
  return reservations;
};
export const releaseInventory = async (
  manager: EntityManager,
  reservations: InventoryReservation[],
) => {
  for (const id of [...new Set(reservations.map((r) => r.productId))].sort()) {
    const product = await manager
      .getRepository(Product)
      .findOne({ where: { id }, lock: { mode: "pessimistic_write" } });
    if (!product) continue;
    const options = await manager
      .getRepository(ProductOption)
      .findBy({ productId: id });
    for (const row of reservations.filter((r) => r.productId === id)) {
      if (row.productDeducted) {
        if (row.wholesale) product.wholesaleQuantity += row.quantity;
        else {
          product.quantity = String(Number(product.quantity) + row.quantity);
          product.inStock = computeInStock(product);
        }
      }
      for (const option of options)
        for (const value of option.values)
          if (row.optionValueIds.includes(value.id))
            value.quantity += row.quantity;
    }
    await manager.getRepository(Product).save(product);
    if (options.length)
      await manager.getRepository(ProductOption).save(options);
  }
};
