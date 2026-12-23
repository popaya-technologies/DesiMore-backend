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
const jwt_1 = require("../utils/jwt");
const userRepository = data_source_1.AppDataSource.getRepository(user_entity_1.User);
const readAdminRefreshToken = (token) => {
    if (typeof token !== "string" || !token)
        return null;
    try {
        const payload = (0, jwt_1.verifyRefreshToken)(token);
        return (0, jwt_1.getTokenScope)(payload) === "admin" ? payload : null;
    }
    catch (_a) {
        return null;
    }
};
// Admin panel sessions: super admin ("su") accounts only.
exports.AdminAuthController = {
    login: (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
        var _a, _b, _c, _d, _e, _f;
        try {
            const identifier = String((_d = (_b = (_a = req.body) === null || _a === void 0 ? void 0 : _a.email) !== null && _b !== void 0 ? _b : (_c = req.body) === null || _c === void 0 ? void 0 : _c.username) !== null && _d !== void 0 ? _d : "")
                .trim()
                .toLowerCase();
            const password = String((_f = (_e = req.body) === null || _e === void 0 ? void 0 : _e.password) !== null && _f !== void 0 ? _f : "");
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
            const { refreshToken } = (0, helper_1.setTokens)(res, user.id, user.email, "user", "admin");
            yield userRepository.update(user.id, { refreshToken });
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
            const payload = readAdminRefreshToken(token);
            const user = payload
                ? yield userRepository.findOne({
                    where: { id: payload.userId },
                    select: ["id", "email", "userRole", "refreshToken"],
                })
                : null;
            if (!user || user.refreshToken !== token || !user.isSuperAdmin()) {
                res.status(401).json({ message: "Invalid refresh token" });
                return;
            }
            const { refreshToken } = (0, helper_1.setTokens)(res, user.id, user.email, "user", "admin");
            yield userRepository.update(user.id, { refreshToken });
            res.status(200).json({ message: "Session refreshed" });
        }
        catch (error) {
            next(error);
        }
    }),
    logout: (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
        var _a;
        try {
            const token = (_a = req.cookies) === null || _a === void 0 ? void 0 : _a[helper_1.COOKIE_NAMES.admin.refresh];
            const payload = readAdminRefreshToken(token);
            (0, helper_1.clearTokens)(res, "admin");
            if (payload) {
                // Matching on the token leaves a newer session of this account alone.
                yield userRepository.update({ id: payload.userId, refreshToken: token }, { refreshToken: null });
            }
            res.status(200).json({ message: "Logged out successfully" });
        }
        catch (error) {
            next(error);
        }
    }),
};
