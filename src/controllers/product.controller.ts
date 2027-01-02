import { Request, Response } from "express";
import { AppDataSource } from "../data-source";
import { Product } from "../entities/product.entity";
import {
  And,
  Brackets,
  In,
  LessThanOrEqual,
  MoreThanOrEqual,
  Raw,
  SelectQueryBuilder,
} from "typeorm";
import { isUUID } from "class-validator";
import { Category } from "../entities/category.entity";
import * as XLSX from "xlsx";
import {
  saveProduct,
  productResponse,
  PRODUCT_RELATIONS,
  getProductSeoKeyword,
  deleteProductWithSeo,
  restoreProduct,
  attachProductSeoKeywords,
  findStockStatus,
} from "../services/product.service";
import { productsForShopper } from "../services/product-visibility.service";
import {
  isSoldWholesale,
  isWholesaler,
} from "../services/product-pricing.service";
import { respondError } from "../utils/api-error";
import { OPTION_TYPES } from "../dto/product.dto";
import { CustomerGroup } from "../entities/customer-group.entity";
import { LengthClass } from "../entities/length-class.entity";
import { StockStatus } from "../entities/stock-status.entity";
import { TaxClass } from "../entities/tax-class.entity";
import { WeightClass } from "../entities/weight-class.entity";

const productRepository = AppDataSource.getRepository(Product);
const categoryRepository = AppDataSource.getRepository(Category);

const splitIds = (val: any): string[] => {
  if (!val) return [];
  return val
    .toString()
    .split(",")
    .map((s: string) => s.trim())
    .filter(
      (s: string) =>
        s && s.toLowerCase() !== "null" && s.toLowerCase() !== "undefined",
    );
};

// Product responses with SEO keywords, limited to what the caller may see.
export const presentProducts = async (req: Request, products: Product[]) => {
  const responses = products.map((product) => productResponse(product));
  return attachProductSeoKeywords(
    req.adminView ? responses : await productsForShopper(req.user, responses),
  );
};

// A wholesaler browsing the store sees only products with a wholesale price, and
// price filters and sorting use that price.
export const isWholesaleView = (req: Request) =>
  !req.adminView && isWholesaler(req.user);

export const priceSql = (wholesale: boolean) =>
  `CAST(product.${wholesale ? "wholesalePrice" : "price"} AS DECIMAL(10, 2))`;

const applyWholesaleView = (
  query: SelectQueryBuilder<Product>,
  wholesale: boolean,
) => (wholesale ? query.andWhere(`${priceSql(true)} > 0`) : query);

// The same rule for repository find() calls.
export const wholesaleViewWhere = (req: Request) =>
  isWholesaleView(req)
    ? {
        wholesalePrice: Raw(
          (column) => `CAST(${column} AS DECIMAL(10, 2)) > 0`,
        ),
      }
    : {};

// Parses the optional inStock=true|false query filter.
const parseInStockFilter = (value: unknown) =>
  value === "true" ? true : value === "false" ? false : undefined;

// Product list status filter. "delete" lists soft-deleted products and is
// limited to the super admin by the route.
const PRODUCT_STATUSES = ["active", "inactive", "delete"] as const;
type ProductStatus = (typeof PRODUCT_STATUSES)[number];

// Applies the status to a query with alias "product". Without a status, live
// products are returned whether or not they are active.
const applyProductStatus = (
  query: SelectQueryBuilder<Product>,
  status?: ProductStatus,
) => {
  if (status === "delete")
    query.withDeleted().andWhere("product.deletedAt IS NOT NULL");
  else if (status)
    query.andWhere("product.isActive = :isActive", {
      isActive: status === "active",
    });
  return query;
};

// Storefront sort keys. "featured" (the default) is the admin sort order.
export const PRODUCT_SORTS = [
  "featured",
  "best_selling",
  "title_asc",
  "title_desc",
  "price_asc",
  "price_desc",
  "date_desc",
  "date_asc",
] as const;
type ProductSort = (typeof PRODUCT_SORTS)[number];

