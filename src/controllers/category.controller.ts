import { Request, Response } from "express";
import { EntityManager, SelectQueryBuilder } from "typeorm";
import { AppDataSource } from "../data-source";
import { Category } from "../entities/category.entity";
import { ParentCategory } from "../entities/parent-category.entity";
import { CreateCategoryDto, UpdateCategoryDto } from "../dto/category.dto";
import { isUUID, validate } from "class-validator";
import * as XLSX from "xlsx";
import { SeoUrl } from "../entities/seo-url.entity";
import { getDefaultSystemLanguage } from "../services/system-language.service";
import {
  generateCategoryKeyword,
  generateCategorySlug,
  isReservedKeyword,
  RESERVED_KEYWORD_MESSAGE,
} from "../services/category-seo.service";
import { Page } from "../entities/page.entity";
import { validationMessage } from "../utils/api-error";
import { isWholesaleView, priceSql } from "./product.controller";

const categoryRepository = AppDataSource.getRepository(Category);
const parentCategoryRepository = AppDataSource.getRepository(ParentCategory);
const seoUrlRepository = AppDataSource.getRepository(SeoUrl);
const categorySeoQuery = (id: string) => `category_id=${id}`;
const syncCategorySeoUrl = async (manager: EntityManager, category: Category) => {
  if (!category.keyword) return;
  const seoUrlRepository = manager.getRepository(SeoUrl);
  const defaultLanguage = await getDefaultSystemLanguage(manager);
  const query = categorySeoQuery(category.id);
  const existing = await seoUrlRepository.findOne({
    where: { query, store: "Default", languageId: defaultLanguage.id },
  });
  const conflict = await seoUrlRepository.findOne({
    where: { keyword: category.keyword, store: "Default", languageId: defaultLanguage.id },
  });
  if (conflict && conflict.id !== existing?.id) {
    const error: any = new Error("This SEO keyword is already used by another resource");
    error.status = 409;
    throw error;
  }
  await seoUrlRepository.save(
    existing
      ? Object.assign(existing, {
          keyword: category.keyword,
          language: defaultLanguage.languageName,
          languageId: defaultLanguage.id,
          systemLanguage: defaultLanguage,
        })
      : seoUrlRepository.create({
          query,
          keyword: category.keyword,
          store: "Default",
          language: defaultLanguage.languageName,
          languageId: defaultLanguage.id,
          systemLanguage: defaultLanguage,
        }),
  );
};

// The category and its SEO URL are saved together: if one fails, neither is kept.
const saveCategoryWithSeoUrl = (category: Category) =>
  AppDataSource.transaction(async (manager) => {
    const saved = await manager.getRepository(Category).save(category);
    await syncCategorySeoUrl(manager, saved);
    return saved;
  });

const PAGE_KEYWORD_MESSAGE = "This SEO keyword is already used by a page";
const isPageKeyword = (keyword: string) =>
  AppDataSource.getRepository(Page)
    .findOne({ where: { slug: keyword } })
    .then(Boolean);

// Empty SEO fields become null, so validation skips them and they can be filled
// in from the category name.
const clearBlankSeoFields = (dto: CreateCategoryDto | UpdateCategoryDto) => {
  for (const key of ["metaTitle", "keyword"] as const)
    if (typeof dto[key] === "string" && !dto[key].trim()) dto[key] = null;
};

const categoryError = (res: Response, error: any, fallback: string) => {
  if (error?.code === "23505") {
    res.status(409).json({ message: "This category name or SEO keyword is already in use" });
    return;
  }
  if (error?.status) {
    res.status(error.status).json({ message: error.message });
    return;
  }
  console.error(fallback, error);
  res.status(500).json({ message: fallback });
};

type CategoryRow = Partial<{
  name: string;
  slug: string;
  description: string;
  image: string;
  isActive: string | boolean;
  displayOrder: number | string;
  metaTitle: string;
  metaDescription: string;
  metaKeyword: string;
}>;

