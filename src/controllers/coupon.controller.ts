import { Request, Response } from "express";
import { AppDataSource } from "../data-source";
import { Coupon } from "../entities/coupon.entity";
import {
  CreateCouponDto,
  UpdateCouponDto,
} from "../dto/coupon.dto";
import { validate } from "class-validator";
import { plainToInstance } from "class-transformer";
import { ApplyCouponDto } from "../dto/coupon.dto";
import { ApiError, respondError, validationMessage } from "../utils/api-error";
import { CartType } from "../entities/cart.entity";
import { loadCart } from "../services/cart.service";
import { calculateCoupon } from "../services/coupon.service";

const couponRepository = AppDataSource.getRepository(Coupon);

// Codes are matched ignoring case at checkout, so they must be unique the same way.
const isCodeTaken = async (code: string, excludeId?: string) => {
  const query = couponRepository
    .createQueryBuilder("row")
    .where("LOWER(TRIM(row.code)) = LOWER(TRIM(:code))", { code });
  if (excludeId) query.andWhere("row.id != :excludeId", { excludeId });
  return query.getExists();
};
const CODE_TAKEN_MESSAGE = "A coupon with this code already exists";

export const CouponController = {
  createCoupon: async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    try {
      const couponData = new CreateCouponDto();

      Object.assign(couponData, req.body);

      const errors = await validate(couponData);

      if (errors.length > 0) {
        res.status(400).json({ message: validationMessage(errors), errors });
        return;
      }

      if (await isCodeTaken(couponData.code)) {
        res.status(409).json({ message: CODE_TAKEN_MESSAGE });
        return;
      }

      const coupon = couponRepository.create({
        name: couponData.name.trim(),
        code: couponData.code.trim(),
        type: couponData.type?.trim() || "Percentage",
        discount: couponData.discount ?? 0,
        totalAmount: couponData.totalAmount ?? 0,
        customerLogin: couponData.customerLogin ?? false,
        freeShipping: couponData.freeShipping ?? false,
        productIds: couponData.productIds ?? [],
        categoryIds: couponData.categoryIds ?? [],
        dateStart: couponData.dateStart,
        dateEnd: couponData.dateEnd,
        usesPerCoupon: couponData.usesPerCoupon ?? 1,
        usesPerCustomer: couponData.usesPerCustomer ?? 1,
        isActive: couponData.isActive ?? true,
      });

      await couponRepository.save(coupon);

      res.status(201).json(coupon);
    } catch (error) {
      console.error(error);

      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  getCoupons: async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    try {
      const {
        search,
        date,
        startDate,
        endDate,
        page = "1",
        limit = "10",
      } = req.query;

      const filterDate = typeof date === "string" ? date.trim() : "";
      const filterStartDate = typeof startDate === "string" ? startDate.trim() : "";
      const filterEndDate = typeof endDate === "string" ? endDate.trim() : "";
      const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

      if (filterDate && !isDate(filterDate)) {
        res.status(400).json({ message: "date must use YYYY-MM-DD format" });
        return;
      }
      if (filterStartDate && !isDate(filterStartDate)) {
        res.status(400).json({ message: "startDate must use YYYY-MM-DD format" });
        return;
      }
      if (filterEndDate && !isDate(filterEndDate)) {
        res.status(400).json({ message: "endDate must use YYYY-MM-DD format" });
        return;
      }
      if (filterDate && (filterStartDate || filterEndDate)) {
        res.status(400).json({ message: "Use date or startDate/endDate" });
        return;
      }
      if (filterStartDate && filterEndDate && filterStartDate > filterEndDate) {
        res.status(400).json({ message: "endDate must not precede startDate" });
        return;
      }

      const currentPage = Math.max(
        parseInt(page as string, 10) || 1,
        1,
      );

      const take = Math.max(
        parseInt(limit as string, 10) || 10,
        1,
      );

      const skip = (currentPage - 1) * take;

      const query =
        couponRepository.createQueryBuilder("coupon");

      if (search && String(search).trim()) {
        const searchValue = `%${String(search).trim()}%`;

        query.andWhere(
          `(
            coupon.name ILIKE :search
            OR coupon.code ILIKE :search
          )`,
          {
            search: searchValue,
          },
        );
      }

      const rangeStart = filterDate || filterStartDate;
      const rangeEnd = filterDate || filterEndDate;

      if (rangeStart) {
        query.andWhere("coupon.dateEnd >= :rangeStart", { rangeStart });
      }
      if (rangeEnd) {
        query.andWhere("coupon.dateStart <= :rangeEnd", { rangeEnd });
      }

      query
        .orderBy("coupon.createdAt", "DESC");

      const [coupons, total] = await query
        .skip(skip)
        .take(take)
        .getManyAndCount();

      res.status(200).json({
        data: coupons,
        meta: {
          total,
          page: currentPage,
          limit: take,
          totalPages: Math.ceil(total / take),
        },
      });
    } catch (error) {
      console.error(error);

      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  getCouponById: async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    try {
      const coupon = await couponRepository.findOne({
        where: {
          id: req.params.id,
        },
      });

      if (!coupon) {
        res.status(404).json({
          message: "Coupon not found",
        });
        return;
      }

      res.status(200).json(coupon);
    } catch (error) {
      console.error(error);

      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  updateCoupon: async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    try {
      const coupon = await couponRepository.findOne({
        where: {
          id: req.params.id,
        },
      });

      if (!coupon) {
        res.status(404).json({
          message: "Coupon not found",
        });
        return;
      }

      const updateData = new UpdateCouponDto();

      Object.assign(updateData, req.body);

      const errors = await validate(updateData);

      if (errors.length > 0) {
        res.status(400).json({ message: validationMessage(errors), errors });
        return;
      }

      if (updateData.name !== undefined) {
        coupon.name = updateData.name.trim();
      }

      if (updateData.code !== undefined) {
        if (
          updateData.code.trim() !== coupon.code &&
          (await isCodeTaken(updateData.code, coupon.id))
        ) {
          res.status(409).json({ message: CODE_TAKEN_MESSAGE });
          return;
        }
        coupon.code = updateData.code.trim();
      }

      if (updateData.type !== undefined) {
        coupon.type = updateData.type.trim();
      }

      if (updateData.discount !== undefined) {
        coupon.discount = updateData.discount;
      }

      if (updateData.totalAmount !== undefined) {
        coupon.totalAmount = updateData.totalAmount;
      }

      if (updateData.customerLogin !== undefined) {
        coupon.customerLogin = updateData.customerLogin;
      }

      if (updateData.freeShipping !== undefined) {
        coupon.freeShipping = updateData.freeShipping;
      }

      if (updateData.productIds !== undefined) {
        coupon.productIds = updateData.productIds;
      }

      if (updateData.categoryIds !== undefined) {
        coupon.categoryIds = updateData.categoryIds;
      }

      if (updateData.dateStart !== undefined) {
        coupon.dateStart = updateData.dateStart;
      }

      if (updateData.dateEnd !== undefined) {
        coupon.dateEnd = updateData.dateEnd;
      }

      if (updateData.usesPerCoupon !== undefined) {
        coupon.usesPerCoupon =
          updateData.usesPerCoupon;
      }

      if (updateData.usesPerCustomer !== undefined) {
        coupon.usesPerCustomer =
          updateData.usesPerCustomer;
      }

      if (updateData.isActive !== undefined) {
        coupon.isActive = updateData.isActive;
      }

      await couponRepository.save(coupon);

      res.status(200).json(coupon);
    } catch (error) {
      console.error(error);

      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  deleteCoupon: async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    try {
      const coupon = await couponRepository.findOne({
        where: {
          id: req.params.id,
        },
      });

      if (!coupon) {
        res.status(404).json({
          message: "Coupon not found",
        });
        return;
      }

      await couponRepository.remove(coupon);

      res.status(204).send();
    } catch (error) {
      if ((error as any)?.code === "23503") {
        res.status(409).json({
          message: "This coupon has been used on orders and cannot be deleted. Disable it instead.",
        });
        return;
      }
      console.error(error);

      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  applyCoupon: async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(ApplyCouponDto, req.body);
      const errors = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
        validationError: { target: false, value: false },
      });
      if (errors.length) throw new ApiError(400, "Invalid coupon data", errors);

      const result = await AppDataSource.transaction(async (manager) => {
        const cart = await loadCart(
          manager,
          req.user.id,
          dto.cartType === "buy-now" ? CartType.BUY_NOW : CartType.REGULAR,
          false,
        );
        return calculateCoupon(manager, dto.code, cart, req.user.id);
      });
      res.json({ message: "Success: Your coupon discount has been applied!", ...result });
    } catch (error) {
      respondError(res, error);
    }
  },
};
