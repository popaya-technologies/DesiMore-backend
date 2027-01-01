"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const guest_order_controller_1 = require("../controllers/guest-order.controller");
const auth_middleware_1 = require("../middlewares/auth.middleware");
const rbac_middleware_1 = require("../middlewares/rbac.middleware");
const router = (0, express_1.Router)();
// Listing, status, payment and tracking use the /api/orders admin routes.
router.post("/", auth_middleware_1.authenticate, rbac_middleware_1.requireStaff, (0, rbac_middleware_1.checkPermission)("order", "create"), guest_order_controller_1.GuestOrderController.create);
exports.default = router;
