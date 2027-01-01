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
exports.ProductReturnController = void 0;
const data_source_1 = require("../data-source");
const product_return_entity_1 = require("../entities/product-return.entity");
const product_return_service_1 = require("../services/product-return.service");
const api_error_1 = require("../utils/api-error");
const productReturnRepository = data_source_1.AppDataSource.getRepository(product_return_entity_1.ProductReturn);
const handle = (run, status = 200) => (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        res.status(status).json(yield run(req));
    }
    catch (error) {
        (0, api_error_1.respondError)(res, error);
    }
});
exports.ProductReturnController = {
    createProductReturn: handle((req) => (0, product_return_service_1.createProductReturn)(req.body), 201),
    getProductReturns: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { search, returnId, orderId, customer, product, date, startDate, endDate, returnStatus, page = "1", limit = "10", } = req.query;
            const currentPage = Math.max(parseInt(page, 10) || 1, 1);
            const take = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 100);
            const skip = (currentPage - 1) * take;
            const query = productReturnRepository.createQueryBuilder("productReturn");
            if (search && String(search).trim()) {
                const searchValue = `%${String(search).trim()}%`;
                query.andWhere(`(
            productReturn.orderId ILIKE :search
            OR "productReturn"."id"::text ILIKE :search
            OR productReturn.customer ILIKE :search
            OR productReturn.product ILIKE :search
            OR productReturn.model ILIKE :search
            OR productReturn.firstName ILIKE :search
            OR productReturn.lastName ILIKE :search
            OR productReturn.email ILIKE :search
          )`, { search: searchValue });
            }
            const datePattern = /^\d{4}-\d{2}-\d{2}$/;
            for (const [name, value] of [["date", date], ["startDate", startDate], ["endDate", endDate]]) {
                if (value && !datePattern.test(String(value))) {
                    res.status(400).json({ message: `${name} must use YYYY-MM-DD format` });
                    return;
                }
            }
            if (date && (startDate || endDate)) {
                res.status(400).json({ message: "Use date or startDate/endDate" });
                return;
            }
            if (startDate && endDate && String(startDate) > String(endDate)) {
                res.status(400).json({ message: "endDate must not precede startDate" });
                return;
            }
            if (date) {
                query.andWhere("productReturn.createdAt >= CAST(:date AS date) AND productReturn.createdAt < CAST(:date AS date) + INTERVAL '1 day'", { date });
            }
            else {
                if (startDate)
                    query.andWhere("productReturn.createdAt >= CAST(:startDate AS date)", { startDate });
                if (endDate)
                    query.andWhere("productReturn.createdAt < CAST(:endDate AS date) + INTERVAL '1 day'", { endDate });
            }
            if (typeof returnStatus === "string" && returnStatus.trim())
                query.andWhere("productReturn.returnStatus = :returnStatus", {
                    returnStatus: returnStatus.trim(),
                });
            if (returnId && String(returnId).trim()) {
                query.andWhere("productReturn.id::text ILIKE :returnId", {
                    returnId: `%${String(returnId).trim()}%`,
                });
            }
            if (orderId && String(orderId).trim()) {
                query.andWhere("productReturn.orderId ILIKE :orderId", {
                    orderId: `%${String(orderId).trim()}%`,
                });
            }
            if (customer && String(customer).trim()) {
                query.andWhere("productReturn.customer ILIKE :customer", {
                    customer: `%${String(customer).trim()}%`,
                });
            }
            if (product && String(product).trim()) {
                query.andWhere("productReturn.product ILIKE :product", {
                    product: `%${String(product).trim()}%`,
                });
            }
            query.orderBy("productReturn.createdAt", "DESC");
            const [productReturns, total] = yield query
                .skip(skip)
                .take(take)
                .getManyAndCount();
            res.status(200).json({
                data: productReturns,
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
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
    getProductReturnById: handle((req) => (0, product_return_service_1.getProductReturn)(req.params.id)),
    getReturnableOrder: handle((req) => (0, product_return_service_1.getReturnableOrder)(req.params.orderId)),
    updateProductReturn: handle((req) => (0, product_return_service_1.updateProductReturn)(req.params.id, req.body)),
    deleteProductReturn: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            yield (0, product_return_service_1.deleteProductReturn)(req.params.id);
            res.status(204).send();
        }
        catch (error) {
            (0, api_error_1.respondError)(res, error);
        }
    }),
};
