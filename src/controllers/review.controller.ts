import { Request, Response } from "express";
import { isUUID, validate } from "class-validator";
import { Brackets } from "typeorm";
import { AppDataSource } from "../data-source";
import { Review } from "../entities/review.entity";
import { Product } from "../entities/product.entity";
import { rowsForShopper } from "../services/product-visibility.service";
import {
  CreateReviewDto,
  SubmitProductReviewDto,
  UpdateMyReviewDto,
  UpdateReviewDto,
} from "../dto/review.dto";
import { hasBadWords, stripHtml } from "../utils/review-content";
import { validationMessage } from "../utils/api-error";

// Fields only the review's creator may change. Anyone else with admin review
// access may only toggle isActive.
const AUTHOR_ONLY_FIELDS = ["author", "title", "text", "rating", "dateAdded"] as const;

const reviewRepository = AppDataSource.getRepository(Review);
const productRepository = AppDataSource.getRepository(Product);

// Strips HTML from a shopper's title and text in place. Returns why the review
// cannot be saved, or null when it is fine.
const cleanShopperReview = (dto: { title?: string; text?: string }): string | null => {
  for (const field of ["title", "text"] as const) {
    const value = dto[field];
    if (typeof value !== "string") continue;
    const cleaned = stripHtml(value);
    if (!cleaned) return `Review ${field} cannot be empty`;
    if (hasBadWords(cleaned))
      return `Your review ${field} contains inappropriate language. Please reword it and try again.`;
    dto[field] = cleaned;
  }
  return null;
};

export class ReviewController {
  static async createReview(
    req: Request,
    res: Response,
  ): Promise<void> {
    try {
      const dto = new CreateReviewDto();

      Object.assign(dto, req.body);

      const errors = await validate(dto);

      if (errors.length > 0) {
        res.status(400).json({ message: validationMessage(errors), errors });
        return;
      }

      const productExists = await productRepository.exists({
        where: { id: dto.productId },
      });
      if (!productExists) {
        res.status(404).json({ message: "Product not found" });
        return;
      }

      const review = reviewRepository.create({
        author: dto.author.trim(),
        productId: dto.productId,
        userId: req.user!.id,
        title: dto.title?.trim() || null,
        text: dto.text.trim(),
        rating: dto.rating,
        dateAdded: dto.dateAdded,
        isActive: dto.isActive ?? true,
      });

      const savedReview = await reviewRepository.save(review);

      res.status(201).json(savedReview);
    } catch (error) {
      console.error("Create review error:", error);

      res.status(500).json({
        message: "Failed to create review",
      });
    }
  }

