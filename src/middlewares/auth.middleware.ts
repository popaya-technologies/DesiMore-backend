import { Request, Response, NextFunction } from "express";
import { getTokenScope, TokenScope, verifyAccessToken } from "../utils/jwt";
import { COOKIE_NAMES } from "../utils/helper";
import { AppDataSource } from "../data-source";
import { User } from "../entities/user.entity";
import { RBACService } from "../services/rbac.service";
import { isSessionActive, renewSession } from "../services/session.service";
// System users are not in use for now; uncomment to restore.
// import { SystemUser } from "../entities/system-user.entity";

// Extend the Request interface
declare global {
  namespace Express {
    interface Request {
      user?: any;
    }
  }
}

const userRepository = AppDataSource.getRepository(User);
// System users are not in use for now; uncomment to restore.
// const systemUserRepository = AppDataSource.getRepository(SystemUser);

// The admin panel sends "X-Client: admin". The header only selects which cookies
// are read; the token scope and the account role are still verified.
const getRequestScope = (req: Request): TokenScope =>
  req.get("x-client")?.trim().toLowerCase() === "admin" ? "admin" : "store";

export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const scope = getRequestScope(req);
    const accessToken = req?.cookies?.[COOKIE_NAMES[scope].access];
    const refreshToken = req?.cookies?.[COOKIE_NAMES[scope].refresh];
    let decoded: any;

    if (accessToken) {
      decoded = verifyAccessToken(accessToken);
    } else {
      if (!refreshToken) {
        res.status(401).json({ message: "Access token missing" });
        return;
      }

      const renewed = await renewSession(res, refreshToken, scope);
      if (!renewed) {
        res.status(401).json({ message: "Invalid refresh token" });
        return;
      }
      decoded = verifyAccessToken(renewed);
    }

    if (getTokenScope(decoded) !== scope) {
      res.status(401).json({ message: "Invalid access token" });
      return;
    }

    // Logging out or changing the password ends the session immediately.
    if (!(await isSessionActive(decoded))) {
      res.status(401).json({ message: "Session expired" });
      return;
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

    const user = await userRepository.findOne({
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
    const userRoles = await RBACService.getUserRoles(user.id);
    const permissions = await RBACService.getUserPermissions(user.id);

    // Use type assertion to add roles and permissions
    req.user = {
      ...user,
      accountType: "user",
      roles: userRoles.map((ur) => ur.role),
      permissions: permissions,
    };

    next();
  } catch (error) {
    console.error(error);
    res.status(401).json({ message: "Invalid access token" });
    return;
  }
};
