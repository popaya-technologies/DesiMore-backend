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
exports.endAllSessions = exports.endSession = exports.isSessionActive = exports.renewSession = exports.startSession = void 0;
const typeorm_1 = require("typeorm");
const data_source_1 = require("../data-source");
const user_entity_1 = require("../entities/user.entity");
const user_session_entity_1 = require("../entities/user-session.entity");
const helper_1 = require("../utils/helper");
const jwt_1 = require("../utils/jwt");
const sessions = () => data_source_1.AppDataSource.getRepository(user_session_entity_1.UserSession);
const newExpiry = () => new Date(Date.now() + helper_1.REFRESH_TOKEN_MAX_AGE_MS);
// Payload of a valid token for this scope, or null for anything else.
const readToken = (token, scope, verify) => {
    if (typeof token !== "string" || !token)
        return null;
    try {
        const payload = verify(token);
        return payload.sid && (0, jwt_1.getTokenScope)(payload) === scope ? payload : null;
    }
    catch (_a) {
        return null;
    }
};
const startSession = (res, user, scope) => __awaiter(void 0, void 0, void 0, function* () {
    yield sessions().delete({ userId: user.id, expiresAt: (0, typeorm_1.LessThanOrEqual)(new Date()) });
    const session = yield sessions().save(sessions().create({ userId: user.id, scope, expiresAt: newExpiry() }));
    (0, helper_1.setTokens)(res, user.id, user.email, "user", scope, session.id);
});
exports.startSession = startSession;
// Issues new cookies for a live session and returns the new access token, or
// null when the user must log in again. The session id stays the same, so
// simultaneous requests can renew without signing each other out.
const renewSession = (res, refreshToken, scope) => __awaiter(void 0, void 0, void 0, function* () {
    const payload = readToken(refreshToken, scope, jwt_1.verifyRefreshToken);
    if (!payload)
        return null;
    const user = yield data_source_1.AppDataSource.getRepository(user_entity_1.User).findOne({
        where: { id: payload.userId },
        select: ["id", "email", "userRole"],
    });
    if (!user || (scope === "admin" && user.userRole !== "su"))
        return null;
    const { affected } = yield sessions().update({ id: payload.sid, userId: user.id, scope, expiresAt: (0, typeorm_1.MoreThan)(new Date()) }, { expiresAt: newExpiry() });
    if (!affected)
        return null;
    return (0, helper_1.setTokens)(res, user.id, user.email, "user", scope, payload.sid).accessToken;
});
exports.renewSession = renewSession;
const isSessionActive = (payload) => __awaiter(void 0, void 0, void 0, function* () {
    return Boolean(payload.sid) &&
        (yield sessions().existsBy({
            id: payload.sid,
            userId: payload.userId,
            scope: (0, jwt_1.getTokenScope)(payload),
            expiresAt: (0, typeorm_1.MoreThan)(new Date()),
        }));
});
exports.isSessionActive = isSessionActive;
// Ends only the login these cookies belong to. The access token is a fallback
// for when the refresh token is missing or damaged.
const endSession = (cookies, scope) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const payload = (_a = readToken(cookies === null || cookies === void 0 ? void 0 : cookies[helper_1.COOKIE_NAMES[scope].refresh], scope, jwt_1.verifyRefreshToken)) !== null && _a !== void 0 ? _a : readToken(cookies === null || cookies === void 0 ? void 0 : cookies[helper_1.COOKIE_NAMES[scope].access], scope, jwt_1.verifyAccessToken);
    if (payload)
        yield sessions().delete({ id: payload.sid, userId: payload.userId });
});
exports.endSession = endSession;
// Signs a user out everywhere, e.g. after a password change.
const endAllSessions = (userId, manager) => __awaiter(void 0, void 0, void 0, function* () {
    yield manager.getRepository(user_session_entity_1.UserSession).delete({ userId });
});
exports.endAllSessions = endAllSessions;
