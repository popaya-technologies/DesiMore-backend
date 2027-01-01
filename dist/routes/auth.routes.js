"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
// routes/auth.routes.ts
const express_1 = require("express");
const auth_controller_1 = require("../controllers/auth.controller");
const auth_middleware_1 = require("../middlewares/auth.middleware");
const rate_limit_middleware_1 = require("../middlewares/rate-limit.middleware");
const rbac_middleware_1 = require("../middlewares/rbac.middleware");
const router = (0, express_1.Router)();
router.post("/register", auth_controller_1.AuthController.register);
// Wholesale accounts get wholesale pricing, so only staff may create them.
router.post("/register/wholesaler", auth_middleware_1.authenticate, rbac_middleware_1.requireStaff, (0, rbac_middleware_1.checkPermission)("user", "create"), auth_controller_1.AuthController.registerWholesaler);
router.post("/login", rate_limit_middleware_1.loginLimiter, auth_controller_1.AuthController.login);
router.post("/logout", auth_controller_1.AuthController.logout);
router.post("/refresh-token", auth_controller_1.AuthController.refreshToken);
router.post("/request-password-reset", rate_limit_middleware_1.passwordResetRequestLimiter, auth_controller_1.AuthController.requestPasswordReset);
router.post("/reset-password", auth_controller_1.AuthController.resetPassword);
router.get("/me", auth_middleware_1.authenticate, auth_controller_1.AuthController.getMe);
router.patch("/me", auth_middleware_1.authenticate, auth_controller_1.AuthController.updateMe);
// Customer records are staff-only; shoppers read their own profile via /me.
// The admin Wholesalers page and Orders table also read these records.
const readCustomerRecords = (0, rbac_middleware_1.checkPermissionOnAny)(["user", "wholesale-order-request", "order"], "read");
router.get("/users", auth_middleware_1.authenticate, rbac_middleware_1.requireStaff, readCustomerRecords, auth_controller_1.AuthController.getAllUsers);
router.get("/users/:id", auth_middleware_1.authenticate, rbac_middleware_1.requireStaff, readCustomerRecords, auth_controller_1.AuthController.getUserById);
router.delete("/users/:id", auth_middleware_1.authenticate, rbac_middleware_1.requireStaff, (0, rbac_middleware_1.checkPermission)("user", "delete"), auth_controller_1.AuthController.deleteUser);
// Admin Customers screen: create / edit customer accounts.
router.post("/users", auth_middleware_1.authenticate, rbac_middleware_1.requireStaff, (0, rbac_middleware_1.checkPermission)("user", "create"), auth_controller_1.AuthController.adminCreateCustomer);
router.put("/users/:id", auth_middleware_1.authenticate, rbac_middleware_1.requireStaff, (0, rbac_middleware_1.checkPermission)("user", "update"), auth_controller_1.AuthController.adminUpdateCustomer);
exports.default = router;
