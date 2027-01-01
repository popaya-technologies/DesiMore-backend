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
exports.shopperUploadLimiter = exports.passwordResetRequestLimiter = exports.loginLimiter = exports.readLoginIdentifier = void 0;
const express_rate_limit_1 = require("express-rate-limit");
const data_source_1 = require("../data-source");
const user_entity_1 = require("../entities/user.entity");
const rbac_middleware_1 = require("./rbac.middleware");
// Limits are per account, not per IP: the storefront and admin panel proxy API
// calls, so many people can share one address. Counts are kept in memory.
// Email or username from a login body, trimmed and lowercased.
const readLoginIdentifier = (body) => { var _a, _b; return String((_b = (_a = body === null || body === void 0 ? void 0 : body.email) !== null && _a !== void 0 ? _a : body === null || body === void 0 ? void 0 : body.username) !== null && _b !== void 0 ? _b : "").trim().toLowerCase(); };
exports.readLoginIdentifier = readLoginIdentifier;
const readEmail = (req) => { var _a, _b; return String((_b = (_a = req.body) === null || _a === void 0 ? void 0 : _a.email) !== null && _b !== void 0 ? _b : "").trim().toLowerCase(); };
// One instance for store and admin login, so failures add up across both.
exports.loginLimiter = (0, express_rate_limit_1.rateLimit)({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => !(0, exports.readLoginIdentifier)(req.body),
    // Email and username of the same account share one count.
    keyGenerator: (req) => __awaiter(void 0, void 0, void 0, function* () {
        const identifier = (0, exports.readLoginIdentifier)(req.body);
        const user = yield data_source_1.AppDataSource.getRepository(user_entity_1.User).findOne({
            where: identifier.includes("@")
                ? { email: identifier }
                : { username: identifier },
            select: ["id"],
        });
        return user ? `user:${user.id}` : `unknown:${identifier.slice(0, 255)}`;
    }),
    message: { message: "Too many login attempts. Please try again in 15 minutes." },
});
exports.passwordResetRequestLimiter = (0, express_rate_limit_1.rateLimit)({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => !readEmail(req),
    keyGenerator: (req) => readEmail(req).slice(0, 255),
    message: { message: "Too many reset requests. Please try again in an hour." },
});
// Use after authenticate. Staff are not limited, and rejected files do not count.
exports.shopperUploadLimiter = (0, express_rate_limit_1.rateLimit)({
    windowMs: 60 * 60 * 1000,
    limit: 20,
    skipFailedRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => !(0, rbac_middleware_1.isShopper)(req.user),
    keyGenerator: (req) => req.user.id,
    message: { message: "Too many uploads. Please try again in an hour." },
});
