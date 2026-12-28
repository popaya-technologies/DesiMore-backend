import { Router } from "express";
import { ParentCategoryController } from "../controllers/parent-category.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { adminOrStore } from "../middlewares/admin-or-store.middleware";
import { checkPermission } from "../middlewares/rbac.middleware";

const router = Router();

router.post(
  "/",
  authenticate,
  checkPermission("parent-category", "create"),
  ParentCategoryController.createParentCategory
);

router.get("/", ParentCategoryController.getParentCategories);
router.get("/:id/categories", adminOrStore("category"), ParentCategoryController.getCategoriesByParent);
router.get(
  "/:id/categories/all",
  authenticate,
  checkPermission("category", "read"),
  ParentCategoryController.getCategoriesByParentAll
);
router.get("/:id", adminOrStore("parent-category"), ParentCategoryController.getParentCategoryById);

router.put(
  "/:id",
  authenticate,
  checkPermission("parent-category", "update"),
  ParentCategoryController.updateParentCategory
);

router.delete(
  "/:id",
  authenticate,
  checkPermission("parent-category", "delete"),
  ParentCategoryController.deleteParentCategory
);

export default router;
