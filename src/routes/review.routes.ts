import { Router } from "express";

import { ReviewController } from "../controllers/review.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { checkPermission, requireStaff } from "../middlewares/rbac.middleware";

const router = Router();

router.get("/product/:productId", ReviewController.getProductReviews);

router.post(
  "/product/:productId",
  authenticate,
  ReviewController.submitProductReview,
);

// A signed-in user's own reviews. Registered before /:id so "mine" is not
// taken as a review id.
router.get("/mine", authenticate, ReviewController.getMyReviews);
router.put("/mine/:id", authenticate, ReviewController.updateMyReview);
router.delete("/mine/:id", authenticate, ReviewController.deleteMyReview);

router.post(
  "/",
  authenticate,
  requireStaff,
  checkPermission("review", "create"),
  ReviewController.createReview,
);

// The full list includes unapproved reviews, so only staff may read it.
// Shoppers see approved reviews through /product/:productId above.
router.get(
  "/",
  authenticate,
  requireStaff,
  checkPermission("review", "read"),
  ReviewController.getReviews,
);

router.get(
  "/:id",
  authenticate,
  requireStaff,
  checkPermission("review", "read"),
  ReviewController.getReviewById,
);

// Admin: edits content of own/legacy reviews, toggles isActive on any.
router.put(
  "/:id",
  authenticate,
  requireStaff,
  checkPermission("review", "update"),
  ReviewController.updateReview,
);

// Admin: may delete any review.
router.delete(
  "/:id",
  authenticate,
  requireStaff,
  checkPermission("review", "delete"),
  ReviewController.deleteReview,
);

export default router;
