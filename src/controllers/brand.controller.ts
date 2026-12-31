import { Request, Response } from "express";
import { AppDataSource } from "../data-source";
import { Brand } from "../entities/brand.entity";
import { CreateBrandDto, UpdateBrandDto } from "../dto/brand.dto";
import { isUUID, validate } from "class-validator";
import { Product } from "../entities/product.entity";
import { seoKeywordFromTitle } from "../services/product.service";
import { ILike } from "typeorm";
import { validationMessage } from "../utils/api-error";

const brandRepository = AppDataSource.getRepository(Brand);

const DUPLICATE_NAME = "Brand name already exists";

// Spaces at the ends removed and runs of spaces squeezed into one.
const tidyName = (value: unknown) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim() : value;

// Names are unique ignoring capitals: "Patanjali" = "patanjali".
const isNameTaken = async (name: string, exceptId?: string) => {
  const query = brandRepository
    .createQueryBuilder("brand")
    .where("LOWER(brand.name) = LOWER(:name)", { name });
  if (exceptId) query.andWhere("brand.id != :exceptId", { exceptId });
  return (await query.getCount()) > 0;
};

// A duplicate that slips past the checks (two saves at once) answers 409, not 500.
const isUniqueViolation = (error: any) =>
  error?.code === "23505" || error?.driverError?.code === "23505";

// An empty SEO keyword is made from the brand name: "Eris & Co" -> "eris-co",
// then "eris-co-2" and so on when it is already used.
const generateKeyword = async (name: string, brandId?: string) => {
  const base = seoKeywordFromTitle(name).slice(0, 240).replace(/-+$/, "");
  let keyword = base;
  for (let suffix = 2; ; suffix++) {
    const taken = await brandRepository.findOne({ where: { keyword } });
    if (!taken || taken.id === brandId) return keyword;
    keyword = `${base}-${suffix}`;
  }
};
// "" and spaces become null, so validation skips them.
const clearBlankKeyword = (data: CreateBrandDto | UpdateBrandDto) => {
  if (typeof data.keyword === "string" && !data.keyword.trim()) data.keyword = null;
};

export const BrandController = {
  createBrand: async (req: Request, res: Response) => {
    try {
      const brandData = new CreateBrandDto();

      Object.assign(brandData, req.body);
      brandData.name = tidyName(brandData.name) as string;
      clearBlankKeyword(brandData);

      const errors = await validate(brandData);

      if (errors.length > 0) {
        res.status(400).json({ message: validationMessage(errors), errors });
        return;
      }

      if (await isNameTaken(brandData.name)) {
        res.status(409).json({
          message: DUPLICATE_NAME,
        });
        return;
      }

      brandData.keyword ??= await generateKeyword(brandData.name);

      const existingKeyword = await brandRepository.findOne({
        where: {
          keyword: brandData.keyword,
        },
      });

      if (existingKeyword) {
        res.status(409).json({
          message: "SEO keyword already exists",
        });
        return;
      }

      const brand = brandRepository.create({
        name: brandData.name.trim(),
        description: brandData.description?.trim() || null,
        image: brandData.image || null,
        sortOrder: brandData.sortOrder,
        keyword: brandData.keyword,
      });

      await brandRepository.save(brand);

      res.status(201).json(brand);
    } catch (error) {
      if (isUniqueViolation(error)) {
        res.status(409).json({ message: "Brand name or SEO keyword already exists" });
        return;
      }
      console.error(error);

      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  getBrands: async (req: Request, res: Response) => {
    try {
      const q = typeof req.query.search === "string" ? req.query.search.trim() : "";
      const page = Math.max(parseInt(String(req.query.page ?? "1"), 10) || 1, 1);
      const limit = Math.max(parseInt(String(req.query.limit ?? "10"), 10) || 10, 1);
      const [brands, total] = await brandRepository.findAndCount({
        where: q ? { name: ILike(`%${q}%`) } : undefined,
        order: {
          sortOrder: "ASC",
          createdAt: "DESC",
        },
        skip: (page - 1) * limit,
        take: limit,
      });

      res.status(200).json({ data: brands, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
      console.error(error);

      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  getBrandById: async (req: Request, res: Response) => {
    try {
      // A malformed id is "not found", not a database error.
      if (!isUUID(req.params.id)) {
        res.status(404).json({ message: "Brand not found" });
        return;
      }
      const brand = await brandRepository.findOne({
        where: {
          id: req.params.id,
        },
      });

      if (!brand) {
        res.status(404).json({
          message: "Brand not found",
        });
        return;
      }

      res.status(200).json(brand);
    } catch (error) {
      console.error(error);

      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  updateBrand: async (req: Request, res: Response) => {
    try {
      if (!isUUID(req.params.id)) {
        res.status(404).json({ message: "Brand not found" });
        return;
      }
      const brand = await brandRepository.findOne({
        where: {
          id: req.params.id,
        },
      });

      if (!brand) {
        res.status(404).json({
          message: "Brand not found",
        });
        return;
      }

      const updateData = new UpdateBrandDto();

      Object.assign(updateData, req.body);
      if (updateData.name !== undefined) updateData.name = tidyName(updateData.name) as string;
      clearBlankKeyword(updateData);

      const errors = await validate(updateData);

      if (errors.length > 0) {
        res.status(400).json({ message: validationMessage(errors), errors });
        return;
      }

      if (updateData.name !== undefined) {
        if (await isNameTaken(updateData.name, brand.id)) {
          res.status(409).json({
            message: DUPLICATE_NAME,
          });
          return;
        }

        brand.name = updateData.name;
      }

      if (updateData.description !== undefined) {
        brand.description = updateData.description.trim() || null;
      }

      if (updateData.image !== undefined) {
        brand.image = updateData.image || null;
      }

      if (updateData.sortOrder !== undefined) {
        brand.sortOrder = updateData.sortOrder;
      }

      if (updateData.keyword === null)
        updateData.keyword =
          brand.keyword || (await generateKeyword(brand.name, brand.id));

      if (updateData.keyword !== undefined) {
        const existingKeyword = await brandRepository.findOne({
          where: {
            keyword: updateData.keyword,
          },
        });

        if (existingKeyword && existingKeyword.id !== brand.id) {
          res.status(409).json({
            message: "SEO keyword already exists",
          });
          return;
        }

        brand.keyword = updateData.keyword;
      }

      await brandRepository.save(brand);

      res.status(200).json(brand);
    } catch (error) {
      if (isUniqueViolation(error)) {
        res.status(409).json({ message: "Brand name or SEO keyword already exists" });
        return;
      }
      console.error(error);

      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  deleteBrand: async (req: Request, res: Response) => {
    try {
      if (!isUUID(req.params.id)) {
        res.status(404).json({ message: "Brand not found" });
        return;
      }
      const brand = await brandRepository.findOne({
        where: {
          id: req.params.id,
        },
      });

      if (!brand) {
        res.status(404).json({
          message: "Brand not found",
        });
        return;
      }

      // Products would silently lose their brand, so a brand in use is kept.
      const productCount = await AppDataSource.getRepository(Product).count({
        where: { brand: { id: brand.id } },
      });
      if (productCount > 0) {
        res.status(409).json({
          message: `Cannot delete this brand because ${productCount} ${
            productCount === 1 ? "product uses" : "products use"
          } it`,
        });
        return;
      }

      await brandRepository.remove(brand);

      res.status(204).send();
    } catch (error) {
      console.error(error);

      res.status(500).json({
        message: "Internal server error",
      });
    }
  },
};
