import { EntityManager } from "typeorm";
import { AppDataSource } from "../data-source";
import { ProductReturn } from "../entities/product-return.entity";

// Product returns keep the chosen return status / action / reason as text (the
// list item's name), so a list item is "in use" when a return stores its name.
export type ReturnListField = "returnStatus" | "returnAction" | "returnReason";

export const countReturnsUsing = async (
  field: ReturnListField,
  name: string,
  manager: EntityManager = AppDataSource.manager,
) => {
  const query = manager
    .getRepository(ProductReturn)
    .createQueryBuilder("productReturn")
    .where(`LOWER(TRIM(productReturn.${field})) = LOWER(TRIM(:name))`, { name });
  // Returns linked to an order keep a reason per item.
  if (field === "returnReason")
    query.orWhere(
      `EXISTS (SELECT 1 FROM "product_return_items" "item"
        WHERE "item"."productReturnId" = "productReturn"."id"
          AND LOWER(TRIM("item"."returnReason")) = LOWER(TRIM(:name)))`,
    );
  return query.getCount();
};

export const returnUsageMessage = (name: string, count: number) =>
  `${name} is used by ${count} return${count === 1 ? "" : "s"} and cannot be deleted`;
