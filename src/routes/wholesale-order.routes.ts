import { Router } from "express";
import { authenticate } from "../middlewares/auth.middleware";
import { checkPermission, requireStaff } from "../middlewares/rbac.middleware";
import { WholesaleOrderController } from "../controllers/wholesale-order.controller";

const router = Router();

router.post(
  "/",
  authenticate,
  checkPermission("wholesale-order-request", "create"),
  WholesaleOrderController.createWholesaleOrderRequest,
);

router.get(
  "/mine",
  authenticate,
  checkPermission("wholesale-order-request", "read"),
  WholesaleOrderController.getMyRequests,
);

router.get(
  "/",
  authenticate,
  requireStaff,
  checkPermission("wholesale-order-request", "read-all"),
  WholesaleOrderController.getAllRequests,
);

router.get("/:id", authenticate, WholesaleOrderController.getRequestById);

router.patch(
  "/:id/status",
  authenticate,
  requireStaff,
  checkPermission("wholesale-order-request", "update-status"),
  WholesaleOrderController.updateRequestStatus,
);

export default router;
