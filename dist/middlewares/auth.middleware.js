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
exports.authenticate = void 0;
const jwt_1 = require("../utils/jwt");
const helper_1 = require("../utils/helper");
const data_source_1 = require("../data-source");
const user_entity_1 = require("../entities/user.entity");
const rbac_service_1 = require("../services/rbac.service");
const userRepository = data_source_1.AppDataSource.getRepository(user_entity_1.User);
// System users are not in use for now; uncomment to restore.
// const systemUserRepository = AppDataSource.getRepository(SystemUser);
// The admin panel sends "X-Client: admin". The header only selects which cookies
// are read; the token scope and the account role are still verified.
const getRequestScope = (req) => { var _a; return ((_a = req.get("x-client")) === null || _a === void 0 ? void 0 : _a.trim().toLowerCase()) === "admin" ? "admin" : "store"; };
const authenticate = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    try {
        const scope = getRequestScope(req);
        const accessToken = (_a = req === null || req === void 0 ? void 0 : req.cookies) === null || _a === void 0 ? void 0 : _a[helper_1.COOKIE_NAMES[scope].access];
        const refreshToken = (_b = req === null || req === void 0 ? void 0 : req.cookies) === null || _b === void 0 ? void 0 : _b[helper_1.COOKIE_NAMES[scope].refresh];
        let decoded;
        if (accessToken) {
            decoded = (0, jwt_1.verifyAccessToken)(accessToken);
        }
        else {
            if (!refreshToken) {
                res.status(401).json({ message: "Access token missing" });
                return;
            }
            const refreshPayload = (0, jwt_1.verifyRefreshToken)(refreshToken);
            if ((0, jwt_1.getTokenScope)(refreshPayload) !== scope) {
                res.status(401).json({ message: "Invalid refresh token" });
                return;
            }
            // System users are not in use for now; uncomment (and wrap the rest in else) to restore.
            // if (refreshPayload.accountType === "system-user") {
            //   const systemUser = await systemUserRepository.findOne({
            //     where: { id: refreshPayload.userId, isActive: true },
            //   });
            //
            //   if (!systemUser) {
            //     res.status(401).json({ message: "Invalid refresh token" });
            //     return;
            //   }
            //
            //   const tokens = setTokens(
            //     res,
            //     systemUser.id,
            //     systemUser.email,
            //     "system-user",
            //   );
            //   decoded = verifyAccessToken(tokens.accessToken);
            // }
            const user = yield userRepository.findOne({
                where: { id: refreshPayload.userId },
                select: ["id", "email", "userRole", "refreshToken"],
            });
            if (!user ||
                user.refreshToken !== refreshToken ||
                (scope === "admin" && user.userRole !== "su")) {
                res.status(401).json({ message: "Invalid refresh token" });
                return;
            }
            const tokens = (0, helper_1.setTokens)(res, user.id, user.email, "user", scope);
            yield userRepository.update(user.id, {
                refreshToken: tokens.refreshToken,
            });
            decoded = (0, jwt_1.verifyAccessToken)(tokens.accessToken);
        }
        if ((0, jwt_1.getTokenScope)(decoded) !== scope) {
            res.status(401).json({ message: "Invalid access token" });
            return;
        }
        // System users are not in use for now; uncomment to restore.
        // if (decoded.accountType === "system-user") {
        //   const systemUser = await systemUserRepository.findOne({
        //     where: { id: decoded.userId, isActive: true },
        //     relations: { userGroup: true },
        //   });
        //
        //   if (!systemUser) {
        //     res.status(401).json({ message: "System user not found or disabled" });
        //     return;
        //   }
        //
        //   const accessPermissions = systemUser.userGroup?.accessPermissions ?? [];
        //   const modifyPermissions = systemUser.userGroup?.modifyPermissions ?? [];
        //
        //   req.user = {
        //     ...systemUser,
        //     accountType: "system-user",
        //     userRole: "system-user",
        //     accessPermissions,
        //     modifyPermissions,
        //     permissions: [
        //       ...accessPermissions.map((resource) => ({ resource, action: "read" })),
        //       ...modifyPermissions.flatMap((resource) =>
        //         ["create", "update", "delete"].map((action) => ({ resource, action })),
        //       ),
        //     ],
        //   };
        //
        //   next();
        //   return;
        // }
        const user = yield userRepository.findOne({
            where: { id: decoded.userId },
            select: [
                "id",
                "firstname",
                "lastname",
                "username",
                "email",
                "phone",
                "avatar",
                "userRole",
                "customerGroupId",
            ],
        });
        if (!user) {
            res.status(401).json({ message: "User not found" });
            return;
        }
        // The account may have lost super admin since the token was issued.
        if (scope === "admin" && user.userRole !== "su") {
            res.status(401).json({ message: "Unauthorized" });
            return;
        }
        // Get user roles and permissions
        const userRoles = yield rbac_service_1.RBACService.getUserRoles(user.id);
        const permissions = yield rbac_service_1.RBACService.getUserPermissions(user.id);
        // Use type assertion to add roles and permissions
        req.user = Object.assign(Object.assign({}, user), { accountType: "user", roles: userRoles.map((ur) => ur.role), permissions: permissions });
        next();
    }
    catch (error) {
        console.error(error);
        res.status(401).json({ message: "Invalid access token" });
        return;
    }
});
exports.authenticate = authenticate;
