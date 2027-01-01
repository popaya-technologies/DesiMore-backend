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
exports.CategoryController = void 0;
const data_source_1 = require("../data-source");
const category_entity_1 = require("../entities/category.entity");
const parent_category_entity_1 = require("../entities/parent-category.entity");
const category_dto_1 = require("../dto/category.dto");
const class_validator_1 = require("class-validator");
const XLSX = __importStar(require("xlsx"));
const seo_url_entity_1 = require("../entities/seo-url.entity");
const system_language_service_1 = require("../services/system-language.service");
const category_seo_service_1 = require("../services/category-seo.service");
const page_entity_1 = require("../entities/page.entity");
const api_error_1 = require("../utils/api-error");
const categoryRepository = data_source_1.AppDataSource.getRepository(category_entity_1.Category);
const parentCategoryRepository = data_source_1.AppDataSource.getRepository(parent_category_entity_1.ParentCategory);
const seoUrlRepository = data_source_1.AppDataSource.getRepository(seo_url_entity_1.SeoUrl);
const categorySeoQuery = (id) => `category_id=${id}`;
const syncCategorySeoUrl = (manager, category) => __awaiter(void 0, void 0, void 0, function* () {
    if (!category.keyword)
        return;
    const seoUrlRepository = manager.getRepository(seo_url_entity_1.SeoUrl);
    const defaultLanguage = yield (0, system_language_service_1.getDefaultSystemLanguage)(manager);
    const query = categorySeoQuery(category.id);
    const existing = yield seoUrlRepository.findOne({
        where: { query, store: "Default", languageId: defaultLanguage.id },
    });
    const conflict = yield seoUrlRepository.findOne({
        where: { keyword: category.keyword, store: "Default", languageId: defaultLanguage.id },
    });
    if (conflict && conflict.id !== (existing === null || existing === void 0 ? void 0 : existing.id)) {
        const error = new Error("This SEO keyword is already used by another resource");
        error.status = 409;
        throw error;
    }
    yield seoUrlRepository.save(existing
        ? Object.assign(existing, {
            keyword: category.keyword,
            language: defaultLanguage.languageName,
            languageId: defaultLanguage.id,
            systemLanguage: defaultLanguage,
        })
        : seoUrlRepository.create({
            query,
            keyword: category.keyword,
            store: "Default",
            language: defaultLanguage.languageName,
            languageId: defaultLanguage.id,
            systemLanguage: defaultLanguage,
        }));
});
// The category and its SEO URL are saved together: if one fails, neither is kept.
const saveCategoryWithSeoUrl = (category) => data_source_1.AppDataSource.transaction((manager) => __awaiter(void 0, void 0, void 0, function* () {
    const saved = yield manager.getRepository(category_entity_1.Category).save(category);
    yield syncCategorySeoUrl(manager, saved);
    return saved;
}));
const PAGE_KEYWORD_MESSAGE = "This SEO keyword is already used by a page";
const isPageKeyword = (keyword) => data_source_1.AppDataSource.getRepository(page_entity_1.Page)
    .findOne({ where: { slug: keyword } })
    .then(Boolean);