// Orders that do not count towards "best_selling".
const UNSOLD_ORDER_STATUSES = ["cancelled", "refunded"];

const parseProductSort = (value: unknown): ProductSort | null => {
  if (value === undefined || value === "") return "featured";
  return PRODUCT_SORTS.includes(value as ProductSort)
    ? (value as ProductSort)
    : null;
};

// Orders an id query (alias "product") by the given sort, with id as the
// final tie-breaker so pages stay stable.
const applyProductSort = (
  query: SelectQueryBuilder<Product>,
  sort: ProductSort,
  wholesale: boolean,
) => {
  switch (sort) {
    case "best_selling":
      query
        .leftJoin(
          (sales) =>
            sales
              .select('item."productId"', "productId")
              .addSelect("SUM(item.quantity)", "sold")
              .from("order_items", "item")
              .innerJoin("orders", "ord", 'ord.id = item."orderId"')
              .where("ord.status NOT IN (:...unsoldStatuses)")
              .groupBy('item."productId"'),
          "sales",
          'sales."productId" = product.id',
        )
        .setParameter("unsoldStatuses", UNSOLD_ORDER_STATUSES)
        .addSelect("COALESCE(sales.sold, 0)", "sort_key")
        .orderBy("sort_key", "DESC")
        .addOrderBy("product.createdAt", "DESC");
      break;
    case "title_asc":
    case "title_desc":
      query
        .addSelect("LOWER(product.title)", "sort_key")
        .orderBy("sort_key", sort === "title_asc" ? "ASC" : "DESC");
      break;
    case "price_asc":
    case "price_desc":
      query
        .addSelect(priceSql(wholesale), "sort_key")
        .orderBy("sort_key", sort === "price_asc" ? "ASC" : "DESC");
      break;
    case "date_desc":
    case "date_asc":
      query.orderBy("product.createdAt", sort === "date_asc" ? "ASC" : "DESC");
      break;
    default:
      query
        .orderBy("product.sortOrder", "ASC")
        .addOrderBy("product.createdAt", "DESC");
  }
  return query.addOrderBy("product.id", "ASC");
};

