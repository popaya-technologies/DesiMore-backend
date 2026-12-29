import { AppDataSource } from "../data-source";
import { findDefaultCustomerGroupId } from "./customer-group.service";
import { isSoldWholesale, isWholesaler } from "./product-pricing.service";

// Products as a shopper or guest may see them: wholesale fields only for
// wholesalers, and only the discounts of the viewer's own customer group.
// Wholesalers get no stock amounts: an admin checks stock when approving.
// Returns copies, so entities that are still being saved are not changed.
export const productsForShopper = async (
  user: any,
  products: any[],
): Promise<any[]> => {
  const wholesaler = isWholesaler(user);
  const groupId = products.some((product) => product?.discounts?.length)
    ? (user?.customerGroupId ??
      (await findDefaultCustomerGroupId(
        wholesaler ? "wholesaler" : "customer",
        AppDataSource.manager,
      )))
    : null;

  return products.map((product) => {
    if (!product) return product;
    const visible = wholesaler
      ? withoutStockFields(product)
      : withoutWholesaleFields(product);
    if (visible.discounts)
      visible.discounts = visible.discounts.filter(
        (discount: any) => discount.customerGroupId === groupId,
      );
    return visible;
  });
};

const withoutStockFields = ({
  quantity,
  wholesaleQuantity,
  stockStatus,
  stockStatusId,
  ...product
}: any): any => ({
  ...product,
  inStock: isSoldWholesale(product),
  ...(product.options
    ? {
        options: product.options.map((option: any) => ({
          ...option,
          values: option.values.map(
            ({ quantity, subtractStock, ...value }: any) => value,
          ),
        })),
      }
    : {}),
});

const withoutWholesaleFields = (source: any): any =>
  Object.fromEntries(
    Object.entries(source).filter(([key]) => !key.startsWith("wholesale")),
  );

// Copies rows that carry a `product` (cart items, wishlist items, reviews).
export const rowsForShopper = async (user: any, rows: any[]): Promise<any[]> => {
  const products = await productsForShopper(
    user,
    rows.map((row) => row.product),
  );
  return rows.map((row, index) =>
    row.product ? { ...row, product: products[index] } : { ...row },
  );
};

// The wholesale totals would reveal the wholesale price, so they go too.
export const cartForShopper = async (user: any, cart: any): Promise<any> => ({
  ...(isWholesaler(user) ? cart : withoutWholesaleFields(cart)),
  items: await rowsForShopper(user, cart.items ?? []),
});

export const wishlistForShopper = async (
  user: any,
  wishlist: any,
): Promise<any> => ({
  ...wishlist,
  items: await rowsForShopper(user, wishlist.items ?? []),
});
