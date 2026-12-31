import { Request, Response } from "express";
import { AppDataSource } from "../data-source";
import { GiftVoucher } from "../entities/gift_voucher.entity";
import {
  CreateGiftVoucherDto,
  UpdateGiftVoucherDto,
  ApplyGiftVoucherDto,
} from "../dto/gift_voucher.dto";
import { validate } from "class-validator";
import { plainToInstance } from "class-transformer";
import { ApiError, respondError, validationMessage } from "../utils/api-error";
import { CartType } from "../entities/cart.entity";
import { loadCart } from "../services/cart.service";
import { calculateCoupon } from "../services/coupon.service";
import { calculateGiftVoucher } from "../services/gift-voucher.service";

const giftVoucherRepository = AppDataSource.getRepository(GiftVoucher);

// Codes are matched ignoring case at checkout, so they must be unique the same way.
const isCodeTaken = async (code: string, excludeId?: string) => {
  const query = giftVoucherRepository
    .createQueryBuilder("row")
    .where("LOWER(TRIM(row.code)) = LOWER(TRIM(:code))", { code });
  if (excludeId) query.andWhere("row.id != :excludeId", { excludeId });
  return query.getExists();
};
const CODE_TAKEN_MESSAGE = "A gift voucher with this code already exists";

export const GiftVoucherController = {
  applyGiftVoucher: async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(ApplyGiftVoucherDto, req.body);
      const errors = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
        validationError: { target: false, value: false },
      });
      if (errors.length) throw new ApiError(400, "Invalid gift voucher data", errors);

      const result = await AppDataSource.transaction(async (manager) => {
        const cart = await loadCart(
          manager,
          req.user.id,
          dto.cartType === "buy-now" ? CartType.BUY_NOW : CartType.REGULAR,
          false,
        );
        const coupon = dto.couponCode
          ? await calculateCoupon(manager, dto.couponCode, cart, req.user.id)
          : null;
        return calculateGiftVoucher(manager, dto.code, cart, coupon?.discount || 0);
      });

      res.json({
        message: "Success: Your gift voucher has been applied!",
        ...result,
      });
    } catch (error) {
      respondError(res, error);
    }
  },

  // Create Gift Voucher
  createGiftVoucher: async (req: Request, res: Response): Promise<void> => {
    try {
      const giftVoucherData = new CreateGiftVoucherDto();

      Object.assign(giftVoucherData, req.body);

      const errors = await validate(giftVoucherData);

      if (errors.length > 0) {
        res.status(400).json({ message: validationMessage(errors), errors });
        return;
      }

      if (await isCodeTaken(giftVoucherData.code)) {
        res.status(409).json({ message: CODE_TAKEN_MESSAGE });
        return;
      }

      const giftVoucher = giftVoucherRepository.create({
        code: giftVoucherData.code.trim(),
        fromName: giftVoucherData.fromName.trim(),
        fromEmail: giftVoucherData.fromEmail.trim(),
        toName: giftVoucherData.toName.trim(),
        toEmail: giftVoucherData.toEmail.trim(),
        theme: giftVoucherData.theme?.trim() || null,
        message: giftVoucherData.message?.trim() || null,
        amount: giftVoucherData.amount ?? 0,
        isActive: giftVoucherData.isActive ?? true,
      });

      await giftVoucherRepository.save(giftVoucher);

      res.status(201).json(giftVoucher);
    } catch (error) {
      console.error(error);

      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  // Get Gift Vouchers
  getGiftVouchers: async (req: Request, res: Response): Promise<void> => {
    try {
      const { search, page = "1", limit = "10" } = req.query;

      const currentPage = Math.max(parseInt(page as string, 10) || 1, 1);

      const take = Math.max(parseInt(limit as string, 10) || 10, 1);

      const skip = (currentPage - 1) * take;

      const query = giftVoucherRepository.createQueryBuilder("giftVoucher");

      if (search && String(search).trim()) {
        const searchValue = `%${String(search).trim()}%`;

        query.andWhere(
          `(
            giftVoucher.code ILIKE :search
            OR giftVoucher.fromName ILIKE :search
            OR giftVoucher.toName ILIKE :search
            OR giftVoucher.fromEmail ILIKE :search
            OR giftVoucher.toEmail ILIKE :search
            OR giftVoucher.theme ILIKE :search
          )`,
          {
            search: searchValue,
          },
        );
      }

      query.orderBy("giftVoucher.createdAt", "DESC");

      const [giftVouchers, total] = await query
        .skip(skip)
        .take(take)
        .getManyAndCount();

      res.status(200).json({
        data: giftVouchers,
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

  // Get Gift Voucher By ID
  getGiftVoucherById: async (req: Request, res: Response): Promise<void> => {
    try {
      const giftVoucher = await giftVoucherRepository.findOne({
        where: {
          id: req.params.id,
        },
      });

      if (!giftVoucher) {
        res.status(404).json({
          message: "Gift voucher not found",
        });

        return;
      }

      res.status(200).json(giftVoucher);
    } catch (error) {
      console.error(error);

      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  // Update Gift Voucher
  updateGiftVoucher: async (req: Request, res: Response): Promise<void> => {
    try {
      const giftVoucher = await giftVoucherRepository.findOne({
        where: {
          id: req.params.id,
        },
      });

      if (!giftVoucher) {
        res.status(404).json({
          message: "Gift voucher not found",
        });

        return;
      }

      const updateData = new UpdateGiftVoucherDto();

      Object.assign(updateData, req.body);

      const errors = await validate(updateData);

      if (errors.length > 0) {
        res.status(400).json({ message: validationMessage(errors), errors });
        return;
      }

      if (updateData.code !== undefined) {
        if (
          updateData.code.trim() !== giftVoucher.code &&
          (await isCodeTaken(updateData.code, giftVoucher.id))
        ) {
          res.status(409).json({ message: CODE_TAKEN_MESSAGE });
          return;
        }
        giftVoucher.code = updateData.code.trim();
      }

      if (updateData.fromName !== undefined) {
        giftVoucher.fromName = updateData.fromName.trim();
      }

      if (updateData.fromEmail !== undefined) {
        giftVoucher.fromEmail = updateData.fromEmail.trim();
      }

      if (updateData.toName !== undefined) {
        giftVoucher.toName = updateData.toName.trim();
      }

      if (updateData.toEmail !== undefined) {
        giftVoucher.toEmail = updateData.toEmail.trim();
      }

      if (updateData.theme !== undefined) {
        giftVoucher.theme = updateData.theme.trim() || null;
      }

      if (updateData.message !== undefined) {
        giftVoucher.message = updateData.message.trim() || null;
      }

      if (updateData.amount !== undefined) {
        giftVoucher.amount = updateData.amount;
      }

      if (updateData.isActive !== undefined) {
        giftVoucher.isActive = updateData.isActive;
      }

      await giftVoucherRepository.save(giftVoucher);

      res.status(200).json(giftVoucher);
    } catch (error) {
      console.error(error);

      res.status(500).json({
        message: "Internal server error",
      });
    }
  },

  // Delete Gift Voucher
  deleteGiftVoucher: async (req: Request, res: Response): Promise<void> => {
    try {
      const giftVoucher = await giftVoucherRepository.findOne({
        where: {
          id: req.params.id,
        },
      });

      if (!giftVoucher) {
        res.status(404).json({
          message: "Gift voucher not found",
        });

        return;
      }

      await giftVoucherRepository.remove(giftVoucher);

      res.status(204).send();
    } catch (error) {
      console.error(error);

      res.status(500).json({
        message: "Internal server error",
      });
    }
  },
};