  static async getProductReviews(req: Request, res: Response): Promise<void> {
    try {
      const { productId } = req.params;
      const page = Math.max(Number(req.query.page) || 1, 1);
      const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);
      const [reviews, total] = await reviewRepository.findAndCount({
        where: { productId, isActive: true },
        order: { dateAdded: "DESC", createdAt: "DESC" },
        skip: (page - 1) * limit,
        take: limit,
      });

      res.json({
        data: reviews,
        meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
      });
    } catch (error) {
      console.error("Get product reviews error:", error);
      res.status(500).json({ message: "Failed to get product reviews" });
    }
  }

  static async submitProductReview(req: Request, res: Response): Promise<void> {
    try {
      const { productId } = req.params;
      const user = req.user;

      if (!user) {
        res.status(401).json({ message: "Please sign in to write a review" });
        return;
      }

      const productExists = await productRepository.exists({ where: { id: productId } });
      if (!productExists) {
        res.status(404).json({ message: "Product not found" });
        return;
      }

      const dto = new SubmitProductReviewDto();
      Object.assign(dto, req.body);
      const errors = await validate(dto);
      if (errors.length > 0) {
        res.status(400).json({ message: "Please complete all required review fields", errors });
        return;
      }

      const contentError = cleanShopperReview(dto);
      if (contentError) {
        res.status(400).json({ message: contentError });
        return;
      }

      const author = [user.firstname, user.lastname].filter(Boolean).join(" ").trim() || user.username || user.email;
      const review = reviewRepository.create({
        author,
        productId,
        userId: user.id,
        title: dto.title.trim(),
        text: dto.text.trim(),
        rating: dto.rating,
        dateAdded: new Date().toISOString().slice(0, 10),
        // No approval step: reviews are live until an admin hides them.
        isActive: true,
      });

      const savedReview = await reviewRepository.save(review);
      res.status(201).json({
        message: "Your review was submitted successfully",
        data: savedReview,
      });
    } catch (error) {
      console.error("Submit product review error:", error);
      res.status(500).json({ message: "Failed to submit review" });
    }
  }

  static async getReviews(
    req: Request,
    res: Response,
  ): Promise<void> {
    try {
      const page = Math.max(
        Number(req.query.page) || 1,
        1,
      );

      const limit = Math.max(
        Number(req.query.limit) || 10,
        1,
      );

      const q = typeof req.query.search === "string" ? req.query.search.trim() : "";
      const status = typeof req.query.status === "string"
        ? req.query.status.trim().toLowerCase()
        : "";
      const date = typeof req.query.date === "string" ? req.query.date.trim() : "";
      const startDate = typeof req.query.startDate === "string"
        ? req.query.startDate.trim()
        : "";
      const endDate = typeof req.query.endDate === "string"
        ? req.query.endDate.trim()
        : "";

      const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
      if (date && !isDate(date)) {
        res.status(400).json({ message: "date must use YYYY-MM-DD format" });
        return;
      }
      if (startDate && !isDate(startDate)) {
        res.status(400).json({ message: "startDate must use YYYY-MM-DD format" });
        return;
      }
      if (endDate && !isDate(endDate)) {
        res.status(400).json({ message: "endDate must use YYYY-MM-DD format" });
        return;
      }
      if (date && (startDate || endDate)) {
        res.status(400).json({ message: "Use date or startDate/endDate" });
        return;
      }
      if (startDate && endDate && startDate > endDate) {
        res.status(400).json({ message: "endDate must not precede startDate" });
        return;
      }
      if (status && !["active", "inactive"].includes(status)) {
        res.status(400).json({ message: "status must be active or inactive" });
        return;
      }

      const skip = (page - 1) * limit;

      const queryBuilder = reviewRepository
        .createQueryBuilder("review")
        .leftJoinAndSelect("review.product", "product")
        .orderBy("review.dateAdded", "DESC")
        .addOrderBy("review.createdAt", "DESC")
        .skip(skip)
        .take(limit);

      if (q) {
        const normalized = q.toLowerCase();
        queryBuilder.where(new Brackets((where) => {
          where
            .where("review.author ILIKE :q", { q: `%${q}%` })
            .orWhere("review.text ILIKE :q", { q: `%${q}%` })
            .orWhere("product.title ILIKE :q", { q: `%${q}%` })
            .orWhere("CAST(review.dateAdded AS text) ILIKE :q", { q: `%${q}%` })
            .orWhere("CAST(review.isActive AS text) ILIKE :q", { q: `%${q}%` })
            .orWhere(":activeStatus = true AND review.isActive = true", {
              activeStatus: ["active", "approved", "true"].includes(normalized),
            })
            .orWhere(":inactiveStatus = true AND review.isActive = false", {
              inactiveStatus: ["inactive", "pending", "false"].includes(normalized),
            });
        }));
      }

      if (status) {
        queryBuilder.andWhere("review.isActive = :isActive", {
          isActive: status === "active",
        });
      }
      if (date) {
        queryBuilder.andWhere("review.dateAdded = :date", { date });
      } else {
        if (startDate) {
          queryBuilder.andWhere("review.dateAdded >= :startDate", { startDate });
        }
        if (endDate) {
          queryBuilder.andWhere("review.dateAdded <= :endDate", { endDate });
        }
      }

      const [reviews, total] =
        await queryBuilder.getManyAndCount();

      res.json({
        data: reviews,
        meta: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      });
    } catch (error) {
      console.error("Get reviews error:", error);

      res.status(500).json({
        message: "Failed to get reviews",
      });
    }
  }

  static async getReviewById(
    req: Request,
    res: Response,
  ): Promise<void> {
    try {
      const { id } = req.params;

      // A malformed id is "not found", not a database error.
      if (!isUUID(id)) {
        res.status(404).json({ message: "Review not found" });
        return;
      }

      const review = await reviewRepository.findOne({
        where: { id },
        relations: {
          product: true,
        },
      });

      if (!review) {
        res.status(404).json({
          message: "Review not found",
        });
        return;
      }

      res.json(review);
    } catch (error) {
      console.error("Get review error:", error);

      res.status(500).json({
        message: "Failed to get review",
      });
    }
  }

  static async updateReview(
    req: Request,
    res: Response,
  ): Promise<void> {
    try {
      const { id } = req.params;

      const review = await reviewRepository.findOne({
        where: { id },
      });

      if (!review) {
        res.status(404).json({
          message: "Review not found",
        });
        return;
      }

      const dto = new UpdateReviewDto();

      Object.assign(dto, req.body);

      const errors = await validate(dto);

      if (errors.length > 0) {
        res.status(400).json({ message: validationMessage(errors), errors });
        return;
      }

      // Admins edit the content of their own reviews and of legacy reviews
      // with no recorded author; on anyone else's they may only toggle isActive.
      const canEditContent =
        review.userId === null || review.userId === req.user!.id;
      if (
        !canEditContent &&
        AUTHOR_ONLY_FIELDS.some((field) => dto[field] !== undefined)
      ) {
        res.status(403).json({
          message: "You can only change the status of reviews written by others",
        });
        return;
      }

      if (dto.author !== undefined) {
        review.author = dto.author.trim();
      }

      if (dto.title !== undefined) {
        review.title = dto.title.trim();
      }

      if (dto.text !== undefined) {
        review.text = dto.text.trim();
      }

      if (dto.rating !== undefined) {
        review.rating = dto.rating;
      }

      if (dto.dateAdded !== undefined) {
        review.dateAdded = dto.dateAdded;
      }

      if (dto.isActive !== undefined) {
        review.isActive = dto.isActive;
      }

      const updatedReview =
        await reviewRepository.save(review);

      res.json(updatedReview);
    } catch (error) {
      console.error("Update review error:", error);

      res.status(500).json({
        message: "Failed to update review",
      });
    }
  }

  static async getMyReviews(req: Request, res: Response): Promise<void> {
    try {
      const page = Math.max(Number(req.query.page) || 1, 1);
      const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);
      const [reviews, total] = await reviewRepository.findAndCount({
        where: { userId: req.user!.id },
        relations: { product: true },
        order: { createdAt: "DESC" },
        skip: (page - 1) * limit,
        take: limit,
      });

      res.json({
        data: await rowsForShopper(req.user, reviews),
        meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
      });
    } catch (error) {
      console.error("Get my reviews error:", error);
      res.status(500).json({ message: "Failed to get your reviews" });
    }
  }

  static async updateMyReview(req: Request, res: Response): Promise<void> {
    try {
      // 404 rather than 403 for other people's reviews, so ids are not probed.
      const review = await reviewRepository.findOne({
        where: { id: req.params.id, userId: req.user!.id },
      });
      if (!review) {
        res.status(404).json({ message: "Review not found" });
        return;
      }

      const dto = new UpdateMyReviewDto();
      Object.assign(dto, req.body);
      const errors = await validate(dto);
      if (errors.length > 0) {
        res.status(400).json({ message: validationMessage(errors), errors });
        return;
      }

      const contentError = cleanShopperReview(dto);
      if (contentError) {
        res.status(400).json({ message: contentError });
        return;
      }

      if (dto.title !== undefined) review.title = dto.title.trim();
      if (dto.text !== undefined) review.text = dto.text.trim();
      if (dto.rating !== undefined) review.rating = dto.rating;
      // isActive is left alone, so a review hidden by an admin stays hidden.

      res.json(await reviewRepository.save(review));
    } catch (error) {
      console.error("Update my review error:", error);
      res.status(500).json({ message: "Failed to update review" });
    }
  }

  static async deleteMyReview(req: Request, res: Response): Promise<void> {
    try {
      const review = await reviewRepository.findOne({
        where: { id: req.params.id, userId: req.user!.id },
      });
      if (!review) {
        res.status(404).json({ message: "Review not found" });
        return;
      }

      await reviewRepository.remove(review);
      res.json({ message: "Review deleted successfully" });
    } catch (error) {
      console.error("Delete my review error:", error);
      res.status(500).json({ message: "Failed to delete review" });
    }
  }

  static async deleteReview(
    req: Request,
    res: Response,
  ): Promise<void> {
    try {
      const { id } = req.params;

      const review = await reviewRepository.findOne({
        where: { id },
      });

      if (!review) {
        res.status(404).json({
          message: "Review not found",
        });
        return;
      }

      await reviewRepository.remove(review);

      res.json({
        message: "Review deleted successfully",
      });
    } catch (error) {
      console.error("Delete review error:", error);

      res.status(500).json({
        message: "Failed to delete review",
      });
    }
  }
}
