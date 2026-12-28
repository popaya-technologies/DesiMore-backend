import { generateAccessToken, generateRefreshToken, TokenScope } from "./jwt";
import { Response } from "express";
import * as dotenv from "dotenv";

dotenv.config();

// Separate cookies let a store and an admin session share one browser.
export const COOKIE_NAMES: Record<
  TokenScope,
  { access: string; refresh: string }
> = {
  store: { access: "accessToken", refresh: "refreshToken" },
  admin: { access: "adminAccessToken", refresh: "adminRefreshToken" },
};

// Lifetime of a refresh token and of the session behind it.
export const REFRESH_TOKEN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const setTokens = (
  res: Response,
  userId: string,
  email: string,
  accountType: "user" | "system-user" = "user",
  scope: TokenScope = "store",
  sid?: string,
) => {
  const payload = { userId, email, accountType, scope, ...(sid ? { sid } : {}) };
  const accessToken = generateAccessToken(payload);
  const refreshToken = generateRefreshToken(payload);

  // Set cookies
  res.cookie(COOKIE_NAMES[scope].access, accessToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    // Align cookie lifetime with JWT expiry of 10 hours
    maxAge: 10 * 60 * 60 * 1000,
  });

  res.cookie(COOKIE_NAMES[scope].refresh, refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: REFRESH_TOKEN_MAX_AGE_MS,
  });

  return { accessToken, refreshToken };
};

export const clearTokens = (res: Response, scope: TokenScope = "store") => {
  res.clearCookie(COOKIE_NAMES[scope].access);
  res.clearCookie(COOKIE_NAMES[scope].refresh);
};
