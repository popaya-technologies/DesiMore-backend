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
exports.authenticateIfPossible = exports.authenticate = exports.isAdminPanelRequest = void 0;
const jwt_1 = require("../utils/jwt");
const helper_1 = require("../utils/helper");
const data_source_1 = require("../data-source");
const user_entity_1 = require("../entities/user.entity");
const rbac_service_1 = require("../services/rbac.service");
const session_service_1 = require("../services/session.service");
const userRepository = data_source_1.AppDataSource.getRepository(user_entity_1.User);
// System users are not in use for now; uncomment to restore.
// const systemUserRepository = AppDataSource.getRepository(SystemUser);
// The admin panel sends "X-Client: admin". The header only selects which cookies
// are read; the token scope and the account role are still verified.
const getRequestScope = (req) => { var _a; return ((_a = req.get("x-client")) === null || _a === void 0 ? void 0 : _a.trim().toLowerCase()) === "admin" ? "admin" : "store"; };
const isAdminPanelRequest = (req) => getRequestScope(req) === "admin";
exports.isAdminPanelRequest = isAdminPanelRequest;
// Sets req.user from the request's cookies. Returns why it could not, or null
// when the user is signed in. Throws on a malformed or expired access token.
const loadUser = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const scope = getRequestScope(req);
    const accessToken = (_a = req === null || req === void 0 ? void 0 : req.cookies) === null || _a === void 0 ? void 0 : _a[helper_1.COOKIE_NAMES[scope].access];
    const refreshToken = (_b = req === null || req === void 0 ? void 0 : req.cookies) === null || _b === void 0 ? void 0 : _b[helper_1.COOKIE_NAMES[scope].refresh];
    let decoded;
    if (accessToken) {
        decoded = (0, jwt_1.verifyAccessToken)(accessToken);
    }
    else {
        if (!refreshToken) {
            return "Access token missing";
        }
        const renewed = yield (0, session_service_1.renewSession)(res, refreshToken, scope);
        if (!renewed) {
            return "Invalid refresh token";
        }
        decoded = (0, jwt_1.verifyAccessToken)(renewed);
    }
    if ((0, jwt_1.getTokenScope)(decoded) !== scope) {
        return "Invalid access token";
    }
    // Logging out or changing the password ends the session immediately.
    if (!(yield (0, session_service_1.isSessionActive)(decoded))) {
        return "Session expired";
    }
    // System users are not in use for now. To restore, uncomment this and add
    // system user support to session.service.ts (sessions belong to users).
    // if (decoded.accountType === "system-user") {
    //   const systemUser = await systemUserRepository.findOne({
    //     where: { id: decoded.userId, isActive: true },
    //     relations: { userGroup: true },
    //   });
    //
    //   if (!systemUser) {
    //     return "System user not found or disabled";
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
    //   return null;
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
        return "User not found";
    }
    // The account may have lost super admin since the token was issued.
    if (scope === "admin" && user.userRole !== "su") {
        return "Unauthorized";
    }
    // Get user roles and permissions
    const userRoles = yield rbac_service_1.RBACService.getUserRoles(user.id);
    const permissions = yield rbac_service_1.RBACService.getUserPermissions(user.id);
    // Use type assertion to add roles and permissions
    req.user = Object.assign(Object.assign({}, user), { accountType: "user", roles: userRoles.map((ur) => ur.role), permissions: permissions });
    return null;
});
const authenticate = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const failure = yield loadUser(req, res);
        if (failure) {
            res.status(401).json({ message: failure });
            return;
        }
        next();
    }
    catch (error) {
        console.error(error);
        res.status(401).json({ message: "Invalid access token" });
        return;
    }
});
exports.authenticate = authenticate;
// For public routes: signs the visitor in when their cookies allow it, and
// otherwise continues as a guest.
const authenticateIfPossible = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        yield loadUser(req, res);
    }
    catch (_a) {
        // Invalid or expired token: treat as a guest.
    }
    next();
});
exports.authenticateIfPossible = authenticateIfPossible;
