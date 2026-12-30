import { Request, Response } from "express";
import { createRetailOrder } from "../services/order.service";
import { ApiError, respondError } from "../utils/api-error";
import { isWholesaler } from "../services/product-pricing.service";
import { AppDataSource } from "../data-source";
import { Order, OrderStatus } from "../entities/order.entity";
import { Payment, PaymentStatus } from "../entities/payment.entity";
import { validate } from "class-validator";
import { plainToInstance } from "class-transformer";
import { actorDetails } from "./order.controller";
import { AuthorizeNetService } from "../services/authorize-net.service";
import {
  ProcessPaymentDto,
  RefundPaymentDto,
  ResolveRefundDto,
  CheckoutPaymentDto,
} from "../dto/payment.dto";

const orderRepository = AppDataSource.getRepository(Order);
const paymentRepository = AppDataSource.getRepository(Payment);

export const PaymentController = {
  processPayment: async (req: Request, res: Response): Promise<void> => {
    let orderId: string | undefined = req.body?.orderId;
    try {
      const dto: any = orderId
        ? plainToInstance(ProcessPaymentDto, req.body)
        : plainToInstance(CheckoutPaymentDto, req.body);
      const errors = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
        validationError: { target: false, value: false },
      });
      if (errors.length) {
        // Checkout shows only the message, so name the problem with the card.
        const cardError = errors.find(({ property }) =>
          ["cardNumber", "expirationDate", "cardCode"].includes(property),
        );
        throw new ApiError(
          400,
          Object.values(cardError?.constraints || {})[0] ||
            "Invalid payment data",
          errors,
        );
      }
      let order: Order;
      if (orderId) {
        order = await orderRepository.findOne({
          where: { id: orderId, userId: req.user.id },
        });
        if (!order) throw new ApiError(404, "Order not found");
      } else {
        if (isWholesaler(req.user))
          throw new ApiError(
            403,
            "Retail checkout is not available for wholesale customers",
          );
        // Persist the pending order and reserve stock before contacting the gateway.
        // A declined charge undoes the order; an unknown one is reconciled against
        // this order ID.
        order = await createRetailOrder(req.user.id, dto);
        orderId = order.id;
      }
      if ([OrderStatus.CANCELLED, OrderStatus.REFUNDED].includes(order.status))
        throw new ApiError(400, "Order cannot be paid");
      if (
        [PaymentStatus.COMPLETED, PaymentStatus.PROCESSING].includes(
          order.paymentStatus,
        )
      )
        throw new ApiError(409, "Payment already completed or processing");
      const payment = await AuthorizeNetService.createTransaction(order.id, {
        cardNumber: dto.cardNumber,
        expirationDate: dto.expirationDate,
        cardCode: dto.cardCode,
        amount: Number(order.total),
        cartId: dto.cartId,
      });
      if (payment.status !== PaymentStatus.COMPLETED) {
        // No order ID: there is no order to retry, the next attempt is a checkout.
        res.status(400).json({
          success: false,
          message:
            "Your payment was declined and no order was placed. Your items are still in your cart, so you can try again.",
        });
        return;
      }
      const updated = await orderRepository.findOne({
        where: { id: order.id },
        relations: ["items"],
      });
      res.status(200).json({
        success: true,
        order: updated,
        orderId,
        payment,
        message: "Payment processed successfully",
      });
    } catch (error) {
      if (orderId) res.setHeader("X-Order-Id", orderId);
      if (!(error instanceof ApiError) && orderId) {
        console.error("Payment processing error", error);
        res
          .status(502)
          .json({
            message:
              "Payment could not be confirmed. Check this order before retrying.",
            orderId,
          });
      } else respondError(res, error);
    }
  },

  getPaymentStatus: async (req: Request, res: Response): Promise<void> => {
    try {
      const { orderId } = req.params;
      const userId = req.user.id;

      const payment = await paymentRepository.findOne({
        where: { orderId },
        relations: ["order"],
      });

      if (!payment || payment.order.userId !== userId) {
        res.status(404).json({ message: "Payment not found" });
        return;
      }

      res.status(200).json(payment);
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },

  refundPayment: async (req: Request, res: Response): Promise<void> => {
    try {
      const { paymentId } = req.params;

      // Transform and validate DTO
      const refundDto = plainToInstance(RefundPaymentDto, req.body);
      const errors = await validate(refundDto, {
        whitelist: true,
        forbidUnknownValues: true,
        validationError: { target: false },
      });

      if (errors.length > 0) {
        res.status(400).json({ errors });
        return;
      }

      // Access is enforced on the route (staff with order:update); owning the
      // payment no longer grants refund rights.

      const { payment, notification } =
        await AuthorizeNetService.refundTransaction(
          paymentId,
          refundDto.amount,
          actorDetails(req.user),
        );

      res.status(200).json({
        success: true,
        payment,
        notification,
        message: "Refund processed successfully",
      });
    } catch (error) {
      respondError(res, error);
    }
  },

  // Staff report what the gateway shows for a refund without a clear answer.
  resolveRefund: async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(ResolveRefundDto, req.body);
      const errors = await validate(dto, {
        whitelist: true,
        forbidUnknownValues: true,
        validationError: { target: false },
      });
      if (errors.length > 0) {
        res.status(400).json({ errors });
        return;
      }

      const { payment, notification } = await AuthorizeNetService.resolveRefund(
        req.params.paymentId,
        dto.sent,
        actorDetails(req.user),
      );
      res.status(200).json({
        success: true,
        payment,
        notification,
        message: dto.sent
          ? "Refund recorded"
          : "Refund cleared; it can be sent again",
      });
    } catch (error) {
      respondError(res, error);
    }
  },

  getTransactionDetails: async (req: Request, res: Response): Promise<void> => {
    try {
      const { transactionId } = req.params;

      const transactionDetails =
        await AuthorizeNetService.getTransactionDetails(transactionId);

      res.status(200).json(transactionDetails);
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Internal server error" });
    }
  },
};
