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
exports.BrandController = void 0;
const data_source_1 = require("../data-source");
const brand_entity_1 = require("../entities/brand.entity");
const brand_dto_1 = require("../dto/brand.dto");
const class_validator_1 = require("class-validator");
const product_entity_1 = require("../entities/product.entity");
const product_service_1 = require("../services/product.service");
const typeorm_1 = require("typeorm");
const api_error_1 = require("../utils/api-error");
const brandRepository = data_source_1.AppDataSource.getRepository(brand_entity_1.Brand);
const DUPLICATE_NAME = "Brand name already exists";
// Spaces at the ends removed and runs of spaces squeezed into one.
const tidyName = (value) => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : value;
// Names are unique ignoring capitals: "Patanjali" = "patanjali".
const isNameTaken = (name, exceptId) => __awaiter(void 0, void 0, void 0, function* () {
    const query = brandRepository
        .createQueryBuilder("brand")
        .where("LOWER(brand.name) = LOWER(:name)", { name });
    if (exceptId)
        query.andWhere("brand.id != :exceptId", { exceptId });
    return (yield query.getCount()) > 0;
});
// A duplicate that slips past the checks (two saves at once) answers 409, not 500.
const isUniqueViolation = (error) => { var _a; return (error === null || error === void 0 ? void 0 : error.code) === "23505" || ((_a = error === null || error === void 0 ? void 0 : error.driverError) === null || _a === void 0 ? void 0 : _a.code) === "23505"; };
// An empty SEO keyword is made from the brand name: "Eris & Co" -> "eris-co",
// then "eris-co-2" and so on when it is already used.
const generateKeyword = (name, brandId) => __awaiter(void 0, void 0, void 0, function* () {
    const base = (0, product_service_1.seoKeywordFromTitle)(name).slice(0, 240).replace(/-+$/, "");
    let keyword = base;
    for (let suffix = 2;; suffix++) {
        const taken = yield brandRepository.findOne({ where: { keyword } });
        if (!taken || taken.id === brandId)
            return keyword;
        keyword = `${base}-${suffix}`;
    }
});
// "" and spaces become null, so validation skips them.
const clearBlankKeyword = (data) => {
    if (typeof data.keyword === "string" && !data.keyword.trim())
        data.keyword = null;
};
exports.BrandController = {
    createBrand: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b;
        try {
            const brandData = new brand_dto_1.CreateBrandDto();
            Object.assign(brandData, req.body);
            brandData.name = tidyName(brandData.name);
            clearBlankKeyword(brandData);
            const errors = yield (0, class_validator_1.validate)(brandData);
            if (errors.length > 0) {
                res.status(400).json({ message: (0, api_error_1.validationMessage)(errors), errors });
                return;
            }
            if (yield isNameTaken(brandData.name)) {
                res.status(409).json({
                    message: DUPLICATE_NAME,
                });
                return;
            }
            (_a = brandData.keyword) !== null && _a !== void 0 ? _a : (brandData.keyword = yield generateKeyword(brandData.name));
            const existingKeyword = yield brandRepository.findOne({
                where: {
                    keyword: brandData.keyword,
                },
            });
            if (existingKeyword) {
                res.status(409).json({
                    message: "SEO keyword already exists",
                });
                return;
            }
            const brand = brandRepository.create({
                name: brandData.name.trim(),
                description: ((_b = brandData.description) === null || _b === void 0 ? void 0 : _b.trim()) || null,
                image: brandData.image || null,
                sortOrder: brandData.sortOrder,
                keyword: brandData.keyword,
            });
            yield brandRepository.save(brand);
            res.status(201).json(brand);
        }
        catch (error) {
            if (isUniqueViolation(error)) {
                res.status(409).json({ message: "Brand name or SEO keyword already exists" });
                return;
            }
            console.error(error);
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
    getBrands: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b;
        try {
            const q = typeof req.query.search === "string" ? req.query.search.trim() : "";
            const page = Math.max(parseInt(String((_a = req.query.page) !== null && _a !== void 0 ? _a : "1"), 10) || 1, 1);
            const limit = Math.max(parseInt(String((_b = req.query.limit) !== null && _b !== void 0 ? _b : "10"), 10) || 10, 1);
            const [brands, total] = yield brandRepository.findAndCount({
                where: q ? { name: (0, typeorm_1.ILike)(`%${q}%`) } : undefined,
                order: {
                    sortOrder: "ASC",
                    createdAt: "DESC",
                },
                skip: (page - 1) * limit,
                take: limit,
            });
            res.status(200).json({ data: brands, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
    getBrandById: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            // A malformed id is "not found", not a database error.
            if (!(0, class_validator_1.isUUID)(req.params.id)) {
                res.status(404).json({ message: "Brand not found" });
                return;
            }
            const brand = yield brandRepository.findOne({
                where: {
                    id: req.params.id,
                },
            });
            if (!brand) {
                res.status(404).json({
                    message: "Brand not found",
                });
                return;
            }
            res.status(200).json(brand);
        }
        catch (error) {
            console.error(error);
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
    updateBrand: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            if (!(0, class_validator_1.isUUID)(req.params.id)) {
                res.status(404).json({ message: "Brand not found" });
                return;
            }
            const brand = yield brandRepository.findOne({
                where: {
                    id: req.params.id,
                },
            });
            if (!brand) {
                res.status(404).json({
                    message: "Brand not found",
                });
                return;
            }
            const updateData = new brand_dto_1.UpdateBrandDto();
            Object.assign(updateData, req.body);
            if (updateData.name !== undefined)
                updateData.name = tidyName(updateData.name);
            clearBlankKeyword(updateData);
            const errors = yield (0, class_validator_1.validate)(updateData);
            if (errors.length > 0) {
                res.status(400).json({ message: (0, api_error_1.validationMessage)(errors), errors });
                return;
            }
            if (updateData.name !== undefined) {
                if (yield isNameTaken(updateData.name, brand.id)) {
                    res.status(409).json({
                        message: DUPLICATE_NAME,
                    });
                    return;
                }
                brand.name = updateData.name;
            }
            if (updateData.description !== undefined) {
                brand.description = updateData.description.trim() || null;
            }
            if (updateData.image !== undefined) {
                brand.image = updateData.image || null;
            }
            if (updateData.sortOrder !== undefined) {
                brand.sortOrder = updateData.sortOrder;
            }
            if (updateData.keyword === null)
                updateData.keyword =
                    brand.keyword || (yield generateKeyword(brand.name, brand.id));
            if (updateData.keyword !== undefined) {
                const existingKeyword = yield brandRepository.findOne({
                    where: {
                        keyword: updateData.keyword,
                    },
                });
                if (existingKeyword && existingKeyword.id !== brand.id) {
                    res.status(409).json({
                        message: "SEO keyword already exists",
                    });
                    return;
                }
                brand.keyword = updateData.keyword;
            }
            yield brandRepository.save(brand);
            res.status(200).json(brand);
        }
        catch (error) {
            if (isUniqueViolation(error)) {
                res.status(409).json({ message: "Brand name or SEO keyword already exists" });
                return;
            }
            console.error(error);
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
    deleteBrand: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            if (!(0, class_validator_1.isUUID)(req.params.id)) {
                res.status(404).json({ message: "Brand not found" });
                return;
            }
            const brand = yield brandRepository.findOne({
                where: {
                    id: req.params.id,
                },
            });
            if (!brand) {
                res.status(404).json({
                    message: "Brand not found",
                });
                return;
            }
            // Products would silently lose their brand, so a brand in use is kept.
            const productCount = yield data_source_1.AppDataSource.getRepository(product_entity_1.Product).count({
                where: { brand: { id: brand.id } },
            });
            if (productCount > 0) {
                res.status(409).json({
                    message: `Cannot delete this brand because ${productCount} ${productCount === 1 ? "product uses" : "products use"} it`,
                });
                return;
            }
            yield brandRepository.remove(brand);
            res.status(204).send();
        }
        catch (error) {
            console.error(error);
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
};
