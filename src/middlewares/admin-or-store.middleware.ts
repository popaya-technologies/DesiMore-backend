import { NextFunction, Request, Response } from "express";
import {
  authenticate,
  authenticateIfPossible,
  isAdminPanelRequest,
} from "./auth.middleware";
import { checkPermission } from "./rbac.middleware";

// For read routes shared by the storefront and the admin panel. An admin panel
// request must be signed in with read permission and sees everything
// (req.adminView). Everyone else, including an admin browsing the store, is a
// shopper or guest and must only be shown active items.
export const adminOrStore = (resource: string) => {
  const canRead = checkPermission(resource, "read");
  return (req: Request, res: Response, next: NextFunction) => {
    if (!isAdminPanelRequest(req)) return authenticateIfPossible(req, res, next);
    return authenticate(req, res, () =>
      canRead(req, res, () => {
        req.adminView = true;
        next();
      }),
    );
  };
};
