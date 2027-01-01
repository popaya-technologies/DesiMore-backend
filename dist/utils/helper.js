"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.clearTokens = exports.setTokens = exports.REFRESH_TOKEN_MAX_AGE_MS = exports.COOKIE_NAMES = void 0;
const jwt_1 = require("./jwt");
const dotenv = __importStar(require("dotenv"));
dotenv.config();
// Separate cookies let a store and an admin session share one browser.
exports.COOKIE_NAMES = {
    store: { access: "accessToken", refresh: "refreshToken" },
    admin: { access: "adminAccessToken", refresh: "adminRefreshToken" },
};
// Lifetime of a refresh token and of the session behind it.
exports.REFRESH_TOKEN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const setTokens = (res, userId, email, accountType = "user", scope = "store", sid) => {
    const payload = Object.assign({ userId, email, accountType, scope }, (sid ? { sid } : {}));
    const accessToken = (0, jwt_1.generateAccessToken)(payload);
    const refreshToken = (0, jwt_1.generateRefreshToken)(payload);
    // Set cookies
    res.cookie(exports.COOKIE_NAMES[scope].access, accessToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        // Align cookie lifetime with JWT expiry of 10 hours
        maxAge: 10 * 60 * 60 * 1000,
    });
    res.cookie(exports.COOKIE_NAMES[scope].refresh, refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        maxAge: exports.REFRESH_TOKEN_MAX_AGE_MS,
    });
    return { accessToken, refreshToken };
};
exports.setTokens = setTokens;
const clearTokens = (res, scope = "store") => {
    res.clearCookie(exports.COOKIE_NAMES[scope].access);
    res.clearCookie(exports.COOKIE_NAMES[scope].refresh);
};
exports.clearTokens = clearTokens;
