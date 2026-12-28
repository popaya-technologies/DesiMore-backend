import { NextFunction, Request, Response } from "express";
import { AppDataSource } from "../data-source";
import { User } from "../entities/user.entity";
import { clearTokens, COOKIE_NAMES } from "../utils/helper";
import { readLoginIdentifier } from "../middlewares/rate-limit.middleware";
import { endSession, renewSession, startSession } from "../services/session.service";

const userRepository = AppDataSource.getRepository(User);

// Admin panel sessions: super admin ("su") accounts only.
export const AdminAuthController = {
  login: async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const identifier = readLoginIdentifier(req.body);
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

      await startSession(res, user, "admin");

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
      if (!(await renewSession(res, token, "admin"))) {
        res.status(401).json({ message: "Invalid refresh token" });
        return;
      }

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
      clearTokens(res, "admin");
      await endSession(req.cookies, "admin");

      res.status(200).json({ message: "Logged out successfully" });
    } catch (error) {
      next(error);
    }
  },
};
