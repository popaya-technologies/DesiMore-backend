"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProductController = exports.PRODUCT_SORTS = exports.wholesaleViewWhere = exports.isWholesaleView = exports.presentProducts = void 0;
const data_source_1 = require("../data-source");
const product_entity_1 = require("../entities/product.entity");
const typeorm_1 = require("typeorm");
const category_entity_1 = require("../entities/category.entity");
const XLSX = __importStar(require("xlsx"));
const product_service_1 = require("../services/product.service");
const product_visibility_service_1 = require("../services/product-visibility.service");
const product_pricing_service_1 = require("../services/product-pricing.service");
const api_error_1 = require("../utils/api-error");
const product_dto_1 = require("../dto/product.dto");
const customer_group_entity_1 = require("../entities/customer-group.entity");
const length_class_entity_1 = require("../entities/length-class.entity");
const stock_status_entity_1 = require("../entities/stock-status.entity");
const tax_class_entity_1 = require("../entities/tax-class.entity");
const weight_class_entity_1 = require("../entities/weight-class.entity");
const productRepository = data_source_1.AppDataSource.getRepository(product_entity_1.Product);
const categoryRepository = data_source_1.AppDataSource.getRepository(category_entity_1.Category);
const splitIds = (val) => {
    if (!val)
        return [];
    return val
        .toString()
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s && s.toLowerCase() !== "null" && s.toLowerCase() !== "undefined");
};
// Product responses with SEO keywords, limited to what the caller may see.
const presentProducts = (req, products) => __awaiter(void 0, void 0, void 0, function* () {
    const responses = products.map((product) => (0, product_service_1.productResponse)(product));
    return (0, product_service_1.attachProductSeoKeywords)(req.adminView ? responses : yield (0, product_visibility_service_1.productsForShopper)(req.user, responses));
});
exports.presentProducts = presentProducts;
// A wholesaler browsing the store sees only products with a wholesale price, and
// price filters and sorting use that price.
const isWholesaleView = (req) => !req.adminView && (0, product_pricing_service_1.isWholesaler)(req.user);
exports.isWholesaleView = isWholesaleView;
const priceSql = (wholesale) => `CAST(product.${wholesale ? "wholesalePrice" : "price"} AS DECIMAL(10, 2))`;
const applyWholesaleView = (query, wholesale) => (wholesale ? query.andWhere(`${priceSql(true)} > 0`) : query);
// The same rule for repository find() calls.
const wholesaleViewWhere = (req) => (0, exports.isWholesaleView)(req)
    ? {
        wholesalePrice: (0, typeorm_1.Raw)((column) => `CAST(${column} AS DECIMAL(10, 2)) > 0`),
    }
    : {};
