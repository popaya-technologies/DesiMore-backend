import { Request, Response } from "express";
import { isUUID, validate } from "class-validator";
import { AppDataSource } from "../data-source";
import { ParentCategory } from "../entities/parent-category.entity";
import { Category } from "../entities/category.entity";
import {
  CreateParentCategoryDto,
  UpdateParentCategoryDto,
} from "../dto/parent-category.dto";
import { ILike } from "typeorm";
import { validationMessage } from "../utils/api-error";

const parentCategoryRepository = AppDataSource.getRepository(ParentCategory);
const categoryRepository = AppDataSource.getRepository(Category);

// The only fields a request may set; anything else, such as an id, is ignored.
const readFields = (body: any) => {
  const fields: Pick<UpdateParentCategoryDto, "name" | "description" | "image"> = {};
  for (const key of ["name", "description", "image"] as const)
    if (body?.[key] !== undefined) fields[key] = body[key];
  return fields;
};

const NAME_TAKEN_MESSAGE = "A parent category with this name already exists";

// Ignores capitals and surrounding spaces. Pass excludeId to skip the category being edited.
const isNameTaken = (name: string, excludeId?: string) => {
  const query = parentCategoryRepository
    .createQueryBuilder("parentCategory")
    .where("LOWER(TRIM(parentCategory.name)) = LOWER(TRIM(:name))", { name });
  if (excludeId) query.andWhere("parentCategory.id != :excludeId", { excludeId });
  return query.getExists();
};

export const ParentCategoryController = {
  createParentCategory: async (req: Request, res: Response) => {
    try {
      const dto = new CreateParentCategoryDto();
      Object.assign(dto, readFields(req.body));

      const errors = await validate(dto);
      if (errors.length > 0) {
        res.status(400).json({ message: validationMessage(errors), errors });
        return;
      }

      if (await isNameTaken(dto.name)) {
        res.status(409).json({ message: NAME_TAKEN_MESSAGE });
        return;
      }

      const parentCategory = parentCategoryRepository.create(dto);
      await parentCategoryRepository.save(parentCategory);

      res.status(201).json(parentCategory);
    } catch (error: any) {
      if (error?.code === "23505") {
        res.status(409).json({ message: NAME_TAKEN_MESSAGE });
        return;
      }
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  getParentCategories: async (req: Request, res: Response) => {
    try {
      const { search: q, page = "1", limit = "10" } = req.query;
      const take = Math.max(parseInt(limit as string, 10) || 10, 1);
      const currentPage = Math.max(parseInt(page as string, 10) || 1, 1);
      const skip = (currentPage - 1) * take;

      const [parentCategories, total] = await parentCategoryRepository.findAndCount({
        order: { name: "ASC" },
        where:
          q && typeof q === "string" && q.trim()
            ? { name: ILike(`%${q.trim()}%`) }
            : {},
        skip,
        take,
      });

      res.status(200).json({ data: parentCategories, meta: { total, page: currentPage, limit: take, totalPages: Math.ceil(total / take) } });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  getParentCategoryById: async (req: Request, res: Response) => {
    try {
      // A malformed id is "not found", not a database error.
      if (!isUUID(req.params.id)) {
        res.status(404).json({ message: "Parent category not found" });
        return;
      }
      const parentCategory = await parentCategoryRepository.findOne({
        where: { id: req.params.id },
        relations: ["categories"],
      });

      if (!parentCategory) {
        res.status(404).json({ message: "Parent category not found" });
        return;
      }

      if (!req.adminView)
        parentCategory.categories = parentCategory.categories.filter(
          (category) => category.isActive,
        );

      res.status(200).json(parentCategory);
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  getCategoriesByParent: async (req: Request, res: Response) => {
    try {
      const parentCategory = await parentCategoryRepository.findOne({
        where: { id: req.params.id },
      });

      if (!parentCategory) {
        res.status(404).json({ message: "Parent category not found" });
        return;
      }

      const query = categoryRepository
        .createQueryBuilder("category")
        .innerJoin("category.products", "product")
        .leftJoinAndSelect("category.parentCategory", "parentCategory")
        .where("category.parentCategoryId = :parentId", {
          parentId: parentCategory.id,
        })
        .distinct(true)
        .orderBy("category.displayOrder", "ASC")
        .addOrderBy("category.name", "ASC");
      if (!req.adminView) query.andWhere("category.isActive = true");
      const categories = await query.getMany();

      res.status(200).json({
        parentCategory,
        categories,
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  // Includes categories even if they have no products (admin)
  getCategoriesByParentAll: async (req: Request, res: Response) => {
    try {
      const parentCategory = await parentCategoryRepository.findOne({
        where: { id: req.params.id },
      });

      if (!parentCategory) {
        res.status(404).json({ message: "Parent category not found" });
        return;
      }

      const { search: q, page = "1", limit = "10" } = req.query;
      const take = Math.max(parseInt(limit as string, 10) || 10, 1);
      const currentPage = Math.max(parseInt(page as string, 10) || 1, 1);
      const qb = categoryRepository.createQueryBuilder("category")
        .leftJoinAndSelect("category.parentCategory", "parentCategory")
        .where("category.parentCategoryId = :parentCategoryId", { parentCategoryId: parentCategory.id });
      if (typeof q === "string" && q.trim()) {
        qb.andWhere("category.name ILIKE :q", { q: `%${q.trim()}%` });
      }
      const [categories, total] = await qb
        .orderBy("category.displayOrder", "ASC")
        .addOrderBy("category.name", "ASC")
        .skip((currentPage - 1) * take)
        .take(take)
        .getManyAndCount();

      res.status(200).json({
        parentCategory,
        categories,
        data: categories,
        meta: { total, page: currentPage, limit: take, totalPages: Math.ceil(total / take) },
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  updateParentCategory: async (req: Request, res: Response) => {
    try {
      const parentCategory = await parentCategoryRepository.findOne({
        where: { id: req.params.id },
      });

      if (!parentCategory) {
        res.status(404).json({ message: "Parent category not found" });
        return;
      }

      const dto = new UpdateParentCategoryDto();
      Object.assign(dto, readFields(req.body));

      const errors = await validate(dto);
      if (errors.length > 0) {
        res.status(400).json({ message: validationMessage(errors), errors });
        return;
      }

      // An unchanged name is always allowed, even if an older category has a similar one.
      if (
        dto.name &&
        dto.name !== parentCategory.name &&
        (await isNameTaken(dto.name, parentCategory.id))
      ) {
        res.status(409).json({ message: NAME_TAKEN_MESSAGE });
        return;
      }

      Object.assign(parentCategory, dto);
      await parentCategoryRepository.save(parentCategory);

      res.status(200).json(parentCategory);
    } catch (error: any) {
      if (error?.code === "23505") {
        res.status(409).json({ message: NAME_TAKEN_MESSAGE });
        return;
      }
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  deleteParentCategory: async (req: Request, res: Response) => {
    try {
      const parentCategory = await parentCategoryRepository.findOne({
        where: { id: req.params.id },
        relations: ["categories"],
      });

      if (!parentCategory) {
        res.status(404).json({ message: "Parent category not found" });
        return;
      }

      if (parentCategory.categories?.length) {
        res.status(400).json({
          message: "Cannot delete parent category with associated categories",
        });
        return;
      }

      await parentCategoryRepository.remove(parentCategory);
      res.status(204).send();
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },
};
