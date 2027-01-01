"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.saveProduct = exports.productResponse = exports.validateProductInput = exports.normalizeProductInput = exports.validateAssetUrl = exports.cleanRichText = exports.restoreProduct = exports.deleteProductWithSeo = exports.attachProductSeoKeywords = exports.getProductSeoKeyword = exports.seoKeywordFromTitle = exports.PRODUCT_RELATIONS = exports.findStockStatus = void 0;
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const typeorm_1 = require("typeorm");
const crypto_1 = require("crypto");
const sanitize_html_1 = __importDefault(require("sanitize-html"));
const data_source_1 = require("../data-source");
const product_entity_1 = require("../entities/product.entity");
const category_entity_1 = require("../entities/category.entity");
const brand_entity_1 = require("../entities/brand.entity");
const tax_class_entity_1 = require("../entities/tax-class.entity");
const length_class_entity_1 = require("../entities/length-class.entity");
const weight_class_entity_1 = require("../entities/weight-class.entity");
const download_entity_1 = require("../entities/download.entity");
const attribute_entity_1 = require("../entities/attribute.entity");
const product_attribute_entity_1 = require("../entities/product-attribute.entity");
const product_option_entity_1 = require("../entities/product-option.entity");
const option_entity_1 = require("../entities/option.entity");
const product_discount_entity_1 = require("../entities/product-discount.entity");
const product_image_entity_1 = require("../entities/product-image.entity");
const seo_url_entity_1 = require("../entities/seo-url.entity");
const product_dto_1 = require("../dto/product.dto");
const api_error_1 = require("../utils/api-error");
const stock_status_entity_1 = require("../entities/stock-status.entity");
const system_language_service_1 = require("./system-language.service");
const customer_group_service_1 = require("./customer-group.service");
const product_pricing_service_1 = require("./product-pricing.service");
// Finds a stock status by id or name (any case); null if none matches.
const findStockStatus = (manager, value) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const text = value.trim();
    if (!text)
        return null;
    const statuses = yield manager.getRepository(stock_status_entity_1.StockStatus).find();
    return ((_b = (_a = statuses.find((s) => s.id === text)) !== null && _a !== void 0 ? _a : statuses.find((s) => s.name.trim().toLowerCase() === text.toLowerCase())) !== null && _b !== void 0 ? _b : null);
});
exports.findStockStatus = findStockStatus;
exports.PRODUCT_RELATIONS = [
    "categories",
    "brand",
    "attributes",
    "attributes.attribute",
    "attributes.attribute.attributeGroup",
    "options",
    "options.option",
    "discounts",
    "imageDetails",
    "downloads",
    "relatedProducts",
    "stockStatus",
];
const scalars = [
    "title",
    "model",
    "summary",
    "metaTitle",
    "sku",
    "mpn",
    "metaDescription",
    "metaKeyword",
    "tag",
    "price",
    "discountPrice",
    "wholesalePrice",
    "quantity",
    "unitsPerCarton",
    "wholesaleOrderQuantity",
    "weight",
    "length",
    "width",
    "height",
    "isActive",
    "package",
    "minimumQuantity",
    "subtractStock",
    "stockStatusId",
    "requiresShipping",
    "dateAvailable",
    "lengthClass",
    "weightClass",
    "sortOrder",
    "wholesaleQuantity",
    "wholesaleMinimumQuantity",
    "wholesaleRequiresShipping",
    "wholesaleDateAvailable",
    "wholesaleLength",
    "wholesaleWidth",
    "wholesaleHeight",
    "wholesaleWeight",
    "wholesaleLengthClass",
    "wholesaleWeightClass",
];
const DEFAULT_SEO_STORE = "Default";
const DEFAULT_SEO_LANGUAGE = "English";
const productSeoQuery = (id) => `product_id=${id}`;
const seoKeywordFromTitle = (title) => title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 500)
    .replace(/-+$/g, "") || "product";
