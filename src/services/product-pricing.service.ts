import { EntityManager } from "typeorm";
import { Product } from "../entities/product.entity";
import { Store } from "../entities/store.entity";
import { SelectedOptionDto } from "../dto/selected-option.dto";
import { ApiError } from "../utils/api-error";
import { isISO8601 } from "class-validator";
import { findDefaultCustomerGroupId } from "./customer-group.service";

// The account's role decides the wholesale channel (wholesale price, stock, minimums).
export const isWholesaler = (user: any) =>
  user?.userRole === "wholesaler" ||
  user?.roles?.some((r) => r.name === "wholesaler");

// A product is sold wholesale only when it has a wholesale price above 0.
export const isSoldWholesale = (
  product: Pick<Product, "wholesalePrice"> | null | undefined,
) => Number(product?.wholesalePrice) > 0;

// Which channel a cart is priced in, and which customer group's discounts apply.
export interface PricingContext {
  wholesale: boolean;
  // Group whose discounts apply to the shopper's own prices.
  customerGroupId: string | null;
  // Group whose discounts apply to the cart's wholesale summary.
  wholesaleGroupId: string | null;
  // Skips stock checks. Always true for wholesale, where an admin checks stock
  // when approving the request; for retail it is the store "stockCheckout" setting.
  allowOutOfStockCheckout: boolean;
}

// A product whose stock is not tracked (subtractStock off) is always in stock.
export const computeInStock = (
  product: Pick<Product, "subtractStock" | "quantity">,
) => product.subtractStock === false || Number(product.quantity) > 0;

// The main (first created) store's stock options.
export const loadStoreStockSettings = async (
  manager: EntityManager,
): Promise<{ displayStock: boolean; stockCheckout: boolean }> => {
  const [store] = await manager.getRepository(Store).find({
    select: ["id", "displayStock", "stockCheckout"],
    order: { createdAt: "ASC" },
    take: 1,
  });
  return {
    displayStock: store?.displayStock === true,
    stockCheckout: store?.stockCheckout === true,
  };
};

// Uses the account's own group; an account without one falls back to the
// default "Customer" / "Wholesaler" group for its channel.
export const resolvePricingContext = async (
  manager: EntityManager,
  customerGroupId: string | null | undefined,
  wholesale: boolean,
): Promise<PricingContext> => {
  const ownGroupId =
    customerGroupId ??
    (await findDefaultCustomerGroupId(wholesale ? "wholesaler" : "customer", manager));
  return {
    wholesale,
    customerGroupId: ownGroupId,
    wholesaleGroupId: wholesale
      ? ownGroupId
      : await findDefaultCustomerGroupId("wholesaler", manager),
    allowOutOfStockCheckout:
      wholesale || (await loadStoreStockSettings(manager)).stockCheckout,
  };
};

// Pricing context for an authenticated request's user.
export const pricingContextFor = (manager: EntityManager, user: any) =>
  resolvePricingContext(manager, user?.customerGroupId, isWholesaler(user));
export const roundMoney = (value: number) =>
  Math.round((value + Number.EPSILON) * 100) / 100;
// Weights keep up to 3 decimals.
export const roundWeight = (value: number) =>
  Math.round((value + Number.EPSILON) * 1000) / 1000;
export const freight = (value: number) =>
  value >= 3500
    ? 0
    : value >= 3000
      ? 75
      : value >= 2500
        ? 95
        : value >= 1500
          ? 125
          : value >= 1200
            ? 150
            : value > 0
              ? 199
              : 0;
// Retail price without customer group discounts. An empty discounted price
// means the product has no discount; 0 means it is free.
export const retailPrice = (
  product: Pick<Product, "price" | "discountPrice">,
) =>
  product.discountPrice === null || product.discountPrice === undefined
    ? product.price
    : product.discountPrice;