const toBool = (val: any): boolean | undefined => {
  if (val === undefined || val === null || val === "") return undefined;
  if (typeof val === "boolean") return val;
  const normalized = String(val).trim().toLowerCase();
  if (["1", "true", "yes", "y"].includes(normalized)) return true;
  if (["0", "false", "no", "n"].includes(normalized)) return false;
  return undefined;
};

const toInt = (val: any): number | undefined => {
  if (val === undefined || val === null || val === "") return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
};

const toMaybeString = (val: any): string | undefined => {
  if (val === undefined || val === null) return undefined;
  const t = val.toString().trim();
  return t ? t : undefined;
};

export const CategoryController = {
  //Create Category (Admin only)
  createCategory: async (req: Request, res: Response): Promise<void> => {
    try {
      const categoryRepository = AppDataSource.getRepository(Category);

      const parentCategoryRepository =
        AppDataSource.getRepository(ParentCategory);

      const categoryDto = new CreateCategoryDto();

      Object.assign(categoryDto, req.body);
      clearBlankSeoFields(categoryDto);

      const errors = await validate(categoryDto);

      if (errors.length > 0) {
        res.status(400).json({
          message: validationMessage(errors),
          errors,
        });
        return;
      }

      const existingName = await categoryRepository.findOne({
        where: {
          name: categoryDto.name,
        },
      });

      if (existingName) {
        res.status(409).json({
          message: "Category with this name already exists",
        });
        return;
      }

      categoryDto.metaTitle ??= categoryDto.name;
      categoryDto.keyword ??= await generateCategoryKeyword(categoryDto.name);

      // A typed SEO URL must not take a storefront page's address.
      if (isReservedKeyword(categoryDto.keyword)) {
        res.status(400).json({ message: RESERVED_KEYWORD_MESSAGE });
        return;
      }

      const existingKeyword = await categoryRepository.findOne({
        where: {
          keyword: categoryDto.keyword,
        },
      });

      if (existingKeyword) {
        res.status(409).json({
          message: "Category with this SEO keyword already exists",
        });
        return;
      }

      const globalKeyword = await seoUrlRepository.findOne({
        where: { keyword: categoryDto.keyword, store: "Default", language: "English" },
      });
      if (globalKeyword) {
        res.status(409).json({ message: "This SEO keyword is already used by another resource" });
        return;
      }

      if (await isPageKeyword(categoryDto.keyword)) {
        res.status(409).json({ message: PAGE_KEYWORD_MESSAGE });
        return;
      }

      let parentCategory: ParentCategory | null = null;

      if (categoryDto.parentCategoryId) {
        parentCategory = await parentCategoryRepository.findOne({
          where: {
            id: categoryDto.parentCategoryId,
          },
        });

        if (!parentCategory) {
          res.status(400).json({
            message: "Parent category not found",
          });
          return;
        }
      }

      const category = categoryRepository.create({
        name: categoryDto.name,
        // Unique even when an old (renamed) category still holds this name's slug.
        slug: await generateCategorySlug(categoryDto.name),
        description: categoryDto.description ?? null,
        image: categoryDto.image ?? null,
        isActive: categoryDto.isActive ?? true,
        displayOrder: categoryDto.displayOrder ?? 0,
        parentCategoryId: categoryDto.parentCategoryId ?? null,

        metaTitle: categoryDto.metaTitle,
        metaDescription: categoryDto.metaDescription ?? null,
        metaKeywords: categoryDto.metaKeywords ?? null,
        keyword: categoryDto.keyword,

        parentCategory,
      });

      const savedCategory = await saveCategoryWithSeoUrl(category);

      const result = await categoryRepository.findOne({
        where: {
          id: savedCategory.id,
        },
        relations: {
          parentCategory: true,
        },
      });

      res.status(201).json(result);
    } catch (error) {
      categoryError(res, error, "Failed to create category");
    }
  },

  // Storefront categories (public): active ones with at least one product the
  // shopper can see, within minPrice and maxPrice when those are sent.
  getCategories: async (req: Request, res: Response) => {
    try {
      const { search: q, page = "1", limit = "10", minPrice, maxPrice } = req.query;
      const min =
        minPrice !== undefined && minPrice !== "" ? Number(minPrice) : undefined;
      const max =
        maxPrice !== undefined && maxPrice !== "" ? Number(maxPrice) : undefined;
      if (min !== undefined && (!Number.isFinite(min) || min < 0)) {
        res.status(400).json({ message: "Invalid minPrice" });
        return;
      }
      if (max !== undefined && (!Number.isFinite(max) || max < 0)) {
        res.status(400).json({ message: "Invalid maxPrice" });
        return;
      }
      if (min !== undefined && max !== undefined && min > max) {
        res
          .status(400)
          .json({ message: "minPrice cannot be greater than maxPrice" });
        return;
      }

      // The same product rules as the product lists, so the counts match them.
      const wholesale = isWholesaleView(req);
      const conditions = ["product.isActive = true"];
      if (wholesale) conditions.push(`${priceSql(true)} > 0`);
      if (min !== undefined) conditions.push(`${priceSql(wholesale)} >= :minPrice`);
      if (max !== undefined) conditions.push(`${priceSql(wholesale)} <= :maxPrice`);
      const joinVisibleProducts = (query: SelectQueryBuilder<Category>) =>
        query.innerJoin("category.products", "product", conditions.join(" AND "), {
          ...(min !== undefined && { minPrice: min }),
          ...(max !== undefined && { maxPrice: max }),
        });

      const take = Math.max(parseInt(limit as string, 10) || 10, 1);
      const skip = (Math.max(parseInt(page as string, 10) || 1, 1) - 1) * take;

      // The inner join leaves out categories with no matching product.
      const qb = joinVisibleProducts(
        categoryRepository.createQueryBuilder("category"),
      ).leftJoinAndSelect("category.parentCategory", "parentCategory");

      qb.where("category.isActive = :isActive", { isActive: true });
      const searchTerm = typeof q === "string" ? q.trim() : "";
      // if (searchTerm) {
      //   qb.andWhere(
      //     "(category.name ILIKE :q OR parentCategory.name ILIKE :q)",
      //     { q: `%${searchTerm}%` },
      //   );
      // }
      if (searchTerm) {
        qb.andWhere(
          "(category.name ILIKE :q)",
          { q: `%${searchTerm}%` },
        );
      }

      const [categories, total] = await qb
        .distinct(true)
        .orderBy("category.displayOrder", "ASC")
        .skip(skip)
        .take(take)
        .getManyAndCount();

      const productCounts = categories.length
        ? await joinVisibleProducts(
            categoryRepository.createQueryBuilder("category"),
          )
            .select("category.id", "categoryId")
            .addSelect("COUNT(DISTINCT product.id)", "productCount")
            .where("category.id IN (:...categoryIds)", {
              categoryIds: categories.map((category) => category.id),
            })
            .groupBy("category.id")
            .getRawMany<{ categoryId: string; productCount: string }>()
        : [];
      const productCountByCategory = new Map(
        productCounts.map((row) => [row.categoryId, Number(row.productCount)]),
      );

      res.status(200).json({
          data: categories.map((category) => ({
            ...category,
            productCount: productCountByCategory.get(category.id) ?? 0,
          })),
        meta: {
          total,
          page: Math.max(parseInt(page as string, 10) || 1, 1),
          limit: take,
          totalPages: Math.ceil(total / take),
        },
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  searchCategories: async (req: Request, res: Response) => {
    const q = typeof req.query.search === "string" ? req.query.search.trim() : "";
    if (!q) {
      res.status(400).json({ message: "Query parameter search is required" });
      return;
    }

    try {
      const { page = "1", limit = "10" } = req.query;
      const currentPage = Math.max(parseInt(page as string, 10) || 1, 1);
      const take = Math.max(parseInt(limit as string, 10) || 10, 1);

      const [categories, total] = await categoryRepository
        .createQueryBuilder("category")
        .leftJoinAndSelect("category.parentCategory", "parentCategory")
        .where("category.name ILIKE :q", { q: `%${q}%` })
        .andWhere("category.isActive = :active", { active: true })
        .orderBy("category.displayOrder", "ASC")
        .addOrderBy("category.id", "ASC")
        .skip((currentPage - 1) * take)
        .take(take)
        .getManyAndCount();

      res.status(200).json({
        data: categories,
        meta: {
          total,
          page: currentPage,
          limit: take,
          totalPages: Math.ceil(total / take),
        },
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  //Get all Categories (admin - includes empty categories)
  getAllCategoriesAdmin: async (req: Request, res: Response) => {
    try {
      const { active, page = "1", limit, search: q } = req.query;
      // No limit in the query means return every matching category.
      const paginate = limit !== undefined && limit !== "";
      const take = paginate ? Math.max(parseInt(limit as string, 10) || 10, 1) : undefined;
      const currentPage = paginate ? Math.max(parseInt(page as string, 10) || 1, 1) : 1;
      const skip = take ? (currentPage - 1) * take : undefined;

      const qb = categoryRepository
        .createQueryBuilder("category")
        .leftJoinAndSelect("category.parentCategory", "parentCategory");

      if (active === "true") {
        qb.where("category.isActive = :isActive", { isActive: true });
      }

      if (q && typeof q === "string" && q.trim()) {
        qb.andWhere("category.name ILIKE :q or parentCategory.name ILIKE :q", { q: `%${q.trim()}%` });
      }

      const [categories, total] = await qb
        .orderBy("category.displayOrder", "ASC")
        .skip(skip)
        .take(take)
        .getManyAndCount();

      res.status(200).json({
        data: categories,
        meta: {
          total,
          page: currentPage,
          limit: take ?? total,
          totalPages: take ? Math.ceil(total / take) : total > 0 ? 1 : 0,
        },
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  // Get all category names with ids (public)
  getCategoryNames: async (req: Request, res: Response) => {
    try {
      const categories = await categoryRepository.find({
        select: ["id", "name"],
        where: req.adminView ? {} : { isActive: true },
        order: { name: "ASC" },
      });
      res.status(200).json(categories);
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  // Get Single Category (Public). Its products come from the product routes.
  getCategoryBySlug: async (req: Request, res: Response) => {
    try {
      const category = await categoryRepository.findOne({
        where: { slug: req.params.slug },
        relations: ["parentCategory"],
      });

      if (!category || (!category.isActive && !req.adminView)) {
        res.status(404).json({ message: "Category not found" });
        return;
      }

      res.status(200).json(category);
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  getCategoryById: async (req: Request, res: Response) => {
    try {
      // A malformed id is "not found", not a database error.
      if (!isUUID(req.params.id)) {
        res.status(404).json({ message: "Category not found" });
        return;
      }
      const category = await categoryRepository.findOne({
        where: { id: req.params.id },
        relations: ["parentCategory"],
      });

      if (!category || (!category.isActive && !req.adminView)) {
        res.status(404).json({ message: "Category not found" });
        return;
      }

      res.status(200).json(category);
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  // Update Category (Admin only)
  updateCategory: async (req: Request, res: Response): Promise<void> => {
    try {
      const categoryRepository = AppDataSource.getRepository(Category);

      const parentCategoryRepository =
        AppDataSource.getRepository(ParentCategory);

      const category = await categoryRepository.findOne({
        where: {
          id: req.params.id,
        },
        relations: {
          parentCategory: true,
        },
      });

      if (!category) {
        res.status(404).json({
          message: "Category not found",
        });
        return;
      }

      const categoryDto = new UpdateCategoryDto();

      Object.assign(categoryDto, req.body);
      clearBlankSeoFields(categoryDto);

      const errors = await validate(categoryDto);

      if (errors.length > 0) {
        res.status(400).json({
          message: validationMessage(errors),
          errors,
        });
        return;
      }

      // Check duplicate category name
      if (categoryDto.name !== undefined) {
        const existingName = await categoryRepository.findOne({
          where: {
            name: categoryDto.name,
          },
        });

        if (existingName && existingName.id !== category.id) {
          res.status(409).json({
            message: "Category with this name already exists",
          });
          return;
        }
      }

      // Fields left out stay unchanged. An emptied SEO URL keeps the saved one, so
      // existing links keep working.
      const name = categoryDto.name ?? category.name;
      if (categoryDto.metaTitle === null) categoryDto.metaTitle = name;
      if (categoryDto.keyword === null)
        categoryDto.keyword =
          category.keyword || (await generateCategoryKeyword(name, category.id));

      // A typed SEO URL must not take a storefront page's address.
      if (
        categoryDto.keyword !== undefined &&
        categoryDto.keyword !== null &&
        categoryDto.keyword !== category.keyword &&
        isReservedKeyword(categoryDto.keyword)
      ) {
        res.status(400).json({ message: RESERVED_KEYWORD_MESSAGE });
        return;
      }

      // Check duplicate SEO keyword
      if (categoryDto.keyword !== undefined) {
        const existingKeyword = await categoryRepository.findOne({
          where: {
            keyword: categoryDto.keyword,
          },
        });

        if (existingKeyword && existingKeyword.id !== category.id) {
          res.status(409).json({
            message: "Category with this SEO keyword already exists",
          });
          return;
        }
        const globalKeyword = await seoUrlRepository.findOne({
          where: { keyword: categoryDto.keyword, store: "Default", language: "English" },
        });
        if (globalKeyword && globalKeyword.query !== categorySeoQuery(category.id)) {
          res.status(409).json({ message: "This SEO keyword is already used by another resource" });
          return;
        }
      }

      if (
        categoryDto.keyword !== undefined &&
        categoryDto.keyword !== category.keyword &&
        (await isPageKeyword(categoryDto.keyword))
      ) {
        res.status(409).json({ message: PAGE_KEYWORD_MESSAGE });
        return;
      }

      // Parent category
      if (categoryDto.parentCategoryId !== undefined) {
        if (categoryDto.parentCategoryId === null) {
          category.parentCategory = null;
          category.parentCategoryId = null;
        } else {
          const parentCategory = await parentCategoryRepository.findOne({
            where: {
              id: categoryDto.parentCategoryId,
            },
          });

          if (!parentCategory) {
            res.status(400).json({
              message: "Parent category not found",
            });
            return;
          }

          category.parentCategory = parentCategory;
          category.parentCategoryId = categoryDto.parentCategoryId;
        }
      }

      // General fields
      if (categoryDto.name !== undefined) {
        category.name = categoryDto.name;
      }

      if (categoryDto.description !== undefined) {
        category.description = categoryDto.description || null;
      }

      if (categoryDto.image !== undefined) {
        category.image = categoryDto.image || null;
      }

      if (categoryDto.isActive !== undefined) {
        category.isActive = categoryDto.isActive;
      }

      if (categoryDto.displayOrder !== undefined) {
        category.displayOrder = categoryDto.displayOrder;
      }

      // SEO fields
      if (categoryDto.metaTitle !== undefined) {
        category.metaTitle = categoryDto.metaTitle;
      }

      if (categoryDto.metaDescription !== undefined) {
        category.metaDescription = categoryDto.metaDescription || null;
      }

      if (categoryDto.metaKeywords !== undefined) {
        category.metaKeywords = categoryDto.metaKeywords || null;
      }

      if (categoryDto.keyword !== undefined) {
        category.keyword = categoryDto.keyword;
      }

      const updatedCategory = await saveCategoryWithSeoUrl(category);

      const result = await categoryRepository.findOne({
        where: {
          id: updatedCategory.id,
        },
        relations: {
          parentCategory: true,
        },
      });

      res.status(200).json(result);
    } catch (error) {
      categoryError(res, error, "Failed to update category");
    }
  },

  // Delete Category (Admin only)
  deleteCategory: async (req: Request, res: Response) => {
    try {
      const category = await categoryRepository.findOne({
        where: { id: req.params.id },
        relations: ["products"],
      });

      if (!category) {
        res.status(404).json({ message: "Category not found" });
        return;
      }

      if (category.products && category.products.length > 0) {
        res.status(400).json({
          message: "Cannot delete category with associated products",
        });
        return;
      }

      // Removed together: if one fails, both are kept.
      await AppDataSource.transaction(async (manager) => {
        await manager.getRepository(SeoUrl).delete({
          query: categorySeoQuery(category.id),
          store: "Default",
          language: "English",
        });
        await manager.getRepository(Category).remove(category);
      });
      res.status(204).send();
    } catch (error) {
      // Deleted products keep their category so they can be restored. They are
      // not in category.products, but the database still refuses the delete.
      if ((error as any)?.code === "23503") {
        res.status(409).json({
          message: "Cannot delete this category because deleted products still use it",
        });
        return;
      }
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  // Import categories from uploaded XLSX/CSV; parentCategoryId supplied separately
  importCategories: async (req: Request, res: Response) => {
    try {
      const parentCategoryId =
        (req.body.parentCategoryId as string | undefined) ||
        (req.query.parentCategoryId as string | undefined) ||
        null;

      const uploadedFile = (req as any).file as { buffer: Buffer } | undefined;

      if (!uploadedFile || !uploadedFile.buffer) {
        res.status(400).json({ message: "No file uploaded" });
        return;
      }

      let parentCategory: ParentCategory | null = null;
      if (parentCategoryId) {
        parentCategory = await parentCategoryRepository.findOne({
          where: { id: parentCategoryId },
        });
        if (!parentCategory) {
          res.status(400).json({ message: "Invalid parentCategoryId" });
          return;
        }
      }

      const workbook = XLSX.read(uploadedFile.buffer, { type: "buffer" });
      const firstSheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[firstSheetName];
      const rows: CategoryRow[] = XLSX.utils.sheet_to_json(sheet, {
        defval: undefined,
        raw: false,
        blankrows: false,
      });

      if (!rows || rows.length === 0) {
        res.status(400).json({ message: "No data found in file" });
        return;
      }

      let created = 0;
      let updated = 0;
      const errors: Array<{ row: number; error: string }> = [];
      const createdCategories: Array<{ name: string; id: string }> = [];
      const updatedCategories: Array<{ name: string; id: string }> = [];

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const name = toMaybeString(row.name);
        if (!name) {
          errors.push({ row: i + 2, error: "Missing name" }); // +2 accounts for header row
          continue;
        }

        const slug =
          toMaybeString(row.slug) ||
          name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/(^-|-$)/g, "");

        const isActive = row.hasOwnProperty("isActive")
          ? toBool(row.isActive)
          : undefined;
        const displayOrder = row.hasOwnProperty("displayOrder")
          ? toInt(row.displayOrder)
          : undefined;

        const description = toMaybeString(row.description);
        const image = toMaybeString(row.image);
        const metaTitle = toMaybeString(row.metaTitle);
        const metaDescription = toMaybeString(row.metaDescription);
        const metaKeyword = toMaybeString(row.metaKeyword);

        const existing = await categoryRepository.findOne({
          where: [{ slug }, { name }],
        });

        if (existing) {
          existing.name = name;
          existing.slug = slug;
          if (description !== undefined)
            existing.description = description || null;
          if (image !== undefined) existing.image = image || null;
          if (isActive !== undefined) existing.isActive = isActive;
          if (displayOrder !== undefined) existing.displayOrder = displayOrder;
          if (metaTitle !== undefined) existing.metaTitle = metaTitle || null;
          if (metaDescription !== undefined)
            existing.metaDescription = metaDescription || null;
          if (metaKeyword !== undefined) {
            existing.metaKeywords = metaKeyword || null;
          }
          if (parentCategoryId !== null) {
            existing.parentCategory = parentCategory;
          }
          await categoryRepository.save(existing);
          updated += 1;
          updatedCategories.push({ name: existing.name, id: existing.id });
        } else {
          const newCategory = categoryRepository.create({
            name,
            slug,
            description: description || null,
            image: image || null,
            isActive: isActive !== undefined ? isActive : true,
            displayOrder: displayOrder ?? 0,
            metaTitle: metaTitle || null,
            metaDescription: metaDescription || null,
            metaKeywords: metaKeyword,
            parentCategory,
          });
          await categoryRepository.save(newCategory);
          created += 1;
          createdCategories.push({
            name: newCategory.name,
            id: newCategory.id,
          });
        }
      }

      res.status(200).json({
        message: "Import completed",
        created,
        updated,
        errors,
        createdCategories,
        updatedCategories,
      });
    } catch (error) {
      console.error("Category import error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  },
};
