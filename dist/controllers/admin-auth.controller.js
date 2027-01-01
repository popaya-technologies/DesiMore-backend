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
exports.AdminAuthController = void 0;
const data_source_1 = require("../data-source");
const user_entity_1 = require("../entities/user.entity");
const helper_1 = require("../utils/helper");
const rate_limit_middleware_1 = require("../middlewares/rate-limit.middleware");
const session_service_1 = require("../services/session.service");
const userRepository = data_source_1.AppDataSource.getRepository(user_entity_1.User);
// Admin panel sessions: super admin ("su") accounts only.
exports.AdminAuthController = {
    login: (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b;
        try {
            const identifier = (0, rate_limit_middleware_1.readLoginIdentifier)(req.body);
            const password = String((_b = (_a = req.body) === null || _a === void 0 ? void 0 : _a.password) !== null && _b !== void 0 ? _b : "");
            const user = yield userRepository.findOne({
                where: identifier.includes("@")
                    ? { email: identifier }
                    : { username: identifier },
                select: [
                    "id",
                    "firstname",
                    "lastname",
                    "username",
                    "email",
                    "phone",
                    "password",
                    "avatar",
                    "userRole",
                ],
            });
            // Same reply for every failure, so it never reveals which accounts exist.
            if (!user ||
                !(yield user.comparePassword(password)) ||
                !user.isSuperAdmin()) {
                res.status(401).json({ message: "Invalid credentials" });
                return;
            }
            yield (0, session_service_1.startSession)(res, user, "admin");
            res.status(200).json({
                id: user.id,
                firstname: user.firstname,
                lastname: user.lastname,
                username: user.username,
                email: user.email,
                phone: user.phone,
                avatar: user.avatar,
                userRole: user.userRole,
                accountType: "user",
            });
        }
        catch (error) {
            next(error);
        }
    }),
    refreshToken: (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
        var _a;
        try {
            const token = (_a = req.cookies) === null || _a === void 0 ? void 0 : _a[helper_1.COOKIE_NAMES.admin.refresh];
            if (!(yield (0, session_service_1.renewSession)(res, token, "admin"))) {
                res.status(401).json({ message: "Invalid refresh token" });
                return;
            }
            res.status(200).json({ message: "Session refreshed" });
        }
        catch (error) {
            next(error);
        }
    }),
    logout: (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            (0, helper_1.clearTokens)(res, "admin");
            yield (0, session_service_1.endSession)(req.cookies, "admin");
            res.status(200).json({ message: "Logged out successfully" });
        }
        catch (error) {
            next(error);
        }
    }),
};
