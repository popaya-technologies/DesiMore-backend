import { Request, Response } from "express";
import { AppDataSource } from "../data-source";
import { ProductReturn } from "../entities/product-return.entity";
import {
  createProductReturn,
  deleteProductReturn,
  getProductReturn,
  getReturnableOrder,
  updateProductReturn,
} from "../services/product-return.service";
import { respondError } from "../utils/api-error";

const productReturnRepository = AppDataSource.getRepository(ProductReturn);

const handle =
  (run: (req: Request) => Promise<unknown>, status = 200) =>
  async (req: Request, res: Response) => {
    try {
      res.status(status).json(await run(req));
    } catch (error) {
      respondError(res, error);
    }
  };

export const ProductReturnController = {
  createProductReturn: handle((req) => createProductReturn(req.body), 201),

  getProductReturns: async (req: Request, res: Response) => {
    try {
      const {
        search,
        returnId,
        orderId,
        customer,
        product,
        date,
        startDate,
        endDate,
        returnStatus,
        page = "1",
        limit = "10",
      } = req.query;

      const currentPage = Math.max(parseInt(page as string, 10) || 1, 1);

      const take = Math.min(
        Math.max(parseInt(limit as string, 10) || 10, 1),
        100,
      );

      const skip = (currentPage - 1) * take;

      const query = productReturnRepository.createQueryBuilder("productReturn");

      if (search && String(search).trim()) {
        const searchValue = `%${String(search).trim()}%`;

        query.andWhere(
          `(
            productReturn.orderId ILIKE :search
            OR "productReturn"."id"::text ILIKE :search
            OR productReturn.customer ILIKE :search
            OR productReturn.product ILIKE :search
            OR productReturn.model ILIKE :search
            OR productReturn.firstName ILIKE :search
            OR productReturn.lastName ILIKE :search
            OR productReturn.email ILIKE :search
          )`,
          { search: searchValue },
        );
      }

      const datePattern = /^\d{4}-\d{2}-\d{2}$/;
      for (const [name, value] of [["date", date], ["startDate", startDate], ["endDate", endDate]] as const) {
        if (value && !datePattern.test(String(value))) {
          res.status(400).json({ message: `${name} must use YYYY-MM-DD format` });
          return;
        }
      }
      if (date && (startDate || endDate)) {
        res.status(400).json({ message: "Use date or startDate/endDate" });
        return;
      }
      if (startDate && endDate && String(startDate) > String(endDate)) {
        res.status(400).json({ message: "endDate must not precede startDate" });
        return;
      }
      if (date) {
        query.andWhere("productReturn.createdAt >= CAST(:date AS date) AND productReturn.createdAt < CAST(:date AS date) + INTERVAL '1 day'", { date });
      } else {
        if (startDate) query.andWhere("productReturn.createdAt >= CAST(:startDate AS date)", { startDate });
        if (endDate) query.andWhere("productReturn.createdAt < CAST(:endDate AS date) + INTERVAL '1 day'", { endDate });
      }

      if (typeof returnStatus === "string" && returnStatus.trim())
        query.andWhere("productReturn.returnStatus = :returnStatus", {
          returnStatus: returnStatus.trim(),
        });

      if (returnId && String(returnId).trim()) {
        query.andWhere("productReturn.id::text ILIKE :returnId", {
          returnId: `%${String(returnId).trim()}%`,
        });
      }

      if (orderId && String(orderId).trim()) {
        query.andWhere("productReturn.orderId ILIKE :orderId", {
          orderId: `%${String(orderId).trim()}%`,
        });
      }

      if (customer && String(customer).trim()) {
        query.andWhere("productReturn.customer ILIKE :customer", {
          customer: `%${String(customer).trim()}%`,
        });
      }

      if (product && String(product).trim()) {
        query.andWhere("productReturn.product ILIKE :product", {
          product: `%${String(product).trim()}%`,
        });
      }

      query.orderBy("productReturn.createdAt", "DESC");

      const [productReturns, total] = await query
        .skip(skip)
        .take(take)
        .getManyAndCount();

      res.status(200).json({
        data: productReturns,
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

  getProductReturnById: handle((req) => getProductReturn(req.params.id)),

  getReturnableOrder: handle((req) => getReturnableOrder(req.params.orderId)),

  updateProductReturn: handle((req) =>
    updateProductReturn(req.params.id, req.body),
  ),

  deleteProductReturn: async (req: Request, res: Response) => {
    try {
      await deleteProductReturn(req.params.id);
      res.status(204).send();
    } catch (error) {
      respondError(res, error);
    }
  },
};
