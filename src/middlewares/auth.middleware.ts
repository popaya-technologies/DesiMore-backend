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
      // Set by adminOrStore for admin panel requests, which also see inactive items.
      adminView?: boolean;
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

export const isAdminPanelRequest = (req: Request) =>
  getRequestScope(req) === "admin";

// Sets req.user from the request's cookies. Returns why it could not, or null
// when the user is signed in. Throws on a malformed or expired access token.
const loadUser = async (
  req: Request,
  res: Response,
): Promise<string | null> => {
  const scope = getRequestScope(req);
  const accessToken = req?.cookies?.[COOKIE_NAMES[scope].access];
  const refreshToken = req?.cookies?.[COOKIE_NAMES[scope].refresh];
  let decoded: any;

  if (accessToken) {
    decoded = verifyAccessToken(accessToken);
  } else {
    if (!refreshToken) {
      return "Access token missing";
    }

    const renewed = await renewSession(res, refreshToken, scope);
    if (!renewed) {
      return "Invalid refresh token";
    }
    decoded = verifyAccessToken(renewed);
  }

  if (getTokenScope(decoded) !== scope) {
    return "Invalid access token";
  }

  // Logging out or changing the password ends the session immediately.
  if (!(await isSessionActive(decoded))) {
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
    return "User not found";
  }

  // The account may have lost super admin since the token was issued.
  if (scope === "admin" && user.userRole !== "su") {
    return "Unauthorized";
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

  return null;
};

export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const failure = await loadUser(req, res);
    if (failure) {
      res.status(401).json({ message: failure });
      return;
    }
    next();
  } catch (error) {
    console.error(error);
    res.status(401).json({ message: "Invalid access token" });
    return;
  }
};

// For public routes: signs the visitor in when their cookies allow it, and
// otherwise continues as a guest.
export const authenticateIfPossible = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    await loadUser(req, res);
  } catch {
    // Invalid or expired token: treat as a guest.
  }
  next();
};