exports.wholesaleViewWhere = wholesaleViewWhere;
// Parses the optional inStock=true|false query filter.
const parseInStockFilter = (value) => value === "true" ? true : value === "false" ? false : undefined;
// Product list status filter. "delete" lists soft-deleted products and is
// limited to the super admin by the route.
const PRODUCT_STATUSES = ["active", "inactive", "delete"];
// Applies the status to a query with alias "product". Without a status, live
// products are returned whether or not they are active.
const applyProductStatus = (query, status) => {
    if (status === "delete")
        query.withDeleted().andWhere("product.deletedAt IS NOT NULL");
    else if (status)
        query.andWhere("product.isActive = :isActive", {
            isActive: status === "active",
        });
    return query;
};
// Storefront sort keys. "featured" (the default) is the admin sort order.
exports.PRODUCT_SORTS = [
    "featured",
    "best_selling",
    "title_asc",
    "title_desc",
    "price_asc",
    "price_desc",
    "date_desc",
    "date_asc",
];
// Orders that do not count towards "best_selling".
const UNSOLD_ORDER_STATUSES = ["cancelled", "refunded"];
const parseProductSort = (value) => {
    if (value === undefined || value === "")
        return "featured";
    return exports.PRODUCT_SORTS.includes(value)
        ? value
        : null;
};
// Orders an id query (alias "product") by the given sort, with id as the
// final tie-breaker so pages stay stable.
const applyProductSort = (query, sort, wholesale) => {
    switch (sort) {
        case "best_selling":
            query
                .leftJoin((sales) => sales
                .select('item."productId"', "productId")
                .addSelect("SUM(item.quantity)", "sold")
                .from("order_items", "item")
                .innerJoin("orders", "ord", 'ord.id = item."orderId"')
                .where("ord.status NOT IN (:...unsoldStatuses)")
                .groupBy('item."productId"'), "sales", 'sales."productId" = product.id')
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
const loadProductsInOrder = (ids_1, relations_1, ...args_1) => __awaiter(void 0, [ids_1, relations_1, ...args_1], void 0, function* (ids, relations, withDeleted = false) {
    if (!ids.length)
        return [];
    const rows = yield productRepository.find({
        where: { id: (0, typeorm_1.In)(ids) },
        relations,
        withDeleted,
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.map((id) => byId.get(id)).filter((row) => !!row);
});
const invalidSortMessage = `Invalid sort. Use one of: ${exports.PRODUCT_SORTS.join(", ")}`;
exports.ProductController = {
    // Create Product (Admin only) or Users with access
    createProduct: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            res.status(201).json(yield (0, product_service_1.saveProduct)(req.body));
        }
        catch (error) {
            (0, api_error_1.respondError)(res, error);
        }
    }),
    getProductForEdit: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const product = yield productRepository.findOne({
                where: { id: req.params.id },
                relations: product_service_1.PRODUCT_RELATIONS,
            });
            if (!product) {
                res.status(404).json({ message: "Product not found" });
                return;
            }
            res.json(Object.assign(Object.assign({}, (0, product_service_1.productResponse)(product, true)), { seoKeyword: yield (0, product_service_1.getProductSeoKeyword)(product.id) }));
        }
        catch (error) {
            (0, api_error_1.respondError)(res, error);
        }
    }),
    getFormOptions: (_req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const [stockStatuses, taxClasses, lengthClasses, weightClasses, customerGroups] = yield Promise.all([
                data_source_1.AppDataSource.getRepository(stock_status_entity_1.StockStatus).find({
                    order: { name: "ASC" },
                }),
                data_source_1.AppDataSource.getRepository(tax_class_entity_1.TaxClass).find({
                    select: ["id", "title"],
                    order: { title: "ASC" },
                }),
                data_source_1.AppDataSource.getRepository(length_class_entity_1.LengthClass).find({
                    order: { lengthTitle: "ASC" },
                }),
                data_source_1.AppDataSource.getRepository(weight_class_entity_1.WeightClass).find({
                    order: { weightTitle: "ASC" },
                }),
                data_source_1.AppDataSource.getRepository(customer_group_entity_1.CustomerGroup).find({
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
                optionTypes: product_dto_1.OPTION_TYPES,
                customerGroups,
                manufacturerEndpoint: "/api/brands",
                categoryEndpoint: "/api/categories/all",
                downloadEndpoint: "/api/downloads",
                wholesalePriceUnit: "box",
                wholesaleStockUnit: "box",
            });
        }
        catch (error) {
            (0, api_error_1.respondError)(res, error);
        }
    }),
    // Get All Products (Public)
    getProducts: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { category, search: q, active, status, page = "1", limit = "10", minPrice, maxPrice, sort, stockStatusId, inStock, } = req.query;
            const take = Math.max(parseInt(limit, 10) || 10, 1);
            const skip = (Math.max(parseInt(page, 10) || 1, 1) - 1) * take;
            const sortBy = parseProductSort(sort);
            if (!sortBy) {
                res.status(400).json({ message: invalidSortMessage });
                return;
            }
            if (status && !PRODUCT_STATUSES.includes(status)) {
                res.status(400).json({
                    message: `Invalid status. Use one of: ${PRODUCT_STATUSES.join(", ")}`,
                });
                return;
            }
            // Shoppers always get active products. In the admin panel "status" takes
            // precedence over the older active=true filter.
            const statusFilter = status === "delete"
                ? "delete"
                : !req.adminView
                    ? "active"
                    : status ||
                        (active === "true" ? "active" : undefined);
            const wholesale = (0, exports.isWholesaleView)(req);
            // 1. First get the product IDs that match our filters
            const baseQuery = applyWholesaleView(applyProductStatus(productRepository
                .createQueryBuilder("product")
                .select("product.id", "id"), statusFilter), wholesale);
            const min = minPrice !== undefined && minPrice !== "" ? Number(minPrice) : undefined;
            const max = maxPrice !== undefined && maxPrice !== "" ? Number(maxPrice) : undefined;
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
            const requestedStockStatus = !wholesale && typeof stockStatusId === "string" && stockStatusId.trim()
                ? stockStatusId
                : undefined;
            if (requestedStockStatus) {
                const match = yield (0, product_service_1.findStockStatus)(data_source_1.AppDataSource.manager, requestedStockStatus);
                if (match)
                    baseQuery.andWhere("product.stockStatusId = :stockStatusId", {
                        stockStatusId: match.id,
                    });
                else
                    baseQuery.andWhere("1 = 0");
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
            const maxPriceQuery = applyProductStatus(productRepository
                .createQueryBuilder("product")
                .select(`MAX(${priceSql(wholesale)})`, "maxPrice"), statusFilter);
            const highest = yield maxPriceQuery.getRawOne();
            const maximumPrice = (highest === null || highest === void 0 ? void 0 : highest.maxPrice) == null ? null : Number(highest.maxPrice);
            const total = yield baseQuery.getCount();
            const productIds = (yield applyProductSort(baseQuery.clone(), sortBy, wholesale)
                .offset(skip)
                .limit(take)
                .getRawMany()).map((p) => p.id);
            // 2. If no products found, return empty array
            if (productIds.length === 0) {
                res.status(200).json({
                    data: [],
                    meta: {
                        total,
                        page: Math.max(parseInt(page, 10) || 1, 1),
                        limit: take,
                        totalPages: Math.ceil(total / take),
                        maximumPrice,
                    },
                });
                return;
            }
            // 3. Get complete product data, in the sorted order of the ids
            const products = yield loadProductsInOrder(productIds, ["categories", "brand", "stockStatus", "discounts"], statusFilter === "delete");
            // 4. Transform response to include only categoryIds
            const response = yield (0, exports.presentProducts)(req, products);
            res.status(200).json({
                data: response,
                meta: {
                    total,
                    page: Math.max(parseInt(page, 10) || 1, 1),
                    limit: take,
                    totalPages: Math.ceil(total / take),
                    maximumPrice,
                },
            });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal Server Error" });
        }
    }),
    //Get Single Product (Public) by category slug
    getProductById: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const product = yield productRepository.findOne({
                where: { id: req.params.id },
                relations: product_service_1.PRODUCT_RELATIONS,
            });
            if (!product ||
                (!product.isActive && !req.adminView) ||
                ((0, exports.isWholesaleView)(req) && !(0, product_pricing_service_1.isSoldWholesale)(product))) {
                res.status(404).json({ message: "Product not found" });
                return;
            }
            res
                .status(200)
                .json((yield (0, exports.presentProducts)(req, [product]))[0]);
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal Server Error" });
        }
    }),
    // Related products (by shared categories or brand)
    getRelatedProducts: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b;
        try {
            const { id } = req.params;
            const limitParam = req.query.limit;
            const take = limitParam ? parseInt(limitParam, 10) : 10;
            const product = yield productRepository.findOne({
                where: { id },
                relations: product_service_1.PRODUCT_RELATIONS,
            });
            const wholesale = (0, exports.isWholesaleView)(req);
            if (!product ||
                (!product.isActive && !req.adminView) ||
                (wholesale && !(0, product_pricing_service_1.isSoldWholesale)(product))) {
                res.status(404).json({ message: "Product not found" });
                return;
            }
            if ((_a = product.relatedProducts) === null || _a === void 0 ? void 0 : _a.length) {
                const related = yield productRepository.find({
                    where: Object.assign({ id: (0, typeorm_1.In)(product.relatedProducts.map((p) => p.id)), isActive: true }, (0, exports.wholesaleViewWhere)(req)),
                    relations: ["categories", "brand", "stockStatus", "discounts"],
                    take: Math.min(Math.max(take || 10, 1), 100),
                });
                res.json(yield (0, exports.presentProducts)(req, related.filter((p) => {
                    const date = wholesale
                        ? p.wholesaleDateAvailable
                        : p.dateAvailable;
                    return !date || date <= new Date().toISOString().slice(0, 10);
                })));
                return;
            }
            const categoryIds = (product.categories || []).map((c) => c.id);
            const brandId = (_b = product.brand) === null || _b === void 0 ? void 0 : _b.id;
            const qb = productRepository
                .createQueryBuilder("product")
                .leftJoinAndSelect("product.categories", "category")
                .leftJoinAndSelect("product.brand", "brand")
                .leftJoinAndSelect("product.stockStatus", "stockStatus")
                .leftJoinAndSelect("product.discounts", "discount")
                .where("product.id != :id", { id })
                .andWhere("product.isActive = :active", { active: true })
                .andWhere(new typeorm_1.Brackets((qb) => {
                if (categoryIds.length > 0) {
                    qb.orWhere("category.id IN (:...categoryIds)", { categoryIds });
                }
                if (brandId) {
                    qb.orWhere("brand.id = :brandId", { brandId });
                }
            }))
                .distinct(true)
                .orderBy("product.createdAt", "DESC");
            applyWholesaleView(qb, wholesale);
            if (take && !isNaN(take) && take > 0) {
                qb.take(take);
            }
            const related = yield qb.getMany();
            res
                .status(200)
                .json(yield (0, exports.presentProducts)(req, related));
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal Server Error" });
        }
    }),
    // Search products (title/summary/model/tag), paginated
    searchProducts: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const q = req.query.search || "";
            const { page = "1", limit = "10" } = req.query;
            const take = Math.max(parseInt(limit, 10) || 10, 1);
            const skip = (Math.max(parseInt(page, 10) || 1, 1) - 1) * take;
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
                .where(new typeorm_1.Brackets((qb) => {
                qb.where("product.title ILIKE :q", { q: `%${q}%` }).orWhere("product.model ILIKE :q", { q: `%${q}%` });
            }))
                .andWhere("product.isActive = :active", { active: true });
            applyWholesaleView(qb, (0, exports.isWholesaleView)(req));
            const [products, total] = yield qb
                .orderBy("product.createdAt", "DESC")
                .skip(skip)
                .take(take)
                .getManyAndCount();
            res.status(200).json({
                data: yield (0, exports.presentProducts)(req, products),
                meta: {
                    total,
                    page: Math.max(parseInt(page, 10) || 1, 1),
                    limit: take,
                    totalPages: Math.ceil(total / take),
                },
            });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal Server Error" });
        }
    }),
    // Import products from XLSX/CSV (upsert by model if provided, else title)
    importProducts: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const file = req.file;
            if (!(file === null || file === void 0 ? void 0 : file.buffer)) {
                res.status(400).json({ message: "No file uploaded" });
                return;
            }
            const workbook = XLSX.read(file.buffer, { type: "buffer" });
            const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { raw: false, blankrows: false });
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
            const errors = [], createdProducts = [], updatedProducts = [];
            for (let index = 0; index < rows.length; index++) {
                try {
                    const body = {};
                    for (const [key, value] of Object.entries(rows[index])) {
                        if (value === undefined || value === null || value === "")
                            continue;
                        if (numeric.has(key))
                            body[key] = Number(value);
                        else if (boolean.has(key)) {
                            const normalized = String(value).trim().toLowerCase();
                            if (!["true", "false", "yes", "no", "1", "0"].includes(normalized))
                                throw new Error("Invalid boolean: " + key);
                            body[key] = ["true", "yes", "1"].includes(normalized);
                        }
                        else if (json.has(key))
                            body[key] = JSON.parse(String(value));
                        else if (["categoryIds", "downloadIds", "relatedProductIds"].includes(key))
                            body[key] = String(value).trim().startsWith("[")
                                ? JSON.parse(String(value))
                                : splitIds(value);
                        else if (key === "images")
                            body.images = String(value).trim().startsWith("[")
                                ? JSON.parse(String(value))
                                : [String(value)];
                        else
                            body[key] = String(value).trim();
                    }
                    const title = body.title || body.productName;
                    if (!title)
                        throw new Error("Missing title");
                    const existing = yield productRepository.findOne({
                        where: body.model
                            ? [{ model: body.model }, { title }]
                            : [{ title }],
                    });
                    const result = yield (0, product_service_1.saveProduct)(body, existing === null || existing === void 0 ? void 0 : existing.id, true);
                    (existing ? updatedProducts : createdProducts).push({
                        id: result.id,
                        title: result.title,
                    });
                }
                catch (error) {
                    errors.push(Object.assign({ row: index + 2, error: error.message }, (error.errors ? { details: error.errors } : {})));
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
        }
        catch (error) {
            res.status(400).json({ message: "Unable to read import file" });
        }
    }),
    //Update product (Admin only)
    updateProduct: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            res.json(yield (0, product_service_1.saveProduct)(req.body, req.params.id));
        }
        catch (error) {
            (0, api_error_1.respondError)(res, error);
        }
    }),
    //Delete Product (Admin only)
    deleteProduct: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            yield (0, product_service_1.deleteProductWithSeo)(req.params.id);
            res.status(200).json({ message: "Product deleted successfully" });
        }
        catch (error) {
            (0, api_error_1.respondError)(res, error);
        }
    }),
    // Restore a soft-deleted product (Super admin only)
    restoreProduct: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            res.status(200).json(yield (0, product_service_1.restoreProduct)(req.params.id));
        }
        catch (error) {
            (0, api_error_1.respondError)(res, error);
        }
    }),
    // List soft-deleted products, most recently deleted first (Super admin only)
    getDeletedProducts: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { search: q, page = "1", limit = "10" } = req.query;
            const take = Math.max(parseInt(limit, 10) || 10, 1);
            const currentPage = Math.max(parseInt(page, 10) || 1, 1);
            const query = productRepository
                .createQueryBuilder("product")
                .withDeleted()
                .leftJoinAndSelect("product.categories", "category")
                .leftJoinAndSelect("product.brand", "brand")
                .where("product.deletedAt IS NOT NULL");
            if (typeof q === "string" && q.trim()) {
                query.andWhere("(product.title ILIKE :q OR product.model ILIKE :q OR product.sku ILIKE :q)", { q: `%${q.trim()}%` });
            }
            const [products, total] = yield query
                .orderBy("product.deletedAt", "DESC")
                .addOrderBy("product.id", "ASC")
                .skip((currentPage - 1) * take)
                .take(take)
                .getManyAndCount();
            res.status(200).json({
                data: products.map((product) => {
                    var _a, _b;
                    return ({
                        id: product.id,
                        title: product.title,
                        model: product.model,
                        sku: product.sku,
                        price: product.price,
                        quantity: product.quantity,
                        mainImage: (_b = (_a = product.images) === null || _a === void 0 ? void 0 : _a[0]) !== null && _b !== void 0 ? _b : null,
                        brand: product.brand
                            ? { id: product.brand.id, name: product.brand.name }
                            : null,
                        categories: product.categories.map(({ id, name }) => ({ id, name })),
                        deletedAt: product.deletedAt,
                    });
                }),
                meta: {
                    total,
                    page: currentPage,
                    limit: take,
                    totalPages: Math.ceil(total / take),
                },
            });
        }
        catch (error) {
            (0, api_error_1.respondError)(res, error);
        }
    }),
    getProductsByCategory: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { slug } = req.params;
            const { limit = "10", page = "1" } = req.query;
            const take = parseInt(limit);
            // Pages start at 1; negative or invalid pages fall back to page 1.
            const currentPage = Math.max(parseInt(page, 10) || 1, 1);
            const skip = (currentPage - 1) * take;
            const category = yield categoryRepository.findOne({
                where: { slug },
            });
            if (!category) {
                res.status(404).json({ message: "Category not found" });
                return;
            }
            const [products, total] = yield productRepository.findAndCount({
                where: Object.assign({ categories: { id: category.id }, isActive: true }, (0, exports.wholesaleViewWhere)(req)),
                relations: product_service_1.PRODUCT_RELATIONS,
                take,
                skip,
                order: { createdAt: "DESC" },
            });
            const formattedProducts = yield (0, exports.presentProducts)(req, products);
            res.status(200).json({
                data: formattedProducts,
                meta: {
                    total,
                    page: currentPage,
                    limit: take,
                    totalPages: Math.ceil(total / take),
                },
            });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    getProductsByCategoryId: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { id } = req.params;
            const { limit = "10", page = "1", minPrice, maxPrice, sort } = req.query;
            const sortBy = parseProductSort(sort);
            if (!sortBy) {
                res.status(400).json({ message: invalidSortMessage });
                return;
            }
            const parsedLimit = parseInt(limit, 10);
            const take = Math.max(parsedLimit || 10, 1);
            // Pages start at 1; negative or invalid pages fall back to page 1.
            const currentPage = Math.max(parseInt(page, 10) || 1, 1);
            const skip = (currentPage - 1) * take;
            const parsedMinPrice = minPrice !== undefined ? Number(minPrice) : undefined;
            const parsedMaxPrice = maxPrice !== undefined ? Number(maxPrice) : undefined;
            if (parsedMinPrice !== undefined &&
                (!Number.isFinite(parsedMinPrice) || parsedMinPrice < 0)) {
                res.status(400).json({ message: "Invalid minPrice" });
                return;
            }
            if (parsedMaxPrice !== undefined &&
                (!Number.isFinite(parsedMaxPrice) || parsedMaxPrice < 0)) {
                res.status(400).json({ message: "Invalid maxPrice" });
                return;
            }
            if (parsedMinPrice !== undefined &&
                parsedMaxPrice !== undefined &&
                parsedMinPrice > parsedMaxPrice) {
                res.status(400).json({
                    message: "minPrice cannot be greater than maxPrice",
                });
                return;
            }
            const category = yield categoryRepository.findOne({
                where: { id },
            });
            if (!category) {
                res.status(404).json({ message: "Category not found" });
                return;
            }
            const wholesale = (0, exports.isWholesaleView)(req);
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
            const [{ maxPrice: categoryMaxPrice }, total, idRows] = yield Promise.all([
                productRepository
                    .createQueryBuilder("product")
                    .innerJoin("product.categories", "category", "category.id = :categoryId", {
                    categoryId: category.id,
                })
                    .select(`MAX(${priceSql(wholesale)})`, "maxPrice")
                    .where("product.isActive = :isActive", { isActive: true })
                    .getRawOne(),
                idQuery.getCount(),
                applyProductSort(idQuery.clone(), sortBy, wholesale)
                    .offset(skip)
                    .limit(take)
                    .getRawMany(),
            ]);
            const products = yield loadProductsInOrder(idRows.map((row) => row.id), product_service_1.PRODUCT_RELATIONS);
            const formattedProducts = yield (0, exports.presentProducts)(req, products);
            res.status(200).json({
                data: formattedProducts,
                meta: {
                    total,
                    page: currentPage,
                    limit: take,
                    totalPages: Math.ceil(total / take),
                    maximumPrice: categoryMaxPrice === null ? null : Number(categoryMaxPrice),
                },
            });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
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
