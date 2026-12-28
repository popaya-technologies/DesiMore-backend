import { Request } from "express";
import rateLimit from "express-rate-limit";
import { AppDataSource } from "../data-source";
import { User } from "../entities/user.entity";

// Limits are per account, not per IP: the storefront and admin panel proxy API
// calls, so many people can share one address. Counts are kept in memory.

// Email or username from a login body, trimmed and lowercased.
export const readLoginIdentifier = (body: any): string =>
  String(body?.email ?? body?.username ?? "").trim().toLowerCase();

const readEmail = (req: Request) =>
  String(req.body?.email ?? "").trim().toLowerCase();

// One instance for store and admin login, so failures add up across both.
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !readLoginIdentifier(req.body),
  // Email and username of the same account share one count.
  keyGenerator: async (req) => {
    const identifier = readLoginIdentifier(req.body);
    const user = await AppDataSource.getRepository(User).findOne({
      where: identifier.includes("@")
        ? { email: identifier }
        : { username: identifier },
      select: ["id"],
    });
    return user ? `user:${user.id}` : `unknown:${identifier.slice(0, 255)}`;
  },
  message: { message: "Too many login attempts. Please try again in 15 minutes." },
});

export const passwordResetRequestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !readEmail(req),
  keyGenerator: (req) => readEmail(req).slice(0, 255),
  message: { message: "Too many reset requests. Please try again in an hour." },
});
