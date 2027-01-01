"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminOrStore = void 0;
const auth_middleware_1 = require("./auth.middleware");
const rbac_middleware_1 = require("./rbac.middleware");
// For read routes shared by the storefront and the admin panel. An admin panel
// request must be signed in with read permission and sees everything
// (req.adminView). Everyone else, including an admin browsing the store, is a
// shopper or guest and must only be shown active items.
const adminOrStore = (resource) => {
    const canRead = (0, rbac_middleware_1.checkPermission)(resource, "read");
    return (req, res, next) => {
        if (!(0, auth_middleware_1.isAdminPanelRequest)(req))
            return (0, auth_middleware_1.authenticateIfPossible)(req, res, next);
        return (0, auth_middleware_1.authenticate)(req, res, () => canRead(req, res, () => {
            req.adminView = true;
            next();
        }));
    };
};
exports.adminOrStore = adminOrStore;
