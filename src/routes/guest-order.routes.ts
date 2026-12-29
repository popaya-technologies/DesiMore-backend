import { Router } from "express";
import { GuestOrderController } from "../controllers/guest-order.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { checkPermission, requireStaff } from "../middlewares/rbac.middleware";

const router = Router();

// Listing, status, payment and tracking use the /api/orders admin routes.
router.post(
  "/",
  authenticate,
  requireStaff,
  checkPermission("order", "create"),
  GuestOrderController.create,
);

export default router;
