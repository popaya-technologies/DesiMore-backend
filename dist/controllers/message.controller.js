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
exports.MessageController = void 0;
const typeorm_1 = require("typeorm");
const data_source_1 = require("../data-source");
const message_entity_1 = require("../entities/message.entity");
const product_entity_1 = require("../entities/product.entity");
const message_dto_1 = require("../dto/message.dto");
const product_controller_1 = require("./product.controller");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const api_error_1 = require("../utils/api-error");
const messageRepository = data_source_1.AppDataSource.getRepository(message_entity_1.Message);
const productRepository = data_source_1.AppDataSource.getRepository(product_entity_1.Product);
const VALIDATION_OPTIONS = {
    whitelist: true,
    forbidUnknownValues: true,
    validationError: { target: false },
};
// Resolves products for a set of ids and reports any id that does not exist,
// so a bad payload comes back as a 400 instead of a raw FK violation.
const resolveProducts = (productIds) => __awaiter(void 0, void 0, void 0, function* () {
    const unique = Array.from(new Set(productIds));
    if (unique.length === 0) {
        return { products: [], missing: [] };
    }
    const products = yield productRepository.find({
        where: { id: (0, typeorm_1.In)(unique) },
    });
    const found = new Set(products.map((p) => p.id));
    const missing = unique.filter((id) => !found.has(id));
    return { products, missing };
});
const KEY_TAKEN = "Key already exists. Use a different key.";
exports.MessageController = {
    upsertMessage: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a;
        try {
            const dto = (0, class_transformer_1.plainToInstance)(message_dto_1.UpsertMessageDto, req.body);
            const errors = yield (0, class_validator_1.validate)(dto, VALIDATION_OPTIONS);
            if (errors.length > 0) {
                res.status(400).json({ message: (0, api_error_1.validationMessage)(errors), errors });
                return;
            }
            const existing = yield messageRepository.findOne({
                where: { key: dto.key },
            });
            // Adding (POST) must not overwrite a message that already has this key;
            // PUT keeps the replace-if-it-exists behaviour.
            if (existing && req.method === "POST") {
                res.status(409).json({ message: KEY_TAKEN });
                return;
            }
            if (existing) {
                existing.message = dto.message;
                yield messageRepository.save(existing);
                res.status(200).json(existing);
                return;
            }
            const created = messageRepository.create({
                key: dto.key,
                message: dto.message,
            });
            yield messageRepository.save(created);
            res.status(201).json(created);
        }
        catch (error) {
            // Two saves of the same new key at once: the second answers 409, not 500.
            if ((error === null || error === void 0 ? void 0 : error.code) === "23505" || ((_a = error === null || error === void 0 ? void 0 : error.driverError) === null || _a === void 0 ? void 0 : _a.code) === "23505") {
                res.status(409).json({ message: KEY_TAKEN });
                return;
            }
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    updateMessage: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a;
        try {
            const { key } = req.params;
            const dto = (0, class_transformer_1.plainToInstance)(message_dto_1.UpsertMessageDto, {
                key,
                message: (_a = req.body) === null || _a === void 0 ? void 0 : _a.message,
            });
            const errors = yield (0, class_validator_1.validate)(dto, VALIDATION_OPTIONS);
            if (errors.length > 0) {
                res.status(400).json({ message: (0, api_error_1.validationMessage)(errors), errors });
                return;
            }
            const result = yield messageRepository
                .createQueryBuilder()
                .update()
                .set({ message: dto.message })
                .where({ key })
                .returning("*")
                .execute();
            if (!result.affected) {
                res.status(404).json({ message: "Message not found" });
                return;
            }
            res.status(200).json(result.raw[0]);
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    deleteMessage: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { key } = req.params;
            const result = yield messageRepository.delete({ key });
            if (!result.affected) {
                res.status(404).json({ message: "Message not found" });
                return;
            }
            res.status(204).send();
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    getMessageByKey: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { key } = req.params;
            const existing = yield messageRepository.findOne({
                where: { key },
            });
            if (!existing) {
                res.status(404).json({ message: "Message not found" });
                return;
            }
            res.status(200).json(existing);
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    // Get all messages (public)
    getAllMessages: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b;
        try {
            const q = typeof req.query.search === "string" ? req.query.search.trim() : "";
            const page = Math.max(parseInt(String((_a = req.query.page) !== null && _a !== void 0 ? _a : "1"), 10) || 1, 1);
            const limit = Math.max(parseInt(String((_b = req.query.limit) !== null && _b !== void 0 ? _b : "10"), 10) || 10, 1);
            const [messages, total] = yield messageRepository.findAndCount({
                where: q ? [{ key: (0, typeorm_1.ILike)(`%${q}%`) }, { message: (0, typeorm_1.ILike)(`%${q}%`) }] : undefined,
                order: { createdAt: "DESC" },
                skip: (page - 1) * limit,
                take: limit,
            });
            res.status(200).json({ data: messages, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    // Products linked to a ticker/tipper message key (public)
    getMessageProducts: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { key } = req.params;
            const { limit = "10", page = "1" } = req.query;
            const take = Math.max(parseInt(limit, 10) || 10, 1);
            const currentPage = Math.max(parseInt(page, 10) || 1, 1);
            const skip = (currentPage - 1) * take;
            const message = yield messageRepository.findOne({ where: { key } });
            if (!message) {
                res.status(404).json({ message: "Message not found" });
                return;
            }
            const [products, total] = yield productRepository.findAndCount({
                where: Object.assign({ messages: { id: message.id }, isActive: true }, (0, product_controller_1.wholesaleViewWhere)(req)),
                relations: ["categories", "brand", "stockStatus", "discounts"],
                take,
                skip,
                order: { createdAt: "DESC" },
            });
            res.status(200).json({
                data: yield (0, product_controller_1.presentProducts)(req, products),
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
    // Attach products to a message key without dropping the existing ones
    addProductsToMessage: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { key } = req.params;
            const dto = (0, class_transformer_1.plainToInstance)(message_dto_1.LinkProductsDto, req.body);
            const errors = yield (0, class_validator_1.validate)(dto, VALIDATION_OPTIONS);
            if (errors.length > 0) {
                res.status(400).json({ message: (0, api_error_1.validationMessage)(errors), errors });
                return;
            }
            const message = yield messageRepository.findOne({
                where: { key },
                relations: ["products"],
            });
            if (!message) {
                res.status(404).json({ message: "Message not found" });
                return;
            }
            const { products, missing } = yield resolveProducts(dto.productIds);
            if (missing.length > 0) {
                res.status(400).json({
                    message: "Some products were not found",
                    productIds: missing,
                });
                return;
            }
            const existingIds = new Set((message.products || []).map((p) => p.id));
            const additions = products.filter((p) => !existingIds.has(p.id));
            if (additions.length > 0) {
                message.products = [...(message.products || []), ...additions];
                yield messageRepository.save(message);
            }
            res.status(200).json({
                key: message.key,
                added: additions.map((p) => p.id),
                productIds: (message.products || []).map((p) => p.id),
            });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    // Replace the full product set for a message key
    setMessageProducts: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { key } = req.params;
            const dto = (0, class_transformer_1.plainToInstance)(message_dto_1.SetProductsDto, req.body);
            const errors = yield (0, class_validator_1.validate)(dto, VALIDATION_OPTIONS);
            if (errors.length > 0) {
                res.status(400).json({ message: (0, api_error_1.validationMessage)(errors), errors });
                return;
            }
            const message = yield messageRepository.findOne({
                where: { key },
                relations: ["products"],
            });
            if (!message) {
                res.status(404).json({ message: "Message not found" });
                return;
            }
            const { products, missing } = yield resolveProducts(dto.productIds);
            if (missing.length > 0) {
                res.status(400).json({
                    message: "Some products were not found",
                    productIds: missing,
                });
                return;
            }
            message.products = products;
            yield messageRepository.save(message);
            res.status(200).json({
                key: message.key,
                productIds: products.map((p) => p.id),
            });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
    // Detach a single product from a message key
    removeProductFromMessage: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { key, productId } = req.params;
            const message = yield messageRepository.findOne({
                where: { key },
                relations: ["products"],
            });
            if (!message) {
                res.status(404).json({ message: "Message not found" });
                return;
            }
            const linked = message.products || [];
            if (!linked.some((p) => p.id === productId)) {
                res
                    .status(404)
                    .json({ message: "Product is not linked to this message" });
                return;
            }
            message.products = linked.filter((p) => p.id !== productId);
            yield messageRepository.save(message);
            res.status(200).json({
                key: message.key,
                productIds: message.products.map((p) => p.id),
            });
        }
        catch (error) {
            console.error(error);
            res.status(500).json({ message: "Internal server error" });
        }
    }),
};