exports.seoKeywordFromTitle = seoKeywordFromTitle;
const syncProductSeoUrl = (manager, product, requestedKeyword) => __awaiter(void 0, void 0, void 0, function* () {
    const repo = manager.getRepository(seo_url_entity_1.SeoUrl);
    const defaultLanguage = yield (0, system_language_service_1.getDefaultSystemLanguage)(manager);
    const query = productSeoQuery(product.id);
    const existing = yield repo.findOne({
        where: { query, store: DEFAULT_SEO_STORE, languageId: defaultLanguage.id },
    });
    let keyword = (requestedKeyword === null || requestedKeyword === void 0 ? void 0 : requestedKeyword.trim()) || (existing === null || existing === void 0 ? void 0 : existing.keyword);
    if (!keyword) {
        const base = (0, exports.seoKeywordFromTitle)(product.title);
        keyword = base;
        for (let suffix = 2; yield repo.findOne({
            where: { keyword, store: DEFAULT_SEO_STORE, languageId: defaultLanguage.id },
        }); suffix++)
            keyword = `${base.slice(0, 490)}-${suffix}`;
    }
    const conflict = yield repo.findOne({
        where: { keyword, store: DEFAULT_SEO_STORE, languageId: defaultLanguage.id },
    });
    if (conflict && conflict.id !== (existing === null || existing === void 0 ? void 0 : existing.id))
        throw new api_error_1.ApiError(409, "This SEO keyword already exists for the default English store");
    try {
        return yield repo.save(existing
            ? Object.assign(existing, {
                keyword,
                language: defaultLanguage.languageName,
                languageId: defaultLanguage.id,
                systemLanguage: defaultLanguage,
            })
            : repo.create({
                query,
                keyword,
                store: DEFAULT_SEO_STORE,
                language: defaultLanguage.languageName,
                languageId: defaultLanguage.id,
                systemLanguage: defaultLanguage,
            }));
    }
    catch (error) {
        if ((error === null || error === void 0 ? void 0 : error.code) === "23505")
            throw new api_error_1.ApiError(409, "This product or SEO keyword already has an SEO URL");
        throw error;
    }
});
const getProductSeoKeyword = (productId) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const defaultLanguage = yield (0, system_language_service_1.getDefaultSystemLanguage)();
    return (_b = (_a = (yield data_source_1.AppDataSource.getRepository(seo_url_entity_1.SeoUrl).findOne({
        where: {
            query: productSeoQuery(productId),
            store: DEFAULT_SEO_STORE,
            languageId: defaultLanguage.id,
        },
    }))) === null || _a === void 0 ? void 0 : _a.keyword) !== null && _b !== void 0 ? _b : null;
});
exports.getProductSeoKeyword = getProductSeoKeyword;
const attachProductSeoKeywords = (products) => __awaiter(void 0, void 0, void 0, function* () {
    if (!products.length)
        return [];
    const defaultLanguage = yield (0, system_language_service_1.getDefaultSystemLanguage)();
    const prefix = "product_id=";
    const rows = yield data_source_1.AppDataSource.getRepository(seo_url_entity_1.SeoUrl).find({
        where: {
            query: (0, typeorm_1.In)(products.map((product) => productSeoQuery(product.id))),
            store: DEFAULT_SEO_STORE,
            languageId: defaultLanguage.id,
        },
    });
    const byProductId = new Map(rows.map((row) => [row.query.slice(prefix.length), row.keyword]));
    return products.map((product) => {
        var _a;
        return (Object.assign(Object.assign({}, product), { seoKeyword: (_a = byProductId.get(product.id)) !== null && _a !== void 0 ? _a : null }));
    });
});
exports.attachProductSeoKeywords = attachProductSeoKeywords;
const deleteProductWithSeo = (id) => __awaiter(void 0, void 0, void 0, function* () {
    return data_source_1.AppDataSource.transaction((manager) => __awaiter(void 0, void 0, void 0, function* () {
        const productRepo = manager.getRepository(product_entity_1.Product);
        const product = yield productRepo.findOne({ where: { id } });
        if (!product)
            throw new api_error_1.ApiError(404, "Product not found");
        const defaultLanguage = yield (0, system_language_service_1.getDefaultSystemLanguage)(manager);
        yield manager.getRepository(seo_url_entity_1.SeoUrl).delete({
            query: productSeoQuery(id),
            store: DEFAULT_SEO_STORE,
            languageId: defaultLanguage.id,
        });
        // Remove only transient cart references. Order items are deliberately
        // preserved so historical and pending orders remain intact.
        yield manager.getRepository("cart_items").delete({ productId: id });
        yield manager.getRepository("wishlist_items").delete({ productId: id });
        // Category, related-product, download and message links are kept so a
        // restore brings them back. TypeORM joins hide soft-deleted products.
        yield productRepo.softRemove(product);
    }));
});
exports.deleteProductWithSeo = deleteProductWithSeo;
// Restores a soft-deleted product as inactive, so it can be reviewed before it
// goes live. The SEO URL was removed on delete and is regenerated from the title.
const restoreProduct = (id) => __awaiter(void 0, void 0, void 0, function* () {
    return data_source_1.AppDataSource.transaction((manager) => __awaiter(void 0, void 0, void 0, function* () {
        const repo = manager.getRepository(product_entity_1.Product);
        const product = yield repo.findOne({
            where: { id },
            withDeleted: true,
            lock: { mode: "pessimistic_write" },
        });
        if (!product)
            throw new api_error_1.ApiError(404, "Product not found");
        if (!product.deletedAt)
            throw new api_error_1.ApiError(409, "Product is not deleted");
        const duplicate = yield repo
            .createQueryBuilder("product")
            .where("LOWER(TRIM(product.title)) = LOWER(TRIM(:title))", {
            title: product.title,
        })
            .getOne();
        if (duplicate)
            throw new api_error_1.ApiError(409, "A product with this title already exists");
        yield repo.update(id, { deletedAt: null, isActive: false });
        const seoUrl = yield syncProductSeoUrl(manager, product);
        const restored = yield repo.findOneOrFail({
            where: { id },
            relations: exports.PRODUCT_RELATIONS,
        });
        return Object.assign(Object.assign({}, (0, exports.productResponse)(restored)), { seoKeyword: seoUrl.keyword });
    }));
});
exports.restoreProduct = restoreProduct;
const cleanRichText = (value) => (0, sanitize_html_1.default)(value, {
    allowedTags: [
        "p",
        "br",
        "strong",
        "b",
        "em",
        "i",
        "u",
        "s",
        "ul",
        "ol",
        "li",
        "blockquote",
        "a",
        "img",
        "h2",
        "h3",
        "h4",
        "span",
    ],
    allowedAttributes: {
        a: ["href", "title"],
        img: ["src", "alt", "width", "height"],
    },
    allowedSchemes: ["https", "http"],
    allowProtocolRelative: false,
});
exports.cleanRichText = cleanRichText;
const validateAssetUrl = (value) => {
    // Imported catalog files can have plain spaces in their names.
    const isLocal = typeof value === "string" && /^\/(uploads|catalog)\//.test(value);
    if (typeof value !== "string" ||
        value.length > 2048 ||
        /[\\\s\x00-\x1f]/.test(isLocal ? value.replace(/ /g, "") : value))
        throw new api_error_1.ApiError(400, "Invalid asset URL");
    if (isLocal &&
        !value.includes("..") &&
        !/%2e|%2f|%5c/i.test(value))
        return;
    try {
        const url = new URL(value);
        if (["https:", "http:"].includes(url.protocol) &&
            !url.username &&
            !url.password)
            return;
    }
    catch (_a) { }
    throw new api_error_1.ApiError(400, "Asset URL must use HTTP(S) or a local /uploads/ or /catalog/ path");
};
exports.validateAssetUrl = validateAssetUrl;
const normalizeProductInput = (input) => {
    if (!input || typeof input !== "object" || Array.isArray(input))
        throw new api_error_1.ApiError(400, "Product must be an object");
    const body = Object.assign({}, input);
    for (const [alias, key] of Object.entries({
        productName: "title",
        description: "summary",
        manufacturerId: "brandId",
        boxQuantity: "unitsPerCarton",
    })) {
        if (body[alias] !== undefined) {
            if (body[key] !== undefined && body[key] !== body[alias])
                throw new api_error_1.ApiError(400, "Conflicting " + alias + " and " + key);
            body[key] = body[alias];
            delete body[alias];
        }
    }
    // unitsPerCarton is the box size; the legacy field counts only when sent alone.
    if (body.unitsPerCarton !== undefined)
        delete body.wholesaleOrderQuantity;
    return body;
};
exports.normalizeProductInput = normalizeProductInput;
const validateProductInput = (input, creating) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const body = (0, exports.normalizeProductInput)(input);
    const dto = (0, class_transformer_1.plainToInstance)(product_dto_1.CreateProductDto, body);
    const errors = yield (0, class_validator_1.validate)(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
        validationError: { target: false, value: false },
    });
    if (errors.length)
        throw new api_error_1.ApiError(400, "Invalid product data", errors);
    if (creating)
        for (const field of [
            "title",
            "model",
            "price",
            "quantity",
            "categoryIds",
        ]) {
            if (dto[field] === undefined ||
                dto[field] === null ||
                dto[field] === "" ||
                (field === "categoryIds" && !dto.categoryIds.length))
                throw new api_error_1.ApiError(400, field + " is required");
        }
    if (!creating && !Object.keys(body).length)
        throw new api_error_1.ApiError(400, "At least one product field is required");
    if (dto.imageDetails !== undefined && dto.images !== undefined)
        throw new api_error_1.ApiError(400, "Send imageDetails or images, not both");
    if (((_a = dto.imageDetails) === null || _a === void 0 ? void 0 : _a.length) &&
        dto.imageDetails.filter((i) => i.isMain).length !== 1)
        throw new api_error_1.ApiError(400, "Choose exactly one main image");
    for (const image of dto.imageDetails || [])
        (0, exports.validateAssetUrl)(image.url);
    for (const url of dto.images || [])
        (0, exports.validateAssetUrl)(url);
    for (const discount of dto.discounts || [])
        if (discount.dateStart &&
            discount.dateEnd &&
            discount.dateEnd < discount.dateStart)
            throw new api_error_1.ApiError(400, "Discount end date must not precede start date");
    for (const option of dto.options || []) {
        const choice = ["checkbox", "select", "radio"].includes(option.type);
        if (choice && !option.values.length)
            throw new api_error_1.ApiError(400, "Choice options require values");
        if (!choice && option.values.length)
            throw new api_error_1.ApiError(400, "Text and date options cannot have choice values");
        if (new Set(option.values.map((v) => v.optionValueId)).size !==
            option.values.length)
            throw new api_error_1.ApiError(400, "Duplicate option values");
    }
    if (dto.options &&
        new Set(dto.options.map((option) => option.optionId)).size !==
            dto.options.length)
        throw new api_error_1.ApiError(400, "Duplicate product options");
    if (dto.attributes &&
        new Set(dto.attributes.map((attribute) => attribute.attributeId)).size !==
            dto.attributes.length)
        throw new api_error_1.ApiError(400, "Duplicate product attributes");
    return dto;
});
exports.validateProductInput = validateProductInput;
const productResponse = (product, admin = false) => {
    var _a, _b, _c, _d, _e, _f, _g;
    if (!product)
        return null;
    const { categories = [], brand, relatedProducts = [], downloads = [], stockStatus } = product, data = __rest(product, ["categories", "brand", "relatedProducts", "downloads", "stockStatus"]);
    const orderedImages = [...(product.imageDetails || [])].sort((a, b) => Number(b.isMain) - Number(a.isMain) ||
        a.sortOrder - b.sortOrder ||
        a.id.localeCompare(b.id));
    const result = Object.assign(Object.assign({}, data), { discountPrice: (0, product_pricing_service_1.retailPrice)(data), tag: (_a = data.tag) !== null && _a !== void 0 ? _a : null, categoryIds: categories.map((c) => c.id), stockStatus: stockStatus
            ? { id: stockStatus.id, name: stockStatus.name }
            : null, brandId: (_b = brand === null || brand === void 0 ? void 0 : brand.id) !== null && _b !== void 0 ? _b : null, manufacturerId: (_c = brand === null || brand === void 0 ? void 0 : brand.id) !== null && _c !== void 0 ? _c : null, boxQuantity: product.unitsPerCarton, relatedProductIds: relatedProducts.map((p) => p.id), downloadIds: downloads.map((d) => d.id), downloads: downloads.map((d) => (admin ? d : { id: d.id, name: d.name })) });
    if (product.imageDetails) {
        result.imageDetails = orderedImages;
        result.images = orderedImages.map((i) => i.url);
        result.mainImage = (_e = (_d = orderedImages.find((i) => i.isMain)) === null || _d === void 0 ? void 0 : _d.url) !== null && _e !== void 0 ? _e : null;
    }
    else
        result.mainImage = (_g = (_f = product.images) === null || _f === void 0 ? void 0 : _f[0]) !== null && _g !== void 0 ? _g : null;
    if (result.attributes)
        result.attributes = result.attributes.map((row) => {
            var _a, _b, _c;
            return ({
                id: row.id,
                productId: row.productId,
                attributeId: row.attributeId,
                name: (_b = (_a = row.attribute) === null || _a === void 0 ? void 0 : _a.name) !== null && _b !== void 0 ? _b : row.name,
                text: row.text,
                sortOrder: row.sortOrder,
                attribute: (_c = row.attribute) !== null && _c !== void 0 ? _c : null,
            });
        });
    if (result.options)
        result.options = result.options.map((row) => {
            var _a, _b, _c, _d, _e;
            return ({
                id: row.id,
                productId: row.productId,
                optionId: row.optionId,
                name: (_b = (_a = row.option) === null || _a === void 0 ? void 0 : _a.name) !== null && _b !== void 0 ? _b : row.name,
                type: (_d = (_c = row.option) === null || _c === void 0 ? void 0 : _c.type) !== null && _d !== void 0 ? _d : row.type,
                required: row.required,
                sortOrder: row.sortOrder,
                values: row.values.map((value) => {
                    // Existing option values may still contain retired fields in JSONB.
                    const _a = value, { points, pointsPrefix } = _a, currentValue = __rest(_a, ["points", "pointsPrefix"]);
                    return currentValue;
                }),
                option: (_e = row.option) !== null && _e !== void 0 ? _e : null,
            });
        });
    for (const key of ["attributes", "options"])
        if (result[key])
            result[key] = [...result[key]].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
    return result;
};
exports.productResponse = productResponse;
// A product's weight / length class must exist in Localisation (matched by title or
// unit, ignoring case); it is stored as the class's lowercase title, e.g. "pound".
const resolveMeasureClass = (manager, kind, value) => __awaiter(void 0, void 0, void 0, function* () {
    const name = value.trim().toLowerCase();
    const [entity, alias, title, unit] = kind === "weight"
        ? [weight_class_entity_1.WeightClass, "weightClass", "weightTitle", "weightUnit"]
        : [length_class_entity_1.LengthClass, "lengthClass", "lengthTitle", "lengthUnit"];
    const match = yield manager
        .getRepository(entity)
        .createQueryBuilder(alias)
        .where(`(LOWER(${alias}.${title}) = :name OR LOWER(${alias}.${unit}) = :name)`, { name })
        .getOne();
    if (!match)
        throw new api_error_1.ApiError(400, `Unknown ${kind} class "${value}". Add it in Localisation first.`);
    return match[title].trim().toLowerCase();
});
const resolveIds = (manager, entity, ids, label) => __awaiter(void 0, void 0, void 0, function* () {
    if (!ids.length)
        return [];
    const rows = yield manager
        .getRepository(entity)
        .findBy({ id: (0, typeorm_1.In)(ids) });
    if (rows.length !== ids.length)
        throw new api_error_1.ApiError(400, "Invalid " + label);
    return rows;
});
const replaceRows = (manager, entity, productId, rows, transform) => __awaiter(void 0, void 0, void 0, function* () {
    const repo = manager.getRepository(entity);
    const old = yield repo.findBy({ productId });
    const ids = rows.filter((r) => r.id).map((r) => r.id);
    if (new Set(ids).size !== ids.length ||
        ids.some((id) => !old.some((r) => r.id === id)))
        throw new api_error_1.ApiError(400, "Invalid or duplicate nested row ID");
    const keep = rows.map((row, i) => (Object.assign(Object.assign({}, transform(row, i, old.find((r) => r.id === row.id))), { id: row.id || (0, crypto_1.randomUUID)(), productId })));
    if (entity === product_image_entity_1.ProductImage)
        yield repo.update({ productId }, { isMain: false });
    const removed = old.filter((r) => !ids.includes(r.id)).map((r) => r.id);
    if (removed.length)
        yield repo.delete(removed);
    if (keep.length)
        yield repo.save(keep);
});
// A discount replaces the base price, so it must be lower: the per-box
// wholesalePrice for the "Wholesaler" group, the unit price for any other group.
// An empty wholesalePrice counts as 0, so it allows no wholesale discount.
const assertDiscountsBelowPrice = (discounts, product, wholesalerGroupId) => {
    const tooHigh = discounts.some((discount) => Number(discount.price) >=
        Number(discount.customerGroupId === wholesalerGroupId
            ? product.wholesalePrice
            : product.price));
    if (tooHigh)
        throw new api_error_1.ApiError(400, "Discount price must be lower than the product price");
};
const saveProduct = (input_1, id_1, ...args_1) => __awaiter(void 0, [input_1, id_1, ...args_1], void 0, function* (input, id, legacyImport = false) {
    const dto = yield (0, exports.validateProductInput)(input, !id && !legacyImport);
    if (!id && (dto.title === undefined || dto.price === undefined))
        throw new api_error_1.ApiError(400, "title and price are required");
    return data_source_1.AppDataSource.transaction((manager) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b, _c, _d, _e, _f, _g;
        const repo = manager.getRepository(product_entity_1.Product);
        let product = id
            ? yield repo.findOne({
                where: { id },
                lock: { mode: "pessimistic_write" },
            })
            : repo.create({ summary: "", images: [], categories: [] });
        if (!product)
            throw new api_error_1.ApiError(404, "Product not found");
        const { price: oldPrice, wholesalePrice: oldWholesalePrice } = product;
        for (const key of scalars)
            if (dto[key] !== undefined)
                product[key] = dto[key];
        if (dto.title !== undefined) {
            const duplicate = yield repo
                .createQueryBuilder("product")
                .where("LOWER(TRIM(product.title)) = LOWER(TRIM(:title))", {
                title: dto.title,
            })
                .andWhere(id ? "product.id <> :id" : "1 = 1", { id })
                .getOne();
            if (duplicate)
                throw new api_error_1.ApiError(409, "A product with this title already exists");
        }
        // inStock is derived from the retail quantity (always true when stock is
        // not tracked); any client value is ignored.
        if (!id || dto.quantity !== undefined || dto.subtractStock !== undefined)
            product.inStock = (0, product_pricing_service_1.computeInStock)(product);
        for (const [key, kind] of [
            ["weightClass", "weight"],
            ["wholesaleWeightClass", "weight"],
            ["lengthClass", "length"],
            ["wholesaleLengthClass", "length"],
        ])
            if (dto[key] !== undefined)
                product[key] = yield resolveMeasureClass(manager, kind, dto[key]);
        if (dto.stockStatusId !== undefined) {
            product.stockStatus = (yield resolveIds(manager, stock_status_entity_1.StockStatus, [dto.stockStatusId], "stockStatusId"))[0];
            product.stockStatusId = product.stockStatus.id;
        }
        else if (!id && !product.stockStatusId) {
            const statusRepository = manager.getRepository(stock_status_entity_1.StockStatus);
            product.stockStatus =
                (_a = (yield statusRepository
                    .createQueryBuilder("status")
                    .where("LOWER(status.name) = LOWER(:name)", { name: "Out Of Stock" })
                    .getOne())) !== null && _a !== void 0 ? _a : (yield statusRepository.findOne({ order: { name: "ASC" } }));
            if (!product.stockStatus) {
                throw new api_error_1.ApiError(400, "Create a stock status before creating products");
            }
            product.stockStatusId = product.stockStatus.id;
        }
        if (dto.summary !== undefined)
            product.summary = (0, exports.cleanRichText)(dto.summary);
        if (dto.unitsPerCarton !== undefined)
            product.wholesaleOrderQuantity =
                dto.unitsPerCarton === null ? null : String(dto.unitsPerCarton);
        else if (dto.wholesaleOrderQuantity !== undefined)
            product.unitsPerCarton =
                dto.wholesaleOrderQuantity === null
                    ? null
                    : Number(dto.wholesaleOrderQuantity);
        if (dto.categoryIds !== undefined)
            product.categories = yield resolveIds(manager, category_entity_1.Category, dto.categoryIds, "categoryIds");
        if (dto.brandId !== undefined)
            product.brand =
                dto.brandId === null
                    ? null
                    : (yield resolveIds(manager, brand_entity_1.Brand, [dto.brandId], "brandId"))[0];
        if (dto.taxClassId !== undefined) {
            product.taxClass =
                dto.taxClassId === null
                    ? null
                    : (yield resolveIds(manager, tax_class_entity_1.TaxClass, [dto.taxClassId], "taxClassId"))[0];
            product.taxClassId = (_c = (_b = product.taxClass) === null || _b === void 0 ? void 0 : _b.id) !== null && _c !== void 0 ? _c : null;
        }
        if (dto.relatedProductIds !== undefined) {
            if (id && dto.relatedProductIds.includes(id))
                throw new api_error_1.ApiError(400, "Product cannot be related to itself");
            product.relatedProducts = yield resolveIds(manager, product_entity_1.Product, dto.relatedProductIds, "relatedProductIds");
        }
        if (dto.downloadIds !== undefined)
            product.downloads = yield resolveIds(manager, download_entity_1.Download, dto.downloadIds, "downloadIds");
        if (dto.package !== undefined) {
            for (const key of ["length", "width", "height"])
                product[key] = (_e = (_d = dto.package) === null || _d === void 0 ? void 0 : _d[key]) !== null && _e !== void 0 ? _e : null;
        }
        else if (["length", "width", "height"].some((key) => dto[key] !== undefined)) {
            product.package = {
                length: product.length,
                width: product.width,
                height: product.height,
            };
        }
        yield repo.save(product);
        const seoUrl = yield syncProductSeoUrl(manager, product, dto.seoKeyword);
        if (dto.attributes !== undefined) {
            const masterAttributes = yield resolveIds(manager, attribute_entity_1.Attribute, dto.attributes.map((row) => row.attributeId), "attributeId");
            const attributeById = new Map(masterAttributes.map((attribute) => [attribute.id, attribute]));
            yield replaceRows(manager, product_attribute_entity_1.ProductAttribute, product.id, dto.attributes, (row, index) => {
                var _a;
                return ({
                    attributeId: row.attributeId,
                    name: attributeById.get(row.attributeId).name,
                    text: (0, exports.cleanRichText)(row.text),
                    sortOrder: (_a = row.sortOrder) !== null && _a !== void 0 ? _a : index,
                });
            });
        }
        if (dto.discounts !== undefined) {
            yield (0, customer_group_service_1.resolveCustomerGroups)(dto.discounts.map((row) => row.customerGroupId), "discount customerGroupId", manager);
            assertDiscountsBelowPrice(dto.discounts, product, yield (0, customer_group_service_1.findDefaultCustomerGroupId)("wholesaler", manager));
            yield replaceRows(manager, product_discount_entity_1.ProductDiscount, product.id, dto.discounts, (row) => (Object.assign(Object.assign({}, row), { dateStart: row.dateStart || null, dateEnd: row.dateEnd || null })));
        }
        else if (id) {
            // Stored discounts must stay valid when a price changes without them.
            const priceChanged = Number(product.price) !== Number(oldPrice);
            const wholesalePriceChanged = Number(product.wholesalePrice) !== Number(oldWholesalePrice);
            if (priceChanged || wholesalePriceChanged) {
                const wholesalerGroupId = yield (0, customer_group_service_1.findDefaultCustomerGroupId)("wholesaler", manager);
                const stored = yield manager
                    .getRepository(product_discount_entity_1.ProductDiscount)
                    .findBy({ productId: product.id });
                assertDiscountsBelowPrice(stored.filter((discount) => discount.customerGroupId === wholesalerGroupId
                    ? wholesalePriceChanged
                    : priceChanged), product, wholesalerGroupId);
            }
        }
        if (dto.options !== undefined) {
            const masterOptions = yield resolveIds(manager, option_entity_1.CatalogOption, dto.options.map((row) => row.optionId), "optionId");
            const optionById = new Map(masterOptions.map((option) => [option.id, option]));
            yield replaceRows(manager, product_option_entity_1.ProductOption, product.id, dto.options, (row, index, old) => {
                var _a;
                const master = optionById.get(row.optionId);
                if (!master)
                    throw new api_error_1.ApiError(400, "Invalid optionId");
                if (row.type !== master.type)
                    throw new api_error_1.ApiError(400, "Product option type does not match the master option");
                const choice = ["checkbox", "select", "radio"].includes(master.type);
                const masterValueById = new Map((master.values || []).map((value) => [value.id, value]));
                if (choice &&
                    row.values.some((value) => !value.optionValueId || !masterValueById.has(value.optionValueId)))
                    throw new api_error_1.ApiError(400, "Invalid master option value");
                const oldIds = new Set(((old === null || old === void 0 ? void 0 : old.values) || []).map((v) => v.id));
                const incomingIds = row.values.filter((v) => v.id).map((v) => v.id);
                if (new Set(incomingIds).size !== incomingIds.length ||
                    incomingIds.some((v) => !oldIds.has(v)))
                    throw new api_error_1.ApiError(400, "Invalid or duplicate option value ID");
                return {
                    optionId: master.id,
                    name: master.name,
                    type: master.type,
                    required: row.required,
                    sortOrder: (_a = row.sortOrder) !== null && _a !== void 0 ? _a : index,
                    values: row.values.map((v) => (Object.assign(Object.assign({ quantity: 0, subtractStock: true, pricePrefix: "+", price: 0, weightPrefix: "+", weight: 0 }, v), { optionValueId: v.optionValueId || null, value: v.optionValueId
                            ? masterValueById.get(v.optionValueId).name
                            : v.value.trim(), id: v.id || (0, crypto_1.randomUUID)() }))),
                };
            });
        }
        const images = (_f = dto.imageDetails) !== null && _f !== void 0 ? _f : (_g = dto.images) === null || _g === void 0 ? void 0 : _g.map((url, i) => ({ url, isMain: i === 0, sortOrder: i }));
        if (images !== undefined) {
            if (new Set(images.map((i) => i.url)).size !== images.length)
                throw new api_error_1.ApiError(400, "Duplicate image URLs");
            yield replaceRows(manager, product_image_entity_1.ProductImage, product.id, images, (row) => row);
            product.images = [...images]
                .sort((a, b) => Number(b.isMain) - Number(a.isMain) || a.sortOrder - b.sortOrder)
                .map((i) => i.url);
            yield repo.save(product);
        }
        const response = (0, exports.productResponse)(yield repo.findOne({
            where: { id: product.id },
            relations: exports.PRODUCT_RELATIONS,
        }), true);
        response.seoKeyword = seoUrl.keyword;
        return response;
    }));
});
exports.saveProduct = saveProduct;
