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
Object.defineProperty(exports, "__esModule", { value: true });
exports.RecipeCategoryController = void 0;
const typeorm_1 = require("typeorm");
const data_source_1 = require("../data-source");
const recipe_category_entity_1 = require("../entities/recipe-category.entity");
const recipe_entity_1 = require("../entities/recipe.entity");
const recipe_category_service_1 = require("../services/recipe-category.service");
const api_error_1 = require("../utils/api-error");
const handle = (action) => (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        yield action(req, res);
    }
    catch (error) {
        (0, api_error_1.respondError)(res, error);
    }
});
exports.RecipeCategoryController = {
    publicList: handle((_req, res) => __awaiter(void 0, void 0, void 0, function* () {
        const categories = yield data_source_1.AppDataSource.getRepository(recipe_category_entity_1.RecipeCategory).find({
            where: { isActive: true },
            order: { sortOrder: "ASC", name: "ASC" },
        });
        res.json({ data: categories });
    })),
    searchCategories: handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
        const q = typeof req.query.search === "string" ? req.query.search.trim() : "";
        if (!q) {
            throw new api_error_1.ApiError(400, "Query parameter search is required");
        }
        const { page = "1", limit = "10" } = req.query;
        const currentPage = Math.max(parseInt(page, 10) || 1, 1);
        const take = Math.max(parseInt(limit, 10) || 10, 1);
        const [categories, total] = yield data_source_1.AppDataSource.getRepository(recipe_category_entity_1.RecipeCategory).findAndCount({
            where: { name: (0, typeorm_1.ILike)(`%${q}%`), isActive: true },
            order: { sortOrder: "ASC", name: "ASC", id: "ASC" },
            skip: (currentPage - 1) * take,
            take,
        });
        res.json({
            data: categories,
            meta: {
                total,
                page: currentPage,
                limit: take,
                totalPages: Math.ceil(total / take),
            },
        });
    })),
    create: handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
        const category = yield new recipe_category_service_1.RecipeCategoryService().save(req.body);
        res.status(201).json(category);
    })),
    update: handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
        const category = yield new recipe_category_service_1.RecipeCategoryService().save(req.body, String(req.params.id));
        res.json(category);
    })),
    get: handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
        const category = yield data_source_1.AppDataSource.getRepository(recipe_category_entity_1.RecipeCategory).findOneBy({
            id: String(req.params.id),
        });
        if (!category) {
            throw new api_error_1.ApiError(404, "Recipe category not found");
        }
        res.json(category);
    })),
    list: handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b;
        const repository = data_source_1.AppDataSource.getRepository(recipe_category_entity_1.RecipeCategory);
        const q = typeof req.query.search === "string" ? req.query.search.trim() : "";
        const page = Math.max(parseInt(String((_a = req.query.page) !== null && _a !== void 0 ? _a : "1"), 10) || 1, 1);
        const limit = Math.max(parseInt(String((_b = req.query.limit) !== null && _b !== void 0 ? _b : "10"), 10) || 10, 1);
        const [categories, total] = yield repository.findAndCount({
            where: q ? { name: (0, typeorm_1.ILike)(`%${q}%`) } : undefined,
            order: {
                sortOrder: "ASC",
                name: "ASC",
            },
            skip: (page - 1) * limit,
            take: limit,
        });
        res.json({
            data: categories,
            meta: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit),
            },
        });
    })),
    remove: handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
        const repository = data_source_1.AppDataSource.getRepository(recipe_category_entity_1.RecipeCategory);
        const categoryId = String(req.params.id);
        const childCount = yield repository.count({ where: { parent: categoryId } });
        if (childCount > 0) {
            throw new api_error_1.ApiError(409, `This category has ${childCount} child category/categories and cannot be deleted`);
        }
        const assignedRecipes = yield data_source_1.AppDataSource.getRepository(recipe_entity_1.Recipe)
            .createQueryBuilder("recipe")
            .innerJoin("recipe.categories", "category", "category.id = :categoryId", { categoryId })
            .getCount();
        if (assignedRecipes > 0) {
            throw new api_error_1.ApiError(409, `This category is assigned to ${assignedRecipes} recipe(s) and cannot be deleted`);
        }
        const result = yield repository.delete(categoryId);
        if (!result.affected) {
            throw new api_error_1.ApiError(404, "Recipe category not found");
        }
        res.json({
            message: "Recipe category deleted successfully",
        });
    })),
};
