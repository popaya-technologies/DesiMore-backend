import { Router } from "express";
import { FaqController } from "../controllers/faq.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { adminOrStore } from "../middlewares/admin-or-store.middleware";
import { checkPermission } from "../middlewares/rbac.middleware";

const router = Router();

router.post(
  "/",
  authenticate,
  checkPermission("faq", "create"),
  FaqController.createFaq,
);

router.get("/", adminOrStore("faq"), FaqController.getFaqs);

router.get("/:id", adminOrStore("faq"), FaqController.getFaqById);

router.put(
  "/:id",
  authenticate,
  checkPermission("faq", "update"),
  FaqController.updateFaq,
);

router.delete(
  "/:id",
  authenticate,
  checkPermission("faq", "delete"),
  FaqController.deleteFaq,
);

export default router;
