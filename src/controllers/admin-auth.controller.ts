import { NextFunction, Request, Response } from "express";
import { AppDataSource } from "../data-source";
import { User } from "../entities/user.entity";
import { clearTokens, COOKIE_NAMES, setTokens } from "../utils/helper";
import { getTokenScope, TokenPayload, verifyRefreshToken } from "../utils/jwt";

const userRepository = AppDataSource.getRepository(User);

const readAdminRefreshToken = (token: unknown): TokenPayload | null => {
  if (typeof token !== "string" || !token) return null;
  try {
    const payload = verifyRefreshToken(token);
    return getTokenScope(payload) === "admin" ? payload : null;
  } catch {
    return null;
  }
};

// Admin panel sessions: super admin ("su") accounts only.
export const AdminAuthController = {
  login: async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const identifier = String(req.body?.email ?? req.body?.username ?? "")
        .trim()
        .toLowerCase();
      const password = String(req.body?.password ?? "");

      const user = await userRepository.findOne({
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
      if (
        !user ||
        !(await user.comparePassword(password)) ||
        !user.isSuperAdmin()
      ) {
        res.status(401).json({ message: "Invalid credentials" });
        return;
      }

      const { refreshToken } = setTokens(
        res,
        user.id,
        user.email,
        "user",
        "admin",
      );
      await userRepository.update(user.id, { refreshToken });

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
    } catch (error) {
      next(error);
    }
  },

  refreshToken: async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const token = req.cookies?.[COOKIE_NAMES.admin.refresh];
      const payload = readAdminRefreshToken(token);
      const user = payload
        ? await userRepository.findOne({
            where: { id: payload.userId },
            select: ["id", "email", "userRole", "refreshToken"],
          })
        : null;

      if (!user || user.refreshToken !== token || !user.isSuperAdmin()) {
        res.status(401).json({ message: "Invalid refresh token" });
        return;
      }

      const { refreshToken } = setTokens(
        res,
        user.id,
        user.email,
        "user",
        "admin",
      );
      await userRepository.update(user.id, { refreshToken });

      res.status(200).json({ message: "Session refreshed" });
    } catch (error) {
      next(error);
    }
  },

  logout: async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const token = req.cookies?.[COOKIE_NAMES.admin.refresh];
      const payload = readAdminRefreshToken(token);
      clearTokens(res, "admin");

      if (payload) {
        // Matching on the token leaves a newer session of this account alone.
        await userRepository.update(
          { id: payload.userId, refreshToken: token },
          { refreshToken: null },
        );
      }

      res.status(200).json({ message: "Logged out successfully" });
    } catch (error) {
      next(error);
    }
  },
};
