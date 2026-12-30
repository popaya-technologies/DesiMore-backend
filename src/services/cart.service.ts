import { EntityManager } from "typeorm";
import { AppDataSource } from "../data-source";
import { Cart, CartType } from "../entities/cart.entity";
import { CartItem } from "../entities/cart-item.entity";
import { Product } from "../entities/product.entity";
import { User } from "../entities/user.entity";
import { ApiError } from "../utils/api-error";
import {
  quoteProduct,
  pricingContextFor,
  PricingContext,
  selectionKey,
  effectivePrice,
  isSoldWholesale,
  freight,
  roundMoney,
} from "./product-pricing.service";
import { SelectedOptionDto } from "../dto/selected-option.dto";
export const cartRelations = [
  "items",
  "items.product",
  "items.product.options",
  "items.product.discounts",
  "items.product.categories",
];
export const cartSummary = (cart: Cart) => ({
  ...cart,
  wholesaleSummary: {
    subtotal: Number(cart.wholesaleSubtotal),
    discount: Number(cart.wholesaleDiscount),
    shipping: Number(cart.wholesaleShipping),
    tax: 0,
    total: Number(cart.wholesaleTotal),
  },
});
// wholesaleGroupId: customer group whose discounts apply to the wholesale summary.
export const calculateCart = (cart: Cart, wholesaleGroupId: string | null) => {
  cart.calculateTotal();
  cart.wholesaleSubtotal = roundMoney(
    cart.items.reduce(
      (sum, item) =>
        sum +
        (!isSoldWholesale(item.product)
          ? 0
          : effectivePrice(item.product, item.quantity, true, wholesaleGroupId) +
            (item.selectedOptions || []).reduce(
              (n, o) => n + Number(o.priceAdjustment || 0),
              0,
            )) *
          item.quantity,
      0,
    ),
  );
  cart.wholesaleDiscount = roundMoney(cart.wholesaleSubtotal * 0.02);
  const discounted = Math.max(
    0,
    cart.wholesaleSubtotal - cart.wholesaleDiscount,
  );
  cart.wholesaleShipping = cart.items.some(
    (i) => i.product?.wholesaleRequiresShipping !== false,
  )
    ? freight(discounted)
    : 0;
  cart.wholesaleTotal = roundMoney(discounted + cart.wholesaleShipping);
};
export const loadCart = async (
  manager: EntityManager,
  userId: string,
  type: CartType,
  create = true,
) => {
  // Serializes cart creation and mutations for a user.
  await manager
    .getRepository(User)
    .findOneOrFail({
      where: { id: userId },
      lock: { mode: "pessimistic_write" },
    });
  const repo = manager.getRepository(Cart);
  let cart = await repo.findOne({
    where: { userId, type },
    relations: cartRelations,
  });
  if (!cart && create)
    cart = await repo.save(repo.create({ userId, type, items: [] }));
  if (!cart) throw new ApiError(404, "Cart not found");
  return cart;
};
// Puts the items of an order that was not placed back in the cart they came from.
// Items the customer has added again since then are left as they are.
export const returnItemsToCart = async (
  manager: EntityManager,
  userId: string,
  items: Pick<
    CartItem,
    "productId" | "quantity" | "price" | "selectedOptions"
  >[],
  cartId?: string,
) => {
  const repo = manager.getRepository(Cart);
  const find = (id: string) =>
    repo.findOne({ where: { id, userId }, relations: cartRelations });
  let cart =
    (cartId && (await find(cartId))) ||
    (await loadCart(manager, userId, CartType.REGULAR));
  const key = (item: Pick<CartItem, "productId" | "selectedOptions">) =>
    item.productId + selectionKey(item.selectedOptions);
  const present = new Set(cart.items.map(key));
  const itemRepository = manager.getRepository(CartItem);
  await itemRepository.save(
    items
      .filter((item) => !present.has(key(item)))
      .map(({ productId, quantity, price, selectedOptions }) =>
        itemRepository.create({
          cartId: cart.id,
          productId,
          quantity,
          price,
          selectedOptions,
        }),
      ),
  );
  cart = await find(cart.id);
  cart.calculateTotal();
  await repo.save(cart);
};
export interface CartProblem {
  // Null when the problem concerns the whole cart.
  item: CartItem | null;
  message: string;
}
// Reprices every item that can be bought and returns the problems of the others,
// which keep their last price. One bad item does not affect the rest.
export const repriceCart = (
  cart: Cart,
  pricing: PricingContext,
): CartProblem[] => {
  const problems: CartProblem[] = [];
  const totals = new Map<string, number>();
  const optionTotals = new Map<string, number>();
  for (const item of cart.items) {
    totals.set(
      item.productId,
      (totals.get(item.productId) || 0) + item.quantity,
    );
    for (const selection of item.selectedOptions || [])
      for (const id of selection.valueIds || [])
        optionTotals.set(id, (optionTotals.get(id) || 0) + item.quantity);
  }
  for (const item of cart.items) {
    try {
      const result = quoteProduct(
        item.product,
        item.quantity,
        item.selectedOptions || [],
        pricing.wholesale,
        pricing.customerGroupId,
        pricing.allowOutOfStockCheckout,
      );
      if (!pricing.allowOutOfStockCheckout) {
        if (
          item.product.subtractStock !== false &&
          totals.get(item.productId) > Number(item.product.quantity)
        )
          throw new ApiError(400, "Combined cart quantity exceeds stock");
        for (const option of item.product.options || [])
          for (const value of option.values)
            if (
              value.subtractStock &&
              (optionTotals.get(value.id) || 0) > value.quantity
            )
              throw new ApiError(400, "Combined option quantity exceeds stock");
      }
      item.price = result.price;
      item.selectedOptions = result.selectedOptions;
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      problems.push({ item, message: error.message });
    }
  }
  calculateCart(cart, pricing.wholesaleGroupId);
  if (
    [cart.total, cart.wholesaleTotal].some(
      (value) => !Number.isFinite(Number(value)) || Number(value) > 99999999.99,
    )
  )
    problems.push({
      item: null,
      message: "Cart total exceeds the supported limit",
    });
  return problems;
};
// Problems as text that names the product, for responses about the whole cart.
export const cartProblemMessages = (problems: CartProblem[]) => [
  ...new Set(
    problems.map(({ item, message }) =>
      item ? (item.product?.title ?? "Deleted product") + ": " + message : message,
    ),
  ),
];
// Adding or updating an item fails only for that item or for the cart total.
export const assertItemValid = (problems: CartProblem[], item: CartItem) => {
  const problem = problems.find((p) => p.item === item || p.item === null);
  if (problem) throw new ApiError(400, problem.message);
};
// Checkout needs every item to be valid.
export const assertCartValid = (problems: CartProblem[]) => {
  if (!problems.length) return;
  const messages = cartProblemMessages(problems);
  throw new ApiError(400, messages.join("; "), messages);
};
export const addCartItem = async (
  user: any,
  productId: string,
  quantity: number,
  selectedOptions: SelectedOptionDto[] = [],
  buyNow = false,
) =>
  AppDataSource.transaction(async (manager) => {
    const cart = await loadCart(
      manager,
      user.id,
      buyNow ? CartType.BUY_NOW : CartType.REGULAR,
    );
    const product = await manager
      .getRepository(Product)
      .findOne({
        where: { id: productId },
        relations: ["options", "discounts"],
      });
    if (!product) throw new ApiError(404, "Product not found");
    if (buyNow) {
      await manager.getRepository(CartItem).delete({ cartId: cart.id });
      cart.items = [];
    }
    let item = cart.items.find(
      (i) =>
        i.productId === productId &&
        selectionKey(i.selectedOptions) === selectionKey(selectedOptions),
    );
    if (item) item.quantity += quantity;
    else {
      item = manager.getRepository(CartItem).create({
        cartId: cart.id,
        productId,
        product,
        quantity,
        selectedOptions,
      });
      cart.items.push(item);
    }
    assertItemValid(
      repriceCart(cart, await pricingContextFor(manager, user)),
      item,
    );
    await manager.getRepository(Cart).save(cart);
    return cartSummary(cart);
  });
