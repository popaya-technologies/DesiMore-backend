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
exports.ParentCategoryController = void 0;
const class_validator_1 = require("class-validator");
const data_source_1 = require("../data-source");
const parent_category_entity_1 = require("../entities/parent-category.entity");
const category_entity_1 = require("../entities/category.entity");
const parent_category_dto_1 = require("../dto/parent-category.dto");
const typeorm_1 = require("typeorm");
const api_error_1 = require("../utils/api-error");
const parentCategoryRepository = data_source_1.AppDataSource.getRepository(parent_category_entity_1.ParentCategory);
const categoryRepository = data_source_1.AppDataSource.getRepository(category_entity_1.Category);
// The only fields a request may set; anything else, such as an id, is ignored.
const readFields = (body) => {
    const fields = {};
    for (const key of ["name", "description", "image"])
        if ((body === null || body === void 0 ? void 0 : body[key]) !== undefined)
            fields[key] = body[key];
    return fields;
};
const NAME_TAKEN_MESSAGE = "A parent category with this name already exists";
// Ignores capitals and surrounding spaces. Pass excludeId to skip the category being edited.
const isNameTaken = (name, excludeId) => {
    const query = parentCategoryRepository
        .createQueryBuilder("parentCategory")
        .where("LOWER(TRIM(parentCategory.name)) = LOWER(TRIM(:name))", { name });
    if (excludeId)
        query.andWhere("parentCategory.id != :excludeId", { excludeId });
    return query.getExists();
};
exports.ParentCategoryController = {
    createParentCategory: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const dto = new parent_category_dto_1.CreateParentCategoryDto();
            Object.assign(dto, readFields(req.body));
            const errors = yield (0, class_validator_1.validate)(dto);
            if (errors.length > 0) {
                res.status(400).json({ message: (0, api_error_1.validationMessage)(errors), errors });
                return;
            }
            if (yield isNameTaken(dto.name)) {
                res.status(409).json({ message: NAME_TAKEN_MESSAGE });
                return;
            }
            const parentCategory = parentCategoryRepository.create(dto);
            yield parentCategoryRepository.save(parentCategory);
            res.status(201).json(parentCategory);
        }
        catch (error) {
            if ((error === null || error === void 0 ? void 0 : error.code) === "23505") {
                res.status(409).json({ message: NAME_TAKEN_MESSAGE });
                return;
            }
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    getParentCategories: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { search: q, page = "1", limit = "10" } = req.query;
            const take = Math.max(parseInt(limit, 10) || 10, 1);
            const currentPage = Math.max(parseInt(page, 10) || 1, 1);
            const skip = (currentPage - 1) * take;
            const [parentCategories, total] = yield parentCategoryRepository.findAndCount({
                order: { name: "ASC" },
                where: q && typeof q === "string" && q.trim()
                    ? { name: (0, typeorm_1.ILike)(`%${q.trim()}%`) }
                    : {},
                skip,
                take,
            });
            res.status(200).json({ data: parentCategories, meta: { total, page: currentPage, limit: take, totalPages: Math.ceil(total / take) } });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    getParentCategoryById: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            // A malformed id is "not found", not a database error.
            if (!(0, class_validator_1.isUUID)(req.params.id)) {
                res.status(404).json({ message: "Parent category not found" });
                return;
            }
            const parentCategory = yield parentCategoryRepository.findOne({
                where: { id: req.params.id },
                relations: ["categories"],
            });
            if (!parentCategory) {
                res.status(404).json({ message: "Parent category not found" });
                return;
            }
            if (!req.adminView)
                parentCategory.categories = parentCategory.categories.filter((category) => category.isActive);
            res.status(200).json(parentCategory);
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    getCategoriesByParent: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const parentCategory = yield parentCategoryRepository.findOne({
                where: { id: req.params.id },
            });
            if (!parentCategory) {
                res.status(404).json({ message: "Parent category not found" });
                return;
            }
            const query = categoryRepository
                .createQueryBuilder("category")
                .innerJoin("category.products", "product")
                .leftJoinAndSelect("category.parentCategory", "parentCategory")
                .where("category.parentCategoryId = :parentId", {
                parentId: parentCategory.id,
            })
                .distinct(true)
                .orderBy("category.displayOrder", "ASC")
                .addOrderBy("category.name", "ASC");
            if (!req.adminView)
                query.andWhere("category.isActive = true");
            const categories = yield query.getMany();
            res.status(200).json({
                parentCategory,
                categories,
            });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    // Includes categories even if they have no products (admin)
    getCategoriesByParentAll: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const parentCategory = yield parentCategoryRepository.findOne({
                where: { id: req.params.id },
            });
            if (!parentCategory) {
                res.status(404).json({ message: "Parent category not found" });
                return;
            }
            const { search: q, page = "1", limit = "10" } = req.query;
            const take = Math.max(parseInt(limit, 10) || 10, 1);
            const currentPage = Math.max(parseInt(page, 10) || 1, 1);
            const qb = categoryRepository.createQueryBuilder("category")
                .leftJoinAndSelect("category.parentCategory", "parentCategory")
                .where("category.parentCategoryId = :parentCategoryId", { parentCategoryId: parentCategory.id });
            if (typeof q === "string" && q.trim()) {
                qb.andWhere("category.name ILIKE :q", { q: `%${q.trim()}%` });
            }
            const [categories, total] = yield qb
                .orderBy("category.displayOrder", "ASC")
                .addOrderBy("category.name", "ASC")
                .skip((currentPage - 1) * take)
                .take(take)
                .getManyAndCount();
            res.status(200).json({
                parentCategory,
                categories,
                data: categories,
                meta: { total, page: currentPage, limit: take, totalPages: Math.ceil(total / take) },
            });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    updateParentCategory: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const parentCategory = yield parentCategoryRepository.findOne({
                where: { id: req.params.id },
            });
            if (!parentCategory) {
                res.status(404).json({ message: "Parent category not found" });
                return;
            }
            const dto = new parent_category_dto_1.UpdateParentCategoryDto();
            Object.assign(dto, readFields(req.body));
            const errors = yield (0, class_validator_1.validate)(dto);
            if (errors.length > 0) {
                res.status(400).json({ message: (0, api_error_1.validationMessage)(errors), errors });
                return;
            }
            // An unchanged name is always allowed, even if an older category has a similar one.
            if (dto.name &&
                dto.name !== parentCategory.name &&
                (yield isNameTaken(dto.name, parentCategory.id))) {
                res.status(409).json({ message: NAME_TAKEN_MESSAGE });
                return;
            }
            Object.assign(parentCategory, dto);
            yield parentCategoryRepository.save(parentCategory);
            res.status(200).json(parentCategory);
        }
        catch (error) {
            if ((error === null || error === void 0 ? void 0 : error.code) === "23505") {
                res.status(409).json({ message: NAME_TAKEN_MESSAGE });
                return;
            }
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    deleteParentCategory: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a;
        try {
            const parentCategory = yield parentCategoryRepository.findOne({
                where: { id: req.params.id },
                relations: ["categories"],
            });
            if (!parentCategory) {
                res.status(404).json({ message: "Parent category not found" });
                return;
            }
            if ((_a = parentCategory.categories) === null || _a === void 0 ? void 0 : _a.length) {
                res.status(400).json({
                    message: "Cannot delete parent category with associated categories",
                });
                return;
            }
            yield parentCategoryRepository.remove(parentCategory);
            res.status(204).send();
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
};