export const effectivePrice = (
  product: Product,
  quantity: number,
  wholesale = false,
  customerGroupId: string | null = null,
  today = new Date().toISOString().slice(0, 10),
) => {
  const rules = (product.discounts || []).filter(
    (d) =>
      customerGroupId !== null &&
      d.customerGroupId === customerGroupId &&
      quantity >= d.quantity &&
      (!d.dateStart || d.dateStart <= today) &&
      (!d.dateEnd || d.dateEnd >= today),
  );
  // Largest applicable quantity break, then lowest priority number, then lowest price.
  rules.sort(
    (a, b) =>
      b.quantity - a.quantity ||
      a.priority - b.priority ||
      Number(a.price) - Number(b.price),
  );
  const price = rules.length
    ? Number(rules[0].price)
    : Number(
        wholesale
          ? product.wholesalePrice
          : retailPrice(product),
      );
  if (wholesale && !isSoldWholesale(product))
    throw new ApiError(400, "Product is not available for wholesale");
  if (!Number.isFinite(price) || price < 0)
    throw new ApiError(400, "Invalid product price");
  return price;
};
export const quoteProduct = (
  product: Product,
  quantity: number,
  selected: SelectedOptionDto[] = [],
  wholesale = false,
  customerGroupId: string | null = null,
  allowOutOfStock = false,
) => {
  const today = new Date().toISOString().slice(0, 10);
  if (!product || !product.isActive)
    throw new ApiError(400, "Product is unavailable");
  const date = wholesale
    ? product.wholesaleDateAvailable
    : product.dateAvailable;
  if (date && date > today)
    throw new ApiError(400, "Product is not available yet");
  const minimum =
    (wholesale ? product.wholesaleMinimumQuantity : product.minimumQuantity) ??
    1;
  if (!Number.isInteger(quantity) || quantity < minimum)
    throw new ApiError(400, "Minimum quantity is " + minimum);
  if (!allowOutOfStock) {
    if (!computeInStock(product))
      throw new ApiError(400, "Product is out of stock");
    const available = Number(product.quantity);
    if (
      product.subtractStock !== false &&
      (!Number.isFinite(available) || quantity > available)
    )
      throw new ApiError(400, "Insufficient stock");
  }
  const options = product.options || [];
  if (new Set(selected.map((s) => s.optionId)).size !== selected.length)
    throw new ApiError(400, "Duplicate option selection");
  if (selected.some((s) => !options.some((o) => o.id === s.optionId)))
    throw new ApiError(400, "Unknown product option");
  let adjustment = 0,
    weight = 0;
  const snapshot = [];
  for (const option of options) {
    const selection = selected.find((s) => s.optionId === option.id);
    const choice = ["checkbox", "select", "radio"].includes(option.type);
    const ids = selection?.valueIds || [];
    const text = selection?.text?.trim();
    if (choice && text)
      throw new ApiError(400, "Choice option cannot contain text");
    if (!choice && ids.length)
      throw new ApiError(400, "Text option cannot contain value IDs");
    if (option.required && (choice ? !ids.length : !text))
      throw new ApiError(400, "Required option: " + option.name);
    if (!selection || (choice ? !ids.length : !text)) continue;
    if (
      new Set(ids).size !== ids.length ||
      (option.type !== "checkbox" && ids.length > 1)
    )
      throw new ApiError(400, "Invalid option selection");
    if (!choice && ["date", "time", "datetime"].includes(option.type)) {
      const valid =
        option.type === "time"
          ? /^([01]\d|2[0-3]):[0-5]\d$/.test(text)
          : option.type === "date"
            ? /^\d{4}-\d{2}-\d{2}$/.test(text) &&
              isISO8601(text, { strict: true })
            : isISO8601(text, { strict: true });
      if (!valid) throw new ApiError(400, "Invalid date/time option");
    }
    let priceDelta = 0,
      weightDelta = 0;
    const values = ids.map((id) => {
      const value = option.values.find((v) => v.id === id);
      if (!value) throw new ApiError(400, "Unknown option value");
      if (!allowOutOfStock && value.subtractStock && quantity > value.quantity)
        throw new ApiError(400, "Insufficient option stock");
      priceDelta += (value.pricePrefix === "-" ? -1 : 1) * Number(value.price);
      weightDelta +=
        (value.weightPrefix === "-" ? -1 : 1) * Number(value.weight);
      return value.value;
    });
    adjustment += priceDelta;
    weight += weightDelta;
    snapshot.push({
      optionId: option.id,
      name: option.name,
      ...(choice ? { valueIds: ids, values } : { text }),
      priceAdjustment: roundMoney(priceDelta),
      weightAdjustment: roundWeight(weightDelta),
    });
  }
  const price = roundMoney(
    effectivePrice(product, quantity, wholesale, customerGroupId) + adjustment,
  );
  if (price < 0)
    throw new ApiError(400, "Option adjustments produce a negative price");
  return {
    price,
    selectedOptions: snapshot,
    weight: roundWeight(
      Number(wholesale ? product.wholesaleWeight || 0 : product.weight || 0) +
        weight,
    ),
    requiresShipping: wholesale
      ? product.wholesaleRequiresShipping !== false
      : product.requiresShipping !== false,
  };
};
export const selectionKey = (selections: SelectedOptionDto[] = []) =>
  JSON.stringify(
    selections
      .map((s) => ({
        optionId: s.optionId,
        valueIds: [...(s.valueIds || [])].sort(),
        text: s.text?.trim() || "",
      }))
      .sort((a, b) => a.optionId.localeCompare(b.optionId)),
  );
