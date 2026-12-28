// routes/product.routes.ts
import { NextFunction, Request, Response, Router } from "express";
import { ProductController } from "../controllers/product.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { adminOrStore } from "../middlewares/admin-or-store.middleware";
import {
  checkPermission,
  checkAnyPermission,
  requireSuperAdmin,
} from "../middlewares/rbac.middleware";
import multer from "multer";
import { isUUID } from "class-validator";

const router = Router();
router.param("id", (_req, res, next, id) => {
  if (!isUUID(id)) {
    res.status(400).json({ message: "Invalid product/category ID" });
    return;
  }
  next();
});

const view = adminOrStore("product");

// The product list is public, except for deleted products.
const superAdminForDeleted = (req: Request, res: Response, next: NextFunction) =>
  req.query.status === "delete" ? requireSuperAdmin(req, res, next) : next();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.post(
  "/",
  authenticate,
  checkPermission("product", "create"),
  ProductController.createProduct,
);

// Batch import products via XLSX/CSV
router.post(
  "/imports",
  authenticate,
  checkPermission("product", "create"),
  upload.single("file"),
  ProductController.importProducts,
);

router.get(
  "/form-options",
  authenticate,
  checkAnyPermission("product", ["create", "update"]),
  ProductController.getFormOptions,
);
router.get(
  "/:id/edit",
  authenticate,
  checkAnyPermission("product", ["create", "update"]),
  ProductController.getProductForEdit,
);
router.get(
  "/",
  view,
  superAdminForDeleted,
  ProductController.getProducts,
);
router.get("/search", view, ProductController.searchProducts);
router.get(
  "/deleted",
  authenticate,
  requireSuperAdmin,
  ProductController.getDeletedProducts,
);
router.get(
  "/categories/:slug/products",
  view,
  ProductController.getProductsByCategory,
);
// router.get("/categories", ProductController.getProductsByCategoryIds);
router.get("/categories/id/:id", view, ProductController.getProductsByCategoryId);
router.get("/:id/related", view, ProductController.getRelatedProducts);
router.get("/:id", view, ProductController.getProductById);

router.patch(
  "/:id",
  authenticate,
  checkPermission("product", "update"),
  ProductController.updateProduct,
);

router.patch(
  "/:id/restore",
  authenticate,
  requireSuperAdmin,
  ProductController.restoreProduct,
);

router.delete(
  "/:id",
  authenticate,
  checkPermission("product", "delete"),
  ProductController.deleteProduct,
);

router.use((error: any, _req: any, res: any, _next: any) => {
  res
    .status(error instanceof multer.MulterError ? 400 : 500)
    .json({
      message:
        error instanceof multer.MulterError
          ? error.message
          : "Internal server error",
    });
});
export default router;
