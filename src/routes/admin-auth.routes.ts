import { Router } from "express";
import { AdminAuthController } from "../controllers/admin-auth.controller";
import { loginLimiter } from "../middlewares/rate-limit.middleware";

const router = Router();

router.post("/login", loginLimiter, AdminAuthController.login);
router.post("/refresh-token", AdminAuthController.refreshToken);
router.post("/logout", AdminAuthController.logout);

export default router;