// Loads full products for ids, keeping the order of the ids.
const loadProductsInOrder = async (
  ids: string[],
  relations: string[],
  withDeleted = false,
) => {
  if (!ids.length) return [];
  const rows = await productRepository.find({
    where: { id: In(ids) },
    relations,
    withDeleted,
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.map((id) => byId.get(id)).filter((row): row is Product => !!row);
};

const invalidSortMessage = `Invalid sort. Use one of: ${PRODUCT_SORTS.join(", ")}`;

export const ProductController = {
  // Create Product (Admin only) or Users with access
  createProduct: async (req: Request, res: Response) => {
    try {
      res.status(201).json(await saveProduct(req.body));
    } catch (error) {
      respondError(res, error);
    }
  },

  getProductForEdit: async (req: Request, res: Response) => {
    try {
      const product = await productRepository.findOne({
        where: { id: req.params.id },
        relations: PRODUCT_RELATIONS,
      });
      if (!product) {
        res.status(404).json({ message: "Product not found" });
        return;
      }
      res.json({
        ...productResponse(product, true),
        seoKeyword: await getProductSeoKeyword(product.id),
      });
    } catch (error) {
      respondError(res, error);
    }
  },

  getFormOptions: async (_req: Request, res: Response) => {
    try {
      const [stockStatuses, taxClasses, lengthClasses, weightClasses, customerGroups] =
        await Promise.all([
          AppDataSource.getRepository(StockStatus).find({
            order: { name: "ASC" },
          }),
          AppDataSource.getRepository(TaxClass).find({
            select: ["id", "title"],
            order: { title: "ASC" },
          }),
          AppDataSource.getRepository(LengthClass).find({
            order: { lengthTitle: "ASC" },
          }),
          AppDataSource.getRepository(WeightClass).find({
            order: { weightTitle: "ASC" },
          }),
          AppDataSource.getRepository(CustomerGroup).find({
            select: ["id", "name"],
            order: { sortOrder: "ASC", name: "ASC" },
          }),
        ]);

      // Products store a class as its lowercase title (e.g. "pound").
      res.json({
        lengthClasses: lengthClasses.map((item) => ({
          value: item.lengthTitle.trim().toLowerCase(),
          title: item.lengthTitle,
          unit: item.lengthUnit,
        })),
        weightClasses: weightClasses.map((item) => ({
          value: item.weightTitle.trim().toLowerCase(),
          title: item.weightTitle,
          unit: item.weightUnit,
        })),
        stockStatuses,
        taxClasses,
        optionTypes: OPTION_TYPES,
        customerGroups,
        manufacturerEndpoint: "/api/brands",
        categoryEndpoint: "/api/categories/all",
        downloadEndpoint: "/api/downloads",
        wholesalePriceUnit: "box",
        wholesaleStockUnit: "box",
      });
    } catch (error) {
      respondError(res, error);
    }
  },

  // Get All Products (Public)

  getProducts: async (req: Request, res: Response) => {
    try {
      const {
        category,
        search: q,
        active,
        status,
        page = "1",
        limit = "10",
        minPrice,
        maxPrice,
        sort,
        stockStatusId,
        inStock,
      } = req.query;
      const take = Math.max(parseInt(limit as string, 10) || 10, 1);
      const skip = (Math.max(parseInt(page as string, 10) || 1, 1) - 1) * take;
      const sortBy = parseProductSort(sort);
      if (!sortBy) {
        res.status(400).json({ message: invalidSortMessage });
        return;
      }

      if (status && !PRODUCT_STATUSES.includes(status as ProductStatus)) {
        res.status(400).json({
          message: `Invalid status. Use one of: ${PRODUCT_STATUSES.join(", ")}`,
        });
        return;
      }
      // Shoppers always get active products. In the admin panel "status" takes
      // precedence over the older active=true filter.
      const statusFilter =
        status === "delete"
          ? "delete"
          : !req.adminView
            ? "active"
            : (status as ProductStatus) ||
              (active === "true" ? "active" : undefined);

      const wholesale = isWholesaleView(req);

      // 1. First get the product IDs that match our filters
      const baseQuery = applyWholesaleView(
        applyProductStatus(
          productRepository
            .createQueryBuilder("product")
            .select("product.id", "id"),
          statusFilter,
        ),
        wholesale,
      );

      const min =
        minPrice !== undefined && minPrice !== "" ? Number(minPrice) : undefined;
      const max =
        maxPrice !== undefined && maxPrice !== "" ? Number(maxPrice) : undefined;
      if (min !== undefined && (!Number.isFinite(min) || min < 0)) {
        res.status(400).json({ message: "Invalid minPrice" });
        return;
      }
      if (max !== undefined && (!Number.isFinite(max) || max < 0)) {
        res.status(400).json({ message: "Invalid maxPrice" });
        return;
      }
      if (min !== undefined && max !== undefined && min > max) {
        res
          .status(400)
          .json({ message: "minPrice cannot be greater than maxPrice" });
        return;
      }

      if (category) {
        baseQuery
          .innerJoin("product.categories", "category")
          .andWhere("category.id = :categoryId", { categoryId: category });
      }

      if (q && typeof q === "string" && q.trim()) {
        baseQuery.andWhere("product.title ILIKE :q", { q: `%${q.trim()}%` });
      }

      // Stock status filter: a stock status id or name. Like inStock, it is
      // ignored for wholesalers, who do not see stock.
      const requestedStockStatus =
        !wholesale && typeof stockStatusId === "string" && stockStatusId.trim()
          ? stockStatusId
          : undefined;
      if (requestedStockStatus) {
        const match = await findStockStatus(
          AppDataSource.manager,
          requestedStockStatus,
        );
        if (match)
          baseQuery.andWhere("product.stockStatusId = :stockStatusId", {
            stockStatusId: match.id,
          });
        else baseQuery.andWhere("1 = 0");
      }

      const inStockFilter = parseInStockFilter(inStock);
      if (inStock !== undefined && inStockFilter === undefined) {
        res.status(400).json({ message: "inStock must be true or false" });
        return;
      }
      if (inStockFilter !== undefined && !wholesale)
        baseQuery.andWhere("product.inStock = :inStock", {
          inStock: inStockFilter,
        });

      if (min !== undefined) {
        baseQuery.andWhere(`${priceSql(wholesale)} >= :minPrice`, {
          minPrice: min,
        });
      }
      if (max !== undefined) {
        baseQuery.andWhere(`${priceSql(wholesale)} <= :maxPrice`, {
          maxPrice: max,
        });
      }

      // Highest price for the chosen status (ignores the price filter) so the
      // frontend can size its price slider.
      const maxPriceQuery = applyProductStatus(
        productRepository
          .createQueryBuilder("product")
          .select(`MAX(${priceSql(wholesale)})`, "maxPrice"),
        statusFilter,
      );
      const highest = await maxPriceQuery.getRawOne<{
        maxPrice: string | null;
      }>();
      const maximumPrice =
        highest?.maxPrice == null ? null : Number(highest.maxPrice);

      const total = await baseQuery.getCount();

      const productIds = (
        await applyProductSort(baseQuery.clone(), sortBy, wholesale)
          .offset(skip)
          .limit(take)
          .getRawMany()
      ).map((p) => p.id);

      // 2. If no products found, return empty array
      if (productIds.length === 0) {
        res.status(200).json({
          data: [],
          meta: {
            total,
            page: Math.max(parseInt(page as string, 10) || 1, 1),
            limit: take,
            totalPages: Math.ceil(total / take),
            maximumPrice,
          },
        });
        return;
      }

      // 3. Get complete product data, in the sorted order of the ids
      const products = await loadProductsInOrder(
        productIds,
        ["categories", "brand", "stockStatus", "discounts"],
        statusFilter === "delete",
      );

      // 4. Transform response to include only categoryIds
      const response = await presentProducts(req, products);

      res.status(200).json({
        data: response,
        meta: {
          total,
          page: Math.max(parseInt(page as string, 10) || 1, 1),
          limit: take,
          totalPages: Math.ceil(total / take),
          maximumPrice,
        },
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal Server Error" });
    }
  },

  //Get Single Product (Public) by category slug
  getProductById: async (req: Request, res: Response) => {
    try {
      const product = await productRepository.findOne({
        where: { id: req.params.id },
        relations: PRODUCT_RELATIONS,
      });

      if (
        !product ||
        (!product.isActive && !req.adminView) ||
        (isWholesaleView(req) && !isSoldWholesale(product))
      ) {
        res.status(404).json({ message: "Product not found" });
        return;
      }

      res
        .status(200)
        .json(
          (await presentProducts(req, [product]))[0],
        );
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal Server Error" });
    }
  },

  // Related products (by shared categories or brand)
  getRelatedProducts: async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const limitParam = req.query.limit as string | undefined;
      const take = limitParam ? parseInt(limitParam, 10) : 10;

      const product = await productRepository.findOne({
        where: { id },
        relations: PRODUCT_RELATIONS,
      });

      const wholesale = isWholesaleView(req);
      if (
        !product ||
        (!product.isActive && !req.adminView) ||
        (wholesale && !isSoldWholesale(product))
      ) {
        res.status(404).json({ message: "Product not found" });
        return;
      }

      if (product.relatedProducts?.length) {
        const related = await productRepository.find({
          where: {
            id: In(product.relatedProducts.map((p) => p.id)),
            isActive: true,
            ...wholesaleViewWhere(req),
          },
          relations: ["categories", "brand", "stockStatus", "discounts"],
          take: Math.min(Math.max(take || 10, 1), 100),
        });
        res.json(
          await presentProducts(
            req,
            related.filter((p) => {
              const date = wholesale
                ? p.wholesaleDateAvailable
                : p.dateAvailable;
              return !date || date <= new Date().toISOString().slice(0, 10);
            }),
          ),
        );
        return;
      }
      const categoryIds = (product.categories || []).map((c) => c.id);
      const brandId = product.brand?.id;

      const qb = productRepository
        .createQueryBuilder("product")
        .leftJoinAndSelect("product.categories", "category")
        .leftJoinAndSelect("product.brand", "brand")
        .leftJoinAndSelect("product.stockStatus", "stockStatus")
        .leftJoinAndSelect("product.discounts", "discount")
        .where("product.id != :id", { id })
        .andWhere("product.isActive = :active", { active: true })
        .andWhere(
          new Brackets((qb) => {
            if (categoryIds.length > 0) {
              qb.orWhere("category.id IN (:...categoryIds)", { categoryIds });
            }
            if (brandId) {
              qb.orWhere("brand.id = :brandId", { brandId });
            }
          }),
        )
        .distinct(true)
        .orderBy("product.createdAt", "DESC");

      applyWholesaleView(qb, wholesale);

      if (take && !isNaN(take) && take > 0) {
        qb.take(take);
      }

      const related = await qb.getMany();
      res
        .status(200)
        .json(
          await presentProducts(req, related),
        );
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal Server Error" });
    }
  },

  // Search products (title/summary/model/tag), paginated
  searchProducts: async (req: Request, res: Response) => {
    try {
      const q = (req.query.search as string) || "";
      const { page = "1", limit = "10" } = req.query;
      const take = Math.max(parseInt(limit as string, 10) || 10, 1);
      const skip = (Math.max(parseInt(page as string, 10) || 1, 1) - 1) * take;

      if (!q.trim()) {
        res.status(400).json({ message: "Query parameter search is required" });
        return;
      }

      const qb = productRepository
        .createQueryBuilder("product")
        .leftJoinAndSelect("product.categories", "category")
        .leftJoinAndSelect("product.brand", "brand")
        .leftJoinAndSelect("product.stockStatus", "stockStatus")
        .leftJoinAndSelect("product.discounts", "discount")
        .where(
          new Brackets((qb) => {
            qb.where("product.title ILIKE :q", { q: `%${q}%` }).orWhere(
              "product.model ILIKE :q",
              { q: `%${q}%` },
            );
          }),
        )
        .andWhere("product.isActive = :active", { active: true });
      applyWholesaleView(qb, isWholesaleView(req));

      const [products, total] = await qb
        .orderBy("product.createdAt", "DESC")
        .skip(skip)
        .take(take)
        .getManyAndCount();

      res.status(200).json({
        data: await presentProducts(req, products),
        meta: {
          total,
          page: Math.max(parseInt(page as string, 10) || 1, 1),
          limit: take,
          totalPages: Math.ceil(total / take),
        },
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal Server Error" });
    }
  },

  // Import products from XLSX/CSV (upsert by model if provided, else title)
  importProducts: async (req: Request, res: Response) => {
    try {
      const file = (req as any).file;
      if (!file?.buffer) {
        res.status(400).json({ message: "No file uploaded" });
        return;
      }
      const workbook = XLSX.read(file.buffer, { type: "buffer" });
      const rows: Record<string, any>[] = XLSX.utils.sheet_to_json(
        workbook.Sheets[workbook.SheetNames[0]],
        { raw: false, blankrows: false },
      );
      if (!rows.length || rows.length > 5000) {
        res.status(400).json({ message: "Import must contain 1 to 5000 rows" });
        return;
      }
      const numeric = new Set([
        "price",
        "discountPrice",
        "wholesalePrice",
        "wholesaleQuantity",
        "boxQuantity",
        "unitsPerCarton",
        "minimumQuantity",
        "wholesaleMinimumQuantity",
        "sortOrder",
        "length",
        "width",
        "height",
        "weight",
        "wholesaleLength",
        "wholesaleWidth",
        "wholesaleHeight",
        "wholesaleWeight",
      ]);
      const boolean = new Set([
        "isActive",
        "inStock",
        "subtractStock",
        "requiresShipping",
        "wholesaleRequiresShipping",
      ]);
      const json = new Set([
        "attributes",
        "options",
        "discounts",
        "imageDetails",
        "package",
      ]);
      const errors: any[] = [],
        createdProducts: any[] = [],
        updatedProducts: any[] = [];
      for (let index = 0; index < rows.length; index++) {
        try {
          const body: any = {};
          for (const [key, value] of Object.entries(rows[index])) {
            if (value === undefined || value === null || value === "") continue;
            if (numeric.has(key)) body[key] = Number(value);
            else if (boolean.has(key)) {
              const normalized = String(value).trim().toLowerCase();
              if (
                !["true", "false", "yes", "no", "1", "0"].includes(normalized)
              )
                throw new Error("Invalid boolean: " + key);
              body[key] = ["true", "yes", "1"].includes(normalized);
            } else if (json.has(key)) body[key] = JSON.parse(String(value));
            else if (
              ["categoryIds", "downloadIds", "relatedProductIds"].includes(key)
            )
              body[key] = String(value).trim().startsWith("[")
                ? JSON.parse(String(value))
                : splitIds(value);
            else if (key === "images")
              body.images = String(value).trim().startsWith("[")
                ? JSON.parse(String(value))
                : [String(value)];
            else body[key] = String(value).trim();
          }
          const title = body.title || body.productName;
          if (!title) throw new Error("Missing title");
          const existing = await productRepository.findOne({
            where: body.model
              ? [{ model: body.model }, { title }]
              : [{ title }],
          });
          const result = await saveProduct(body, existing?.id, true);
          (existing ? updatedProducts : createdProducts).push({
            id: result.id,
            title: result.title,
          });
        } catch (error) {
          errors.push({
            row: index + 2,
            error: error.message,
            ...(error.errors ? { details: error.errors } : {}),
          });
        }
      }
      res.json({
        message: "Import completed",
        created: createdProducts.length,
        updated: updatedProducts.length,
        errors,
        createdProducts,
        updatedProducts,
      });
    } catch (error) {
      res.status(400).json({ message: "Unable to read import file" });
    }
  },

  //Update product (Admin only)
  updateProduct: async (req: Request, res: Response) => {
    try {
      res.json(await saveProduct(req.body, req.params.id));
    } catch (error) {
      respondError(res, error);
    }
  },

  //Delete Product (Admin only)
  deleteProduct: async (req: Request, res: Response) => {
    try {
      await deleteProductWithSeo(req.params.id);
      res.status(200).json({ message: "Product deleted successfully" });
    } catch (error) {
      respondError(res, error);
    }
  },

  // Restore a soft-deleted product (Super admin only)
  restoreProduct: async (req: Request, res: Response) => {
    try {
      res.status(200).json(await restoreProduct(req.params.id));
    } catch (error) {
      respondError(res, error);
    }
  },

  // List soft-deleted products, most recently deleted first (Super admin only)
  getDeletedProducts: async (req: Request, res: Response) => {
    try {
      const { search: q, page = "1", limit = "10" } = req.query;
      const take = Math.max(parseInt(limit as string, 10) || 10, 1);
      const currentPage = Math.max(parseInt(page as string, 10) || 1, 1);

      const query = productRepository
        .createQueryBuilder("product")
        .withDeleted()
        .leftJoinAndSelect("product.categories", "category")
        .leftJoinAndSelect("product.brand", "brand")
        .where("product.deletedAt IS NOT NULL");
      if (typeof q === "string" && q.trim()) {
        query.andWhere(
          "(product.title ILIKE :q OR product.model ILIKE :q OR product.sku ILIKE :q)",
          { q: `%${q.trim()}%` },
        );
      }

      const [products, total] = await query
        .orderBy("product.deletedAt", "DESC")
        .addOrderBy("product.id", "ASC")
        .skip((currentPage - 1) * take)
        .take(take)
        .getManyAndCount();

      res.status(200).json({
        data: products.map((product) => ({
          id: product.id,
          title: product.title,
          model: product.model,
          sku: product.sku,
          price: product.price,
          quantity: product.quantity,
          mainImage: product.images?.[0] ?? null,
          brand: product.brand
            ? { id: product.brand.id, name: product.brand.name }
            : null,
          categories: product.categories.map(({ id, name }) => ({ id, name })),
          deletedAt: product.deletedAt,
        })),
        meta: {
          total,
          page: currentPage,
          limit: take,
          totalPages: Math.ceil(total / take),
        },
      });
    } catch (error) {
      respondError(res, error);
    }
  },

  getProductsByCategory: async (req: Request, res: Response) => {
    try {
      const { slug } = req.params;
      const { limit = "10", page = "1" } = req.query;

      const take = parseInt(limit as string);
      // Pages start at 1; negative or invalid pages fall back to page 1.
      const currentPage = Math.max(parseInt(page as string, 10) || 1, 1);
      const skip = (currentPage - 1) * take;

      const category = await categoryRepository.findOne({
        where: { slug },
      });

      if (!category) {
        res.status(404).json({ message: "Category not found" });
        return;
      }

      const [products, total] = await productRepository.findAndCount({
        where: {
          categories: { id: category.id },
          isActive: true,
          ...wholesaleViewWhere(req),
        },
        relations: PRODUCT_RELATIONS,
        take,
        skip,
        order: { createdAt: "DESC" },
      });

      const formattedProducts = await presentProducts(req, products);

      res.status(200).json({
        data: formattedProducts,
        meta: {
          total,
          page: currentPage,
          limit: take,
          totalPages: Math.ceil(total / take),
        },
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  getProductsByCategoryId: async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const { limit = "10", page = "1", minPrice, maxPrice, sort } = req.query;
      const sortBy = parseProductSort(sort);
      if (!sortBy) {
        res.status(400).json({ message: invalidSortMessage });
        return;
      }

      const parsedLimit = parseInt(limit as string, 10);
      const take = Math.max(parsedLimit || 10, 1);
      // Pages start at 1; negative or invalid pages fall back to page 1.
      const currentPage = Math.max(parseInt(page as string, 10) || 1, 1);
      const skip = (currentPage - 1) * take;

      const parsedMinPrice =
        minPrice !== undefined ? Number(minPrice) : undefined;
      const parsedMaxPrice =
        maxPrice !== undefined ? Number(maxPrice) : undefined;

      if (
        parsedMinPrice !== undefined &&
        (!Number.isFinite(parsedMinPrice) || parsedMinPrice < 0)
      ) {
        res.status(400).json({ message: "Invalid minPrice" });
        return;
      }
      if (
        parsedMaxPrice !== undefined &&
        (!Number.isFinite(parsedMaxPrice) || parsedMaxPrice < 0)
      ) {
        res.status(400).json({ message: "Invalid maxPrice" });
        return;
      }
      if (
        parsedMinPrice !== undefined &&
        parsedMaxPrice !== undefined &&
        parsedMinPrice > parsedMaxPrice
      ) {
        res.status(400).json({
          message: "minPrice cannot be greater than maxPrice",
        });
        return;
      }

      const category = await categoryRepository.findOne({
        where: { id },
      });

      if (!category) {
        res.status(404).json({ message: "Category not found" });
        return;
      }

      const wholesale = isWholesaleView(req);
      const idQuery = productRepository
        .createQueryBuilder("product")
        .select("product.id", "id")
        .innerJoin("product.categories", "category", "category.id = :categoryId", {
          categoryId: category.id,
        })
        .where("product.isActive = :isActive", { isActive: true });
      applyWholesaleView(idQuery, wholesale);
      if (parsedMinPrice !== undefined)
        idQuery.andWhere(`${priceSql(wholesale)} >= :minPrice`, {
          minPrice: parsedMinPrice,
        });
      if (parsedMaxPrice !== undefined)
        idQuery.andWhere(`${priceSql(wholesale)} <= :maxPrice`, {
          maxPrice: parsedMaxPrice,
        });

      const [{ maxPrice: categoryMaxPrice }, total, idRows] = await Promise.all([
        productRepository
          .createQueryBuilder("product")
          .innerJoin("product.categories", "category", "category.id = :categoryId", {
            categoryId: category.id,
          })
          .select(`MAX(${priceSql(wholesale)})`, "maxPrice")
          .where("product.isActive = :isActive", { isActive: true })
          .getRawOne<{ maxPrice: string | null }>(),
        idQuery.getCount(),
        applyProductSort(idQuery.clone(), sortBy, wholesale)
          .offset(skip)
          .limit(take)
          .getRawMany<{ id: string }>(),
      ]);
      const products = await loadProductsInOrder(
        idRows.map((row) => row.id),
        PRODUCT_RELATIONS,
      );

      const formattedProducts = await presentProducts(req, products);

      res.status(200).json({
        data: formattedProducts,
        meta: {
          total,
          page: currentPage,
          limit: take,
          totalPages: Math.ceil(total / take),
          maximumPrice:
            categoryMaxPrice === null ? null : Number(categoryMaxPrice),
        },
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  // getProductsByCategoryIds: async (req: Request, res: Response) => {
  //   try {
  //     const categoryParam = req.query.category;
  //     if (typeof categoryParam !== "string" || !categoryParam.trim()) {
  //       res.status(400).json({ message: "Query parameter category is required" });
  //       return;
  //     }

  //     const requestedIds = categoryParam.split(",").map((id) => id.trim());
  //     if (requestedIds.some((id) => !isUUID(id))) {
  //       res.status(400).json({ message: "Invalid category ID" });
  //       return;
  //     }
  //     const categoryIds = [...new Set(requestedIds)];

  //     const categories = await categoryRepository.find({
  //       where: { id: In(categoryIds) },
  //     });
  //     if (categories.length !== categoryIds.length) {
  //       res.status(404).json({ message: "One or more categories not found" });
  //       return;
  //     }

  //     const { limit = "10", page = "1" } = req.query;
  //     const take = Math.max(parseInt(limit as string, 10) || 10, 1);
  //     const currentPage = Math.max(parseInt(page as string, 10) || 1, 1);
  //     const skip = (currentPage - 1) * take;

  //     const [products, total] = await productRepository.findAndCount({
  //       where: {
  //         categories: { id: In(categoryIds) },
  //         isActive: true,
  //       },
  //       relations: PRODUCT_RELATIONS,
  //       take,
  //       skip,
  //       order: { createdAt: "DESC" },
  //     });

  //     const formattedProducts = await attachProductSeoKeywords(
  //       products.map((product) => formatProductResponse(product)),
  //     );

  //     res.status(200).json({
  //       data: formattedProducts,
  //       meta: {
  //         total,
  //         page: currentPage,
  //         limit: take,
  //         totalPages: Math.ceil(total / take),
  //       },
  //     });
  //   } catch (error) {
  //     console.error(error);
  //     res.status(500).json({ message: "Internal server error" });
  //   }
  // },
};
