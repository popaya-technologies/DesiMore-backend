// routes/category.routes.ts
import { Router } from "express";
import { CategoryController } from "../controllers/category.controller";
import { authenticate, authenticateIfPossible } from "../middlewares/auth.middleware";
import { adminOrStore } from "../middlewares/admin-or-store.middleware";
import { checkPermission } from "../middlewares/rbac.middleware";
import multer from "multer";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.post(
  "/",
  authenticate,
  checkPermission("category", "create"),
  CategoryController.createCategory
);

router.get("/", authenticateIfPossible, CategoryController.getCategories);
router.get("/search", CategoryController.searchCategories);
router.get("/all", authenticate, checkPermission("category", "read"), CategoryController.getAllCategoriesAdmin);
router.get("/names", adminOrStore("category"), CategoryController.getCategoryNames);

// Batch import categories via XLSX/CSV, parentCategoryId provided separately (query or body)
router.post(
  "/imports",
  authenticate,
  checkPermission("category", "create"),
  upload.single("file"),
  CategoryController.importCategories
);

router.get("/:id", adminOrStore("category"), CategoryController.getCategoryById);
router.get("/:slug", adminOrStore("category"), CategoryController.getCategoryBySlug);

router.put(
  "/:id",
  authenticate,
  checkPermission("category", "update"),
  CategoryController.updateCategory
);

router.delete(
  "/:id",
  authenticate,
  checkPermission("category", "delete"),
  CategoryController.deleteCategory
);

export default router;