// Empty SEO fields become null, so validation skips them and they can be filled
// in from the category name.
const clearBlankSeoFields = (dto) => {
    for (const key of ["metaTitle", "keyword"])
        if (typeof dto[key] === "string" && !dto[key].trim())
            dto[key] = null;
};
const categoryError = (res, error, fallback) => {
    if ((error === null || error === void 0 ? void 0 : error.code) === "23505") {
        res.status(409).json({ message: "This category name or SEO keyword is already in use" });
        return;
    }
    if (error === null || error === void 0 ? void 0 : error.status) {
        res.status(error.status).json({ message: error.message });
        return;
    }
    console.error(fallback, error);
    res.status(500).json({ message: fallback });
};
const toBool = (val) => {
    if (val === undefined || val === null || val === "")
        return undefined;
    if (typeof val === "boolean")
        return val;
    const normalized = String(val).trim().toLowerCase();
    if (["1", "true", "yes", "y"].includes(normalized))
        return true;
    if (["0", "false", "no", "n"].includes(normalized))
        return false;
    return undefined;
};
const toInt = (val) => {
    if (val === undefined || val === null || val === "")
        return undefined;
    const n = Number(val);
    return Number.isFinite(n) ? n : undefined;
};
const toMaybeString = (val) => {
    if (val === undefined || val === null)
        return undefined;
    const t = val.toString().trim();
    return t ? t : undefined;
};
exports.CategoryController = {
    //Create Category (Admin only)
    createCategory: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b, _c, _d, _e, _f, _g, _h, _j;
        try {
            const categoryRepository = data_source_1.AppDataSource.getRepository(category_entity_1.Category);
            const parentCategoryRepository = data_source_1.AppDataSource.getRepository(parent_category_entity_1.ParentCategory);
            const categoryDto = new category_dto_1.CreateCategoryDto();
            Object.assign(categoryDto, req.body);
            clearBlankSeoFields(categoryDto);
            const errors = yield (0, class_validator_1.validate)(categoryDto);
            if (errors.length > 0) {
                res.status(400).json({
                    message: (0, api_error_1.validationMessage)(errors),
                    errors,
                });
                return;
            }
            const existingName = yield categoryRepository.findOne({
                where: {
                    name: categoryDto.name,
                },
            });
            if (existingName) {
                res.status(409).json({
                    message: "Category with this name already exists",
                });
                return;
            }
            (_a = categoryDto.metaTitle) !== null && _a !== void 0 ? _a : (categoryDto.metaTitle = categoryDto.name);
            (_b = categoryDto.keyword) !== null && _b !== void 0 ? _b : (categoryDto.keyword = yield (0, category_seo_service_1.generateCategoryKeyword)(categoryDto.name));
            // A typed SEO URL must not take a storefront page's address.
            if ((0, category_seo_service_1.isReservedKeyword)(categoryDto.keyword)) {
                res.status(400).json({ message: category_seo_service_1.RESERVED_KEYWORD_MESSAGE });
                return;
            }
            const existingKeyword = yield categoryRepository.findOne({
                where: {
                    keyword: categoryDto.keyword,
                },
            });
            if (existingKeyword) {
                res.status(409).json({
                    message: "Category with this SEO keyword already exists",
                });
                return;
            }
            const globalKeyword = yield seoUrlRepository.findOne({
                where: { keyword: categoryDto.keyword, store: "Default", language: "English" },
            });
            if (globalKeyword) {
                res.status(409).json({ message: "This SEO keyword is already used by another resource" });
                return;
            }
            if (yield isPageKeyword(categoryDto.keyword)) {
                res.status(409).json({ message: PAGE_KEYWORD_MESSAGE });
                return;
            }
            let parentCategory = null;
            if (categoryDto.parentCategoryId) {
                parentCategory = yield parentCategoryRepository.findOne({
                    where: {
                        id: categoryDto.parentCategoryId,
                    },
                });
                if (!parentCategory) {
                    res.status(400).json({
                        message: "Parent category not found",
                    });
                    return;
                }
            }
            const category = categoryRepository.create({
                name: categoryDto.name,
                // Unique even when an old (renamed) category still holds this name's slug.
                slug: yield (0, category_seo_service_1.generateCategorySlug)(categoryDto.name),
                description: (_c = categoryDto.description) !== null && _c !== void 0 ? _c : null,
                image: (_d = categoryDto.image) !== null && _d !== void 0 ? _d : null,
                isActive: (_e = categoryDto.isActive) !== null && _e !== void 0 ? _e : true,
                displayOrder: (_f = categoryDto.displayOrder) !== null && _f !== void 0 ? _f : 0,
                parentCategoryId: (_g = categoryDto.parentCategoryId) !== null && _g !== void 0 ? _g : null,
                metaTitle: categoryDto.metaTitle,
                metaDescription: (_h = categoryDto.metaDescription) !== null && _h !== void 0 ? _h : null,
                metaKeywords: (_j = categoryDto.metaKeywords) !== null && _j !== void 0 ? _j : null,
                keyword: categoryDto.keyword,
                parentCategory,
            });
            const savedCategory = yield saveCategoryWithSeoUrl(category);
            const result = yield categoryRepository.findOne({
                where: {
                    id: savedCategory.id,
                },
                relations: {
                    parentCategory: true,
                },
            });
            res.status(201).json(result);
        }
        catch (error) {
            categoryError(res, error, "Failed to create category");
        }
    }),
    //Get all Categories (public)
    getCategories: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { search: q, page = "1", limit = "10" } = req.query;
            const take = Math.max(parseInt(limit, 10) || 10, 1);
            const skip = (Math.max(parseInt(page, 10) || 1, 1) - 1) * take;
            const qb = categoryRepository
                .createQueryBuilder("category")
                .leftJoin("category.products", "product")
                .leftJoinAndSelect("category.parentCategory", "parentCategory");
            // The storefront exposes only active categories, including empty ones.
            qb.where("category.isActive = :isActive", { isActive: true });
            const searchTerm = typeof q === "string" ? q.trim() : "";
            // if (searchTerm) {
            //   qb.andWhere(
            //     "(category.name ILIKE :q OR parentCategory.name ILIKE :q)",
            //     { q: `%${searchTerm}%` },
            //   );
            // }
            if (searchTerm) {
                qb.andWhere("(category.name ILIKE :q)", { q: `%${searchTerm}%` });
            }
            const [categories, total] = yield qb
                .distinct(true)
                .orderBy("category.displayOrder", "ASC")
                .skip(skip)
                .take(take)
                .getManyAndCount();
            const productCounts = categories.length
                ? yield categoryRepository
                    .createQueryBuilder("category")
                    .leftJoin("category.products", "product")
                    .select("category.id", "categoryId")
                    .addSelect("COUNT(DISTINCT product.id)", "productCount")
                    .where("category.id IN (:...categoryIds)", {
                    categoryIds: categories.map((category) => category.id),
                })
                    .groupBy("category.id")
                    .getRawMany()
                : [];
            const productCountByCategory = new Map(productCounts.map((row) => [row.categoryId, Number(row.productCount)]));
            res.status(200).json({
                data: categories.map((category) => {
                    var _a;
                    return (Object.assign(Object.assign({}, category), { productCount: (_a = productCountByCategory.get(category.id)) !== null && _a !== void 0 ? _a : 0 }));
                }),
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
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    searchCategories: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        const q = typeof req.query.search === "string" ? req.query.search.trim() : "";
        if (!q) {
            res.status(400).json({ message: "Query parameter search is required" });
            return;
        }
        try {
            const { page = "1", limit = "10" } = req.query;
            const currentPage = Math.max(parseInt(page, 10) || 1, 1);
            const take = Math.max(parseInt(limit, 10) || 10, 1);
            const [categories, total] = yield categoryRepository
                .createQueryBuilder("category")
                .leftJoinAndSelect("category.parentCategory", "parentCategory")
                .where("category.name ILIKE :q", { q: `%${q}%` })
                .andWhere("category.isActive = :active", { active: true })
                .orderBy("category.displayOrder", "ASC")
                .addOrderBy("category.id", "ASC")
                .skip((currentPage - 1) * take)
                .take(take)
                .getManyAndCount();
            res.status(200).json({
                data: categories,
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
    //Get all Categories (admin - includes empty categories)
    getAllCategoriesAdmin: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { active, page = "1", limit, search: q } = req.query;
            // No limit in the query means return every matching category.
            const paginate = limit !== undefined && limit !== "";
            const take = paginate ? Math.max(parseInt(limit, 10) || 10, 1) : undefined;
            const currentPage = paginate ? Math.max(parseInt(page, 10) || 1, 1) : 1;
            const skip = take ? (currentPage - 1) * take : undefined;
            const qb = categoryRepository
                .createQueryBuilder("category")
                .leftJoinAndSelect("category.parentCategory", "parentCategory");
            if (active === "true") {
                qb.where("category.isActive = :isActive", { isActive: true });
            }
            if (q && typeof q === "string" && q.trim()) {
                qb.andWhere("category.name ILIKE :q or parentCategory.name ILIKE :q", { q: `%${q.trim()}%` });
            }
            const [categories, total] = yield qb
                .orderBy("category.displayOrder", "ASC")
                .skip(skip)
                .take(take)
                .getManyAndCount();
            res.status(200).json({
                data: categories,
                meta: {
                    total,
                    page: currentPage,
                    limit: take !== null && take !== void 0 ? take : total,
                    totalPages: take ? Math.ceil(total / take) : total > 0 ? 1 : 0,
                },
            });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    // Get all category names with ids (public)
    getCategoryNames: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const categories = yield categoryRepository.find({
                select: ["id", "name"],
                where: req.adminView ? {} : { isActive: true },
                order: { name: "ASC" },
            });
            res.status(200).json(categories);
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    // Get Single Category (Public). Its products come from the product routes.
    getCategoryBySlug: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const category = yield categoryRepository.findOne({
                where: { slug: req.params.slug },
                relations: ["parentCategory"],
            });
            if (!category || (!category.isActive && !req.adminView)) {
                res.status(404).json({ message: "Category not found" });
                return;
            }
            res.status(200).json(category);
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    getCategoryById: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            // A malformed id is "not found", not a database error.
            if (!(0, class_validator_1.isUUID)(req.params.id)) {
                res.status(404).json({ message: "Category not found" });
                return;
            }
            const category = yield categoryRepository.findOne({
                where: { id: req.params.id },
                relations: ["parentCategory"],
            });
            if (!category || (!category.isActive && !req.adminView)) {
                res.status(404).json({ message: "Category not found" });
                return;
            }
            res.status(200).json(category);
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    // Update Category (Admin only)
    updateCategory: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a;
        try {
            const categoryRepository = data_source_1.AppDataSource.getRepository(category_entity_1.Category);
            const parentCategoryRepository = data_source_1.AppDataSource.getRepository(parent_category_entity_1.ParentCategory);
            const category = yield categoryRepository.findOne({
                where: {
                    id: req.params.id,
                },
                relations: {
                    parentCategory: true,
                },
            });
            if (!category) {
                res.status(404).json({
                    message: "Category not found",
                });
                return;
            }
            const categoryDto = new category_dto_1.UpdateCategoryDto();
            Object.assign(categoryDto, req.body);
            clearBlankSeoFields(categoryDto);
            const errors = yield (0, class_validator_1.validate)(categoryDto);
            if (errors.length > 0) {
                res.status(400).json({
                    message: (0, api_error_1.validationMessage)(errors),
                    errors,
                });
                return;
            }
            // Check duplicate category name
            if (categoryDto.name !== undefined) {
                const existingName = yield categoryRepository.findOne({
                    where: {
                        name: categoryDto.name,
                    },
                });
                if (existingName && existingName.id !== category.id) {
                    res.status(409).json({
                        message: "Category with this name already exists",
                    });
                    return;
                }
            }
            // Fields left out stay unchanged. An emptied SEO URL keeps the saved one, so
            // existing links keep working.
            const name = (_a = categoryDto.name) !== null && _a !== void 0 ? _a : category.name;
            if (categoryDto.metaTitle === null)
                categoryDto.metaTitle = name;
            if (categoryDto.keyword === null)
                categoryDto.keyword =
                    category.keyword || (yield (0, category_seo_service_1.generateCategoryKeyword)(name, category.id));
            // A typed SEO URL must not take a storefront page's address.
            if (categoryDto.keyword !== undefined &&
                categoryDto.keyword !== null &&
                categoryDto.keyword !== category.keyword &&
                (0, category_seo_service_1.isReservedKeyword)(categoryDto.keyword)) {
                res.status(400).json({ message: category_seo_service_1.RESERVED_KEYWORD_MESSAGE });
                return;
            }
            // Check duplicate SEO keyword
            if (categoryDto.keyword !== undefined) {
                const existingKeyword = yield categoryRepository.findOne({
                    where: {
                        keyword: categoryDto.keyword,
                    },
                });
                if (existingKeyword && existingKeyword.id !== category.id) {
                    res.status(409).json({
                        message: "Category with this SEO keyword already exists",
                    });
                    return;
                }
                const globalKeyword = yield seoUrlRepository.findOne({
                    where: { keyword: categoryDto.keyword, store: "Default", language: "English" },
                });
                if (globalKeyword && globalKeyword.query !== categorySeoQuery(category.id)) {
                    res.status(409).json({ message: "This SEO keyword is already used by another resource" });
                    return;
                }
            }
            if (categoryDto.keyword !== undefined &&
                categoryDto.keyword !== category.keyword &&
                (yield isPageKeyword(categoryDto.keyword))) {
                res.status(409).json({ message: PAGE_KEYWORD_MESSAGE });
                return;
            }
            // Parent category
            if (categoryDto.parentCategoryId !== undefined) {
                if (categoryDto.parentCategoryId === null) {
                    category.parentCategory = null;
                    category.parentCategoryId = null;
                }
                else {
                    const parentCategory = yield parentCategoryRepository.findOne({
                        where: {
                            id: categoryDto.parentCategoryId,
                        },
                    });
                    if (!parentCategory) {
                        res.status(400).json({
                            message: "Parent category not found",
                        });
                        return;
                    }
                    category.parentCategory = parentCategory;
                    category.parentCategoryId = categoryDto.parentCategoryId;
                }
            }
            // General fields
            if (categoryDto.name !== undefined) {
                category.name = categoryDto.name;
            }
            if (categoryDto.description !== undefined) {
                category.description = categoryDto.description || null;
            }
            if (categoryDto.image !== undefined) {
                category.image = categoryDto.image || null;
            }
            if (categoryDto.isActive !== undefined) {
                category.isActive = categoryDto.isActive;
            }
            if (categoryDto.displayOrder !== undefined) {
                category.displayOrder = categoryDto.displayOrder;
            }
            // SEO fields
            if (categoryDto.metaTitle !== undefined) {
                category.metaTitle = categoryDto.metaTitle;
            }
            if (categoryDto.metaDescription !== undefined) {
                category.metaDescription = categoryDto.metaDescription || null;
            }
            if (categoryDto.metaKeywords !== undefined) {
                category.metaKeywords = categoryDto.metaKeywords || null;
            }
            if (categoryDto.keyword !== undefined) {
                category.keyword = categoryDto.keyword;
            }
            const updatedCategory = yield saveCategoryWithSeoUrl(category);
            const result = yield categoryRepository.findOne({
                where: {
                    id: updatedCategory.id,
                },
                relations: {
                    parentCategory: true,
                },
            });
            res.status(200).json(result);
        }
        catch (error) {
            categoryError(res, error, "Failed to update category");
        }
    }),
    // Delete Category (Admin only)
    deleteCategory: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const category = yield categoryRepository.findOne({
                where: { id: req.params.id },
                relations: ["products"],
            });
            if (!category) {
                res.status(404).json({ message: "Category not found" });
                return;
            }
            if (category.products && category.products.length > 0) {
                res.status(400).json({
                    message: "Cannot delete category with associated products",
                });
                return;
            }
            // Removed together: if one fails, both are kept.
            yield data_source_1.AppDataSource.transaction((manager) => __awaiter(void 0, void 0, void 0, function* () {
                yield manager.getRepository(seo_url_entity_1.SeoUrl).delete({
                    query: categorySeoQuery(category.id),
                    store: "Default",
                    language: "English",
                });
                yield manager.getRepository(category_entity_1.Category).remove(category);
            }));
            res.status(204).send();
        }
        catch (error) {
            // Deleted products keep their category so they can be restored. They are
            // not in category.products, but the database still refuses the delete.
            if ((error === null || error === void 0 ? void 0 : error.code) === "23503") {
                res.status(409).json({
                    message: "Cannot delete this category because deleted products still use it",
                });
                return;
            }
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    // Import categories from uploaded XLSX/CSV; parentCategoryId supplied separately
    importCategories: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const parentCategoryId = req.body.parentCategoryId ||
                req.query.parentCategoryId ||
                null;
            const uploadedFile = req.file;
            if (!uploadedFile || !uploadedFile.buffer) {
                res.status(400).json({ message: "No file uploaded" });
                return;
            }
            let parentCategory = null;
            if (parentCategoryId) {
                parentCategory = yield parentCategoryRepository.findOne({
                    where: { id: parentCategoryId },
                });
                if (!parentCategory) {
                    res.status(400).json({ message: "Invalid parentCategoryId" });
                    return;
                }
            }
            const workbook = XLSX.read(uploadedFile.buffer, { type: "buffer" });
            const firstSheetName = workbook.SheetNames[0];
            const sheet = workbook.Sheets[firstSheetName];
            const rows = XLSX.utils.sheet_to_json(sheet, {
                defval: undefined,
                raw: false,
                blankrows: false,
            });
            if (!rows || rows.length === 0) {
                res.status(400).json({ message: "No data found in file" });
                return;
            }
            let created = 0;
            let updated = 0;
            const errors = [];
            const createdCategories = [];
            const updatedCategories = [];
            for (let i = 0; i < rows.length; i++) {
                const row = rows[i];
                const name = toMaybeString(row.name);
                if (!name) {
                    errors.push({ row: i + 2, error: "Missing name" }); // +2 accounts for header row
                    continue;
                }
                const slug = toMaybeString(row.slug) ||
                    name
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, "-")
                        .replace(/(^-|-$)/g, "");
                const isActive = row.hasOwnProperty("isActive")
                    ? toBool(row.isActive)
                    : undefined;
                const displayOrder = row.hasOwnProperty("displayOrder")
                    ? toInt(row.displayOrder)
                    : undefined;
                const description = toMaybeString(row.description);
                const image = toMaybeString(row.image);
                const metaTitle = toMaybeString(row.metaTitle);
                const metaDescription = toMaybeString(row.metaDescription);
                const metaKeyword = toMaybeString(row.metaKeyword);
                const existing = yield categoryRepository.findOne({
                    where: [{ slug }, { name }],
                });
                if (existing) {
                    existing.name = name;
                    existing.slug = slug;
                    if (description !== undefined)
                        existing.description = description || null;
                    if (image !== undefined)
                        existing.image = image || null;
                    if (isActive !== undefined)
                        existing.isActive = isActive;
                    if (displayOrder !== undefined)
                        existing.displayOrder = displayOrder;
                    if (metaTitle !== undefined)
                        existing.metaTitle = metaTitle || null;
                    if (metaDescription !== undefined)
                        existing.metaDescription = metaDescription || null;
                    if (metaKeyword !== undefined) {
                        existing.metaKeywords = metaKeyword || null;
                    }
                    if (parentCategoryId !== null) {
                        existing.parentCategory = parentCategory;
                    }
                    yield categoryRepository.save(existing);
                    updated += 1;
                    updatedCategories.push({ name: existing.name, id: existing.id });
                }
                else {
                    const newCategory = categoryRepository.create({
                        name,
                        slug,
                        description: description || null,
                        image: image || null,
                        isActive: isActive !== undefined ? isActive : true,
                        displayOrder: displayOrder !== null && displayOrder !== void 0 ? displayOrder : 0,
                        metaTitle: metaTitle || null,
                        metaDescription: metaDescription || null,
                        metaKeywords: metaKeyword,
                        parentCategory,
                    });
                    yield categoryRepository.save(newCategory);
                    created += 1;
                    createdCategories.push({
                        name: newCategory.name,
                        id: newCategory.id,
                    });
                }
            }
            res.status(200).json({
                message: "Import completed",
                created,
                updated,
                errors,
                createdCategories,
                updatedCategories,
            });
        }
        catch (error) {
            console.error("Category import error:", error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
};
