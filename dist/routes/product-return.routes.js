"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const product_return_controller_1 = require("../controllers/product-return.controller");
const auth_middleware_1 = require("../middlewares/auth.middleware");
const rbac_middleware_1 = require("../middlewares/rbac.middleware");
const router = (0, express_1.Router)();
router.post("/", auth_middleware_1.authenticate, rbac_middleware_1.requireStaff, (0, rbac_middleware_1.checkPermission)("product_return", "create"), product_return_controller_1.ProductReturnController.createProductReturn);
// Returns hold customer names, emails and phones, so only staff may read them.
router.get("/", auth_middleware_1.authenticate, rbac_middleware_1.requireStaff, (0, rbac_middleware_1.checkPermission)("product_return", "read"), product_return_controller_1.ProductReturnController.getProductReturns);
router.get("/order/:orderId", auth_middleware_1.authenticate, rbac_middleware_1.requireStaff, (0, rbac_middleware_1.checkPermission)("product_return", "read"), product_return_controller_1.ProductReturnController.getReturnableOrder);
router.get("/:id", auth_middleware_1.authenticate, rbac_middleware_1.requireStaff, (0, rbac_middleware_1.checkPermission)("product_return", "read"), product_return_controller_1.ProductReturnController.getProductReturnById);
router.put("/:id", auth_middleware_1.authenticate, rbac_middleware_1.requireStaff, (0, rbac_middleware_1.checkPermission)("product_return", "update"), product_return_controller_1.ProductReturnController.updateProductReturn);
router.delete("/:id", auth_middleware_1.authenticate, rbac_middleware_1.requireStaff, (0, rbac_middleware_1.checkPermission)("product_return", "delete"), product_return_controller_1.ProductReturnController.deleteProductReturn);
exports.default = router;
