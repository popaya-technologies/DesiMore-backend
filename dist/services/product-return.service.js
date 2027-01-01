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
exports.deleteProductReturn = exports.updateProductReturn = exports.createProductReturn = exports.getProductReturn = exports.getReturnableOrder = void 0;
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const typeorm_1 = require("typeorm");
const data_source_1 = require("../data-source");
const product_return_dto_1 = require("../dto/product-return.dto");
const order_entity_1 = require("../entities/order.entity");
const product_return_item_entity_1 = require("../entities/product-return-item.entity");
const product_return_entity_1 = require("../entities/product-return.entity");
const product_entity_1 = require("../entities/product.entity");
const api_error_1 = require("../utils/api-error");
const firstMessage = ([error]) => {
    var _a;
    return error.constraints
        ? Object.values(error.constraints)[0]
        : firstMessage((_a = error.children) !== null && _a !== void 0 ? _a : []);
};
const validated = (type, input) => __awaiter(void 0, void 0, void 0, function* () {
    if (!input || typeof input !== "object" || Array.isArray(input))
        throw new api_error_1.ApiError(400, "Invalid return data");
    const dto = (0, class_transformer_1.plainToInstance)(type, input);
    const errors = yield (0, class_validator_1.validate)(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
        validationError: { target: false, value: false },
    });
    if (errors.length)
        throw new api_error_1.ApiError(400, firstMessage(errors), errors);
    return dto;
});
const validateId = (id) => {
    if (!(0, class_validator_1.isUUID)(id))
        throw new api_error_1.ApiError(400, "Invalid identifier");
};
const optionsLabel = (item) => {
    var _a;
    return ((_a = item.selectedOptions) !== null && _a !== void 0 ? _a : [])
        .map(({ name, values, text }) => {
        const value = (values === null || values === void 0 ? void 0 : values.length)
            ? values.join(", ")
            : (text === null || text === void 0 ? void 0 : text.startsWith("/uploads/"))
                ? "Uploaded file"
                : text;
        return value ? (name || "Option") + ": " + value : "";
    })
        .filter(Boolean)
        .join(", ") || null;
};
const getReturnableOrder = (id) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c;
    validateId(id);
    const order = yield data_source_1.AppDataSource.getRepository(order_entity_1.Order).findOne({
        where: { id },
        relations: ["items"],
    });
    if (!order)
        throw new api_error_1.ApiError(404, "Order not found");
    const contact = (_a = order.billingAddress) !== null && _a !== void 0 ? _a : order.shippingAddress;
    return {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        createdAt: order.createdAt,
        customer: {
            name: [contact === null || contact === void 0 ? void 0 : contact.firstName, contact === null || contact === void 0 ? void 0 : contact.lastName].filter(Boolean).join(" "),
            email: (_b = contact === null || contact === void 0 ? void 0 : contact.email) !== null && _b !== void 0 ? _b : "",
            phone: (_c = contact === null || contact === void 0 ? void 0 : contact.phone) !== null && _c !== void 0 ? _c : "",
        },
        items: order.items.map((item) => ({
            id: item.id,
            productName: item.productName,
            options: optionsLabel(item),
            quantity: item.quantity,
        })),
    };
});
exports.getReturnableOrder = getReturnableOrder;
const getProductReturn = (id) => __awaiter(void 0, void 0, void 0, function* () {
    validateId(id);
    const productReturn = yield data_source_1.AppDataSource.getRepository(product_return_entity_1.ProductReturn).findOne({
        where: { id },
        relations: ["items"],
    });
    if (!productReturn)
        throw new api_error_1.ApiError(404, "Product return not found");
    return productReturn;
});
exports.getProductReturn = getProductReturn;
const createProductReturn = (input) => __awaiter(void 0, void 0, void 0, function* () {
    const dto = yield validated(product_return_dto_1.CreateProductReturnDto, input);
    return data_source_1.AppDataSource.transaction((manager) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k;
        const order = yield manager.getRepository(order_entity_1.Order).findOne({
            where: { id: dto.orderId },
            relations: ["items"],
        });
        if (!order)
            throw new api_error_1.ApiError(404, "Order not found");
        if (order.status !== order_entity_1.OrderStatus.DELIVERED)
            throw new api_error_1.ApiError(400, "Only a delivered order can be returned");
        const products = yield manager.getRepository(product_entity_1.Product).find({
            where: { id: (0, typeorm_1.In)(order.items.map(({ productId }) => productId)) },
            select: ["id", "model"],
            withDeleted: true,
        });
        const items = dto.items.map((row) => {
            var _a, _b, _c, _d;
            const item = order.items.find(({ id }) => id === row.orderItemId);
            if (!item)
                throw new api_error_1.ApiError(400, "An item is not part of this order");
            if (row.quantity > item.quantity)
                throw new api_error_1.ApiError(400, "Return quantity exceeds the purchased quantity");
            return manager.getRepository(product_return_item_entity_1.ProductReturnItem).create({
                orderItemId: item.id,
                productName: item.productName,
                model: (_b = (_a = products.find(({ id }) => id === item.productId)) === null || _a === void 0 ? void 0 : _a.model) !== null && _b !== void 0 ? _b : null,
                options: optionsLabel(item),
                quantity: row.quantity,
                returnReason: ((_c = row.returnReason) === null || _c === void 0 ? void 0 : _c.trim()) || null,
                opened: (_d = row.opened) !== null && _d !== void 0 ? _d : false,
            });
        });
        const contact = (_a = order.billingAddress) !== null && _a !== void 0 ? _a : order.shippingAddress;
        const [first] = items;
        const repository = manager.getRepository(product_return_entity_1.ProductReturn);
        return repository.save(repository.create({
            linkedOrderId: order.id,
            orderId: order.orderNumber,
            orderDate: order.createdAt,
            firstName: (_c = (_b = contact === null || contact === void 0 ? void 0 : contact.firstName) === null || _b === void 0 ? void 0 : _b.slice(0, 255)) !== null && _c !== void 0 ? _c : "",
            lastName: (_e = (_d = contact === null || contact === void 0 ? void 0 : contact.lastName) === null || _d === void 0 ? void 0 : _d.slice(0, 255)) !== null && _e !== void 0 ? _e : "",
            customer: [contact === null || contact === void 0 ? void 0 : contact.firstName, contact === null || contact === void 0 ? void 0 : contact.lastName].filter(Boolean).join(" ").slice(0, 255) || null,
            email: ((contact === null || contact === void 0 ? void 0 : contact.email) || ((_f = order.shippingAddress) === null || _f === void 0 ? void 0 : _f.email) || "").slice(0, 255),
            telephone: ((_g = contact === null || contact === void 0 ? void 0 : contact.phone) === null || _g === void 0 ? void 0 : _g.slice(0, 50)) || null,
            product: items.map(({ productName }) => productName).join(", ").slice(0, 500),
            model: (_j = (_h = first.model) === null || _h === void 0 ? void 0 : _h.slice(0, 255)) !== null && _j !== void 0 ? _j : "",
            quantity: items.reduce((total, item) => total + item.quantity, 0),
            returnReason: first.returnReason,
            opened: items.some((item) => item.opened),
            comment: ((_k = dto.comment) === null || _k === void 0 ? void 0 : _k.trim()) || null,
            returnStatus: dto.returnStatus.trim(),
            items,
        }));
    }));
});
exports.createProductReturn = createProductReturn;
const updateProductReturn = (id, input) => __awaiter(void 0, void 0, void 0, function* () {
    validateId(id);
    const dto = yield validated(product_return_dto_1.UpdateProductReturnDto, input);
    const result = yield data_source_1.AppDataSource.getRepository(product_return_entity_1.ProductReturn).update(id, {
        returnStatus: dto.returnStatus.trim(),
    });
    if (!result.affected)
        throw new api_error_1.ApiError(404, "Product return not found");
    return (0, exports.getProductReturn)(id);
});
exports.updateProductReturn = updateProductReturn;
const deleteProductReturn = (id) => __awaiter(void 0, void 0, void 0, function* () {
    validateId(id);
    const result = yield data_source_1.AppDataSource.getRepository(product_return_entity_1.ProductReturn).delete(id);
    if (!result.affected)
        throw new api_error_1.ApiError(404, "Product return not found");
});
exports.deleteProductReturn = deleteProductReturn;
