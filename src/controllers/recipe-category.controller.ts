import { Request, Response } from "express";
import { ILike } from "typeorm";

import { AppDataSource } from "../data-source";
import { RecipeCategory } from "../entities/recipe-category.entity";
import { Recipe } from "../entities/recipe.entity";
import { RecipeCategoryService } from "../services/recipe-category.service";
import { ApiError, respondError } from "../utils/api-error";

const handle =
  (
    action: (
      req: Request,
      res: Response,
    ) => Promise<void>,
  ) =>
  async (req: Request, res: Response) => {
    try {
      await action(req, res);
    } catch (error) {
      respondError(res, error);
    }
  };

export const RecipeCategoryController = {
  publicList: handle(async (_req, res) => {
    const categories = await AppDataSource.getRepository(RecipeCategory).find({
      where: { isActive: true },
      order: { sortOrder: "ASC", name: "ASC" },
    });
    res.json({ data: categories });
  }),
  searchCategories: handle(async (req, res) => {
    const q = typeof req.query.search === "string" ? req.query.search.trim() : "";
    if (!q) {
      throw new ApiError(400, "Query parameter search is required");
    }

    const { page = "1", limit = "10" } = req.query;
    const currentPage = Math.max(parseInt(page as string, 10) || 1, 1);
    const take = Math.max(parseInt(limit as string, 10) || 10, 1);
    const [categories, total] = await AppDataSource.getRepository(
      RecipeCategory,
    ).findAndCount({
      where: { name: ILike(`%${q}%`), isActive: true },
      order: { sortOrder: "ASC", name: "ASC", id: "ASC" },
      skip: (currentPage - 1) * take,
      take,
    });

    res.json({
      data: categories,
      meta: {
        total,
        page: currentPage,
        limit: take,
        totalPages: Math.ceil(total / take),
      },
    });
  }),
  create: handle(async (req, res) => {
    const category =
      await new RecipeCategoryService().save(req.body);

    res.status(201).json(category);
  }),

  update: handle(async (req, res) => {
    const category =
      await new RecipeCategoryService().save(
        req.body,
        String(req.params.id),
      );

    res.json(category);
  }),

  get: handle(async (req, res) => {
    const category =
      await AppDataSource.getRepository(
        RecipeCategory,
      ).findOneBy({
        id: String(req.params.id),
      });

    if (!category) {
      throw new ApiError(
        404,
        "Recipe category not found",
      );
    }

    res.json(category);
  }),

  list: handle(async (req, res) => {
    const repository =
      AppDataSource.getRepository(RecipeCategory);

    const q = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const page = Math.max(parseInt(String(req.query.page ?? "1"), 10) || 1, 1);
    const limit = Math.max(parseInt(String(req.query.limit ?? "10"), 10) || 10, 1);
    const [categories, total] = await repository.findAndCount({
      where: q ? { name: ILike(`%${q}%`) } : undefined,
      order: {
        sortOrder: "ASC",
        name: "ASC",
      },
      skip: (page - 1) * limit,
      take: limit,
    });

    res.json({
      data: categories,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  }),

  remove: handle(async (req, res) => {
    const repository =
      AppDataSource.getRepository(RecipeCategory);

    const categoryId = String(req.params.id);
    const childCount = await repository.count({ where: { parent: categoryId } });
    if (childCount > 0) {
      throw new ApiError(409, `This category has ${childCount} child category/categories and cannot be deleted`);
    }
    const assignedRecipes = await AppDataSource.getRepository(Recipe)
      .createQueryBuilder("recipe")
      .innerJoin("recipe.categories", "category", "category.id = :categoryId", { categoryId })
      .getCount();
    if (assignedRecipes > 0) {
      throw new ApiError(409, `This category is assigned to ${assignedRecipes} recipe(s) and cannot be deleted`);
    }

    const result = await repository.delete(categoryId);

    if (!result.affected) {
      throw new ApiError(
        404,
        "Recipe category not found",
      );
    }

    res.json({
      message: "Recipe category deleted successfully",
    });
  }),
};
