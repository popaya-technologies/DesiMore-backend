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
exports.GiftVoucherController = void 0;
const data_source_1 = require("../data-source");
const gift_voucher_entity_1 = require("../entities/gift_voucher.entity");
const gift_voucher_dto_1 = require("../dto/gift_voucher.dto");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const api_error_1 = require("../utils/api-error");
const cart_entity_1 = require("../entities/cart.entity");
const cart_service_1 = require("../services/cart.service");
const coupon_service_1 = require("../services/coupon.service");
const gift_voucher_service_1 = require("../services/gift-voucher.service");
const giftVoucherRepository = data_source_1.AppDataSource.getRepository(gift_voucher_entity_1.GiftVoucher);
// Codes are matched ignoring case at checkout, so they must be unique the same way.
const isCodeTaken = (code, excludeId) => __awaiter(void 0, void 0, void 0, function* () {
    const query = giftVoucherRepository
        .createQueryBuilder("row")
        .where("LOWER(TRIM(row.code)) = LOWER(TRIM(:code))", { code });
    if (excludeId)
        query.andWhere("row.id != :excludeId", { excludeId });
    return query.getExists();
});
const CODE_TAKEN_MESSAGE = "A gift voucher with this code already exists";
exports.GiftVoucherController = {
    applyGiftVoucher: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const dto = (0, class_transformer_1.plainToInstance)(gift_voucher_dto_1.ApplyGiftVoucherDto, req.body);
            const errors = yield (0, class_validator_1.validate)(dto, {
                whitelist: true,
                forbidNonWhitelisted: true,
                validationError: { target: false, value: false },
            });
            if (errors.length)
                throw new api_error_1.ApiError(400, "Invalid gift voucher data", errors);
            const result = yield data_source_1.AppDataSource.transaction((manager) => __awaiter(void 0, void 0, void 0, function* () {
                const cart = yield (0, cart_service_1.loadCart)(manager, req.user.id, dto.cartType === "buy-now" ? cart_entity_1.CartType.BUY_NOW : cart_entity_1.CartType.REGULAR, false);
                const coupon = dto.couponCode
                    ? yield (0, coupon_service_1.calculateCoupon)(manager, dto.couponCode, cart, req.user.id)
                    : null;
                return (0, gift_voucher_service_1.calculateGiftVoucher)(manager, dto.code, cart, (coupon === null || coupon === void 0 ? void 0 : coupon.discount) || 0);
            }));
            res.json(Object.assign({ message: "Success: Your gift voucher has been applied!" }, result));
        }
        catch (error) {
            (0, api_error_1.respondError)(res, error);
        }
    }),
    // Create Gift Voucher
    createGiftVoucher: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b, _c, _d;
        try {
            const giftVoucherData = new gift_voucher_dto_1.CreateGiftVoucherDto();
            Object.assign(giftVoucherData, req.body);
            const errors = yield (0, class_validator_1.validate)(giftVoucherData);
            if (errors.length > 0) {
                res.status(400).json({ message: (0, api_error_1.validationMessage)(errors), errors });
                return;
            }
            if (yield isCodeTaken(giftVoucherData.code)) {
                res.status(409).json({ message: CODE_TAKEN_MESSAGE });
                return;
            }
            const giftVoucher = giftVoucherRepository.create({
                code: giftVoucherData.code.trim(),
                fromName: giftVoucherData.fromName.trim(),
                fromEmail: giftVoucherData.fromEmail.trim(),
                toName: giftVoucherData.toName.trim(),
                toEmail: giftVoucherData.toEmail.trim(),
                theme: ((_a = giftVoucherData.theme) === null || _a === void 0 ? void 0 : _a.trim()) || null,
                message: ((_b = giftVoucherData.message) === null || _b === void 0 ? void 0 : _b.trim()) || null,
                amount: (_c = giftVoucherData.amount) !== null && _c !== void 0 ? _c : 0,
                isActive: (_d = giftVoucherData.isActive) !== null && _d !== void 0 ? _d : true,
            });
            yield giftVoucherRepository.save(giftVoucher);
            res.status(201).json(giftVoucher);
        }
        catch (error) {
            console.error(error);
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
    // Get Gift Vouchers
    getGiftVouchers: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const { search, page = "1", limit = "10" } = req.query;
            const currentPage = Math.max(parseInt(page, 10) || 1, 1);
            const take = Math.max(parseInt(limit, 10) || 10, 1);
            const skip = (currentPage - 1) * take;
            const query = giftVoucherRepository.createQueryBuilder("giftVoucher");
            if (search && String(search).trim()) {
                const searchValue = `%${String(search).trim()}%`;
                query.andWhere(`(
            giftVoucher.code ILIKE :search
            OR giftVoucher.fromName ILIKE :search
            OR giftVoucher.toName ILIKE :search
            OR giftVoucher.fromEmail ILIKE :search
            OR giftVoucher.toEmail ILIKE :search
            OR giftVoucher.theme ILIKE :search
          )`, {
                    search: searchValue,
                });
            }
            query.orderBy("giftVoucher.createdAt", "DESC");
            const [giftVouchers, total] = yield query
                .skip(skip)
                .take(take)
                .getManyAndCount();
            res.status(200).json({
                data: giftVouchers,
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
    // Get Gift Voucher By ID
    getGiftVoucherById: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const giftVoucher = yield giftVoucherRepository.findOne({
                where: {
                    id: req.params.id,
                },
            });
            if (!giftVoucher) {
                res.status(404).json({
                    message: "Gift voucher not found",
                });
                return;
            }
            res.status(200).json(giftVoucher);
        }
        catch (error) {
            console.error(error);
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
    // Update Gift Voucher
    updateGiftVoucher: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const giftVoucher = yield giftVoucherRepository.findOne({
                where: {
                    id: req.params.id,
                },
            });
            if (!giftVoucher) {
                res.status(404).json({
                    message: "Gift voucher not found",
                });
                return;
            }
            const updateData = new gift_voucher_dto_1.UpdateGiftVoucherDto();
            Object.assign(updateData, req.body);
            const errors = yield (0, class_validator_1.validate)(updateData);
            if (errors.length > 0) {
                res.status(400).json({ message: (0, api_error_1.validationMessage)(errors), errors });
                return;
            }
            if (updateData.code !== undefined) {
                if (updateData.code.trim() !== giftVoucher.code &&
                    (yield isCodeTaken(updateData.code, giftVoucher.id))) {
                    res.status(409).json({ message: CODE_TAKEN_MESSAGE });
                    return;
                }
                giftVoucher.code = updateData.code.trim();
            }
            if (updateData.fromName !== undefined) {
                giftVoucher.fromName = updateData.fromName.trim();
            }
            if (updateData.fromEmail !== undefined) {
                giftVoucher.fromEmail = updateData.fromEmail.trim();
            }
            if (updateData.toName !== undefined) {
                giftVoucher.toName = updateData.toName.trim();
            }
            if (updateData.toEmail !== undefined) {
                giftVoucher.toEmail = updateData.toEmail.trim();
            }
            if (updateData.theme !== undefined) {
                giftVoucher.theme = updateData.theme.trim() || null;
            }
            if (updateData.message !== undefined) {
                giftVoucher.message = updateData.message.trim() || null;
            }
            if (updateData.amount !== undefined) {
                giftVoucher.amount = updateData.amount;
            }
            if (updateData.isActive !== undefined) {
                giftVoucher.isActive = updateData.isActive;
            }
            yield giftVoucherRepository.save(giftVoucher);
            res.status(200).json(giftVoucher);
        }
        catch (error) {
            console.error(error);
            res.status(500).json({
                message: "Internal server error",
            });
        }
    }),
    // Delete Gift Voucher
    deleteGiftVoucher: (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const giftVoucher = yield giftVoucherRepository.findOne({
                where: {
                    id: req.params.id,
                },
            });
            if (!giftVoucher) {
                res.status(404).json({
                    message: "Gift voucher not found",
                });
                return;
            }
            yield giftVoucherRepository.remove(giftVoucher);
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
