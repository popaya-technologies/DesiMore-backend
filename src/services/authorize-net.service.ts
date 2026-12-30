import * as AuthorizeNet from "authorizenet";
import { ApiError } from "../utils/api-error";
import { AppDataSource } from "../data-source";
import {
  Payment,
  PaymentMethod,
  PaymentStatus,
  PendingRefund,
} from "../entities/payment.entity";
import { EntityManager } from "typeorm";
import { Order, OrderStatus } from "../entities/order.entity";
import { OrderItem } from "../entities/order-item.entity";
import { OrderHistory } from "../entities/cancelled-order.entity";
import { CouponUsage } from "../entities/coupon-usage.entity";
import { User } from "../entities/user.entity";
import { returnItemsToCart } from "./cart.service";
import { returnGiftVoucher, retakeGiftVoucher } from "./gift-voucher.service";
import { releaseInventory } from "./inventory.service";
import { roundMoney } from "./product-pricing.service";
import { escapeHtml, sendEmail } from "../utils/email";
import { isSentOut, loadOrderStatuses } from "./order-status-flow.service";

const ApiContracts = AuthorizeNet.APIContracts;
const ApiControllers = AuthorizeNet.APIControllers;
const SDKConstants = AuthorizeNet.Constants;

// Gateway error for a charge that cannot be credited, usually because it has not
// settled yet (settlement runs once a day).
const NOT_SETTLED = "54";
// A refund that was interrupted, e.g. by a restart, can be resolved after this.
const REFUND_INTERRUPTED_MS = 5 * 60 * 1000;

type Actor = Partial<
  Pick<OrderHistory, "createdBy" | "createdByName" | "createdByAccountType">
>;
type RefundOutcome = {
  result: "accepted" | "rejected" | "unclear";
  code?: string;
  reason?: string;
};

// The gateway's own message, for a request it did not turn into a transaction. Its
// format errors quote the value that was sent, so card details are taken out.
const gatewayMessage = (response: any) => {
  const message = response?.getMessages()?.getMessage()?.[0];
  return {
    code: message?.getCode() as string | undefined,
    text: String(message?.getText() ?? "")
      .replace(/\bvalue\s[\s\S]*?\sis invalid/gi, "value is invalid")
      .replace(/\d{12,}/g, "[removed]"),
  };
};

const money = (amount: number) => `$${Number(amount).toFixed(2)}`;

const paymentRepository = AppDataSource.getRepository(Payment);
const orderRepository = AppDataSource.getRepository(Order);

export class AuthorizeNetService {
  // The SDK never calls back when the connection fails, so stop waiting ourselves.
  static refundTimeoutMs = 45_000;
  // Shorter than the storefront proxy's 30 seconds, so the customer still gets our
  // answer with the order ID.
  static paymentTimeoutMs = 25_000;

  private static getEnvironment() {
    return process.env.AUTHORIZE_ENVIRONMENT === "production"
      ? SDKConstants.endpoint.production
      : SDKConstants.endpoint.sandbox;
  }

  private static createMerchantAuthentication() {
    const merchantAuthenticationType =
      new ApiContracts.MerchantAuthenticationType();
    merchantAuthenticationType.setName(process.env.AUTHORIZE_API_LOGIN_ID!);
    merchantAuthenticationType.setTransactionKey(
      process.env.AUTHORIZE_TRANSACTION_KEY!,
    );
    return merchantAuthenticationType;
  }

  static async createTransaction(
    orderId: string,
    paymentData: {
      cardNumber: string;
      expirationDate: string;
      cardCode: string;
      amount: number;
      // Cart the order was created from; gets its items back when declined.
      cartId?: string;
    },
  ): Promise<Payment> {
    try {
      const order = await orderRepository.findOne({
        where: { id: orderId },
        relations: ["user"],
      });

      if (!order) {
        throw new Error("Order not found");
      }

      // Ensure amount is a valid number
      const amount =
        typeof paymentData.amount === "string"
          ? parseFloat(paymentData.amount)
          : paymentData.amount;

      if (isNaN(amount) || amount < 0) {
        throw new ApiError(400, "Payment amount is invalid");
      }

      // Serialize payment attempts and retain PROCESSING on ambiguous gateway errors.
      const payment = await AppDataSource.transaction(async (manager) => {
        const locked = await manager
          .getRepository(Order)
          .findOne({
            where: { id: orderId },
            lock: { mode: "pessimistic_write" },
          });
        if (
          !locked ||
          [OrderStatus.CANCELLED, OrderStatus.REFUNDED].includes(locked.status)
        )
          throw new ApiError(400, "Order cannot be paid");
        if (
          [PaymentStatus.PROCESSING, PaymentStatus.COMPLETED].includes(
            locked.paymentStatus,
          )
        )
          throw new ApiError(409, "Payment already processing or completed");
        const repo = manager.getRepository(Payment);
        const existing = await repo.findOneBy({ orderId });
        if (existing && existing.status !== PaymentStatus.FAILED)
          throw new ApiError(409, "Payment cannot be retried");
        await retakeGiftVoucher(manager, locked);
        const record =
          existing ||
          repo.create({
            orderId,
            currency: "USD",
            paymentMethod: PaymentMethod.CREDIT_CARD,
          });
        record.amount = Number(locked.total);
        record.failureMessage = null;
        // Nothing to charge when a coupon or gift voucher covers the whole order.
        const free = record.amount === 0;
        record.status = free
          ? PaymentStatus.COMPLETED
          : PaymentStatus.PROCESSING;
        locked.paymentStatus = record.status;
        if (free) locked.status = OrderStatus.CONFIRMED;
        await manager.getRepository(Order).save(locked);
        return repo.save(record);
      });
      if (payment.status === PaymentStatus.COMPLETED) return payment;

      // Create credit card object
      const creditCard = new ApiContracts.CreditCardType();
      creditCard.setCardNumber(paymentData.cardNumber.replace(/\s/g, ""));
      creditCard.setExpirationDate(paymentData.expirationDate);
      creditCard.setCardCode(paymentData.cardCode);

      // Create payment type
      const paymentType = new ApiContracts.PaymentType();
      paymentType.setCreditCard(creditCard);

      // Create order details
      const orderDetails = new ApiContracts.OrderType();
      orderDetails.setInvoiceNumber(order.orderNumber);
      orderDetails.setDescription(`Payment for order ${order.orderNumber}`);

      // Create transaction request
      const transactionRequestType = new ApiContracts.TransactionRequestType();
      transactionRequestType.setTransactionType(
        ApiContracts.TransactionTypeEnum.AUTHCAPTURETRANSACTION,
      );
      transactionRequestType.setPayment(paymentType);
      transactionRequestType.setAmount(Number(payment.amount));
      transactionRequestType.setOrder(orderDetails);

      // Customer information
      const customer = new ApiContracts.CustomerDataType();
      customer.setEmail(order.user.email);
      transactionRequestType.setCustomer(customer);

      // Billing address
      const billingAddress = new ApiContracts.CustomerAddressType();
      billingAddress.setFirstName(order.billingAddress.firstName);
      billingAddress.setLastName(order.billingAddress.lastName);
      billingAddress.setAddress(order.billingAddress.address);
      billingAddress.setCity(order.billingAddress.city);
      billingAddress.setState(order.billingAddress.state);
      billingAddress.setZip(order.billingAddress.zipCode);
      billingAddress.setCountry(order.billingAddress.country);
      transactionRequestType.setBillTo(billingAddress);

      // Shipping address
      const shippingAddress = new ApiContracts.CustomerAddressType();
      shippingAddress.setFirstName(order.shippingAddress.firstName);
      shippingAddress.setLastName(order.shippingAddress.lastName);
      shippingAddress.setAddress(order.shippingAddress.address);
      shippingAddress.setCity(order.shippingAddress.city);
      shippingAddress.setState(order.shippingAddress.state);
      shippingAddress.setZip(order.shippingAddress.zipCode);
      shippingAddress.setCountry(order.shippingAddress.country);
      transactionRequestType.setShipTo(shippingAddress);

      // Create API request
      const createRequest = new ApiContracts.CreateTransactionRequest();
      createRequest.setMerchantAuthentication(
        AuthorizeNetService.createMerchantAuthentication(),
      );
      createRequest.setTransactionRequest(transactionRequestType);

      // Execute transaction
      const controller = new ApiControllers.CreateTransactionController(
        createRequest.getJSON(),
      );
      controller.setEnvironment(AuthorizeNetService.getEnvironment());

      let timer: NodeJS.Timeout;
      let timedOut = false;
      try {
        return await new Promise<Payment>((resolve, reject) => {
          // The card may have been charged, so the payment stays PROCESSING.
          timer = setTimeout(() => {
            timedOut = true;
            reject(new Error("No answer from the payment gateway in time"));
          }, AuthorizeNetService.paymentTimeoutMs);
          controller.execute(() => {
            const apiResponse = controller.getResponse();
            const response = new ApiContracts.CreateTransactionResponse(
              apiResponse,
            );

            // Update payment with response, also when it arrives after the time limit
            AuthorizeNetService.handleTransactionResponse(
              payment.id,
              response,
              paymentData.cartId,
            )
              .then((updatedPayment) => resolve(updatedPayment))
              .catch((error) => {
                if (timedOut)
                  console.error("Late payment answer not recorded:", orderId, error);
                reject(error);
              });
          });
        });
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      console.error("Authorize.net transaction error:", error);
      throw error;
    }
  }

  private static async handleTransactionResponse(
    paymentId: string,
    response: any,
    cartId?: string,
  ) {
    return AppDataSource.transaction(async (manager) => {
      const payment = await manager
        .getRepository(Payment)
        .findOneBy({ id: paymentId });
      if (!payment) throw new Error("Payment not found");
      const transaction = response.getTransactionResponse();
      const code = transaction?.getResponseCode();
      const message = gatewayMessage(response);
      // The gateway refused the request itself, e.g. a card number it cannot read, so
      // nothing was charged. E00001 is a fault at the gateway, which does not say that.
      const refused =
        !code &&
        response.getMessages()?.getResultCode() === "Error" &&
        !!message.code &&
        message.code !== "E00001";
      if (code !== "1")
        console.error(
          "Payment not approved:",
          payment.orderId,
          `response code ${code ?? "none"}, ${message.code}: ${message.text}`,
        );
      // Held-for-review or malformed responses require reconciliation, not an automatic retry.
      if (!refused && !["1", "2", "3"].includes(code))
        throw new Error("Gateway outcome requires reconciliation");
      // A refusal can quote the card number, so only its cleaned message is kept.
      payment.authorizeNetResponse = refused ? message : response;
      if (code !== "1") {
        payment.status = PaymentStatus.FAILED;
        payment.failureMessage =
          (refused
            ? message.text
            : transaction.getErrors()?.getError()?.[0]?.getErrorText()) ||
          "Payment failed";
        await AuthorizeNetService.undoDeclinedOrder(manager, payment, cartId);
      } else {
        const order = await manager
          .getRepository(Order)
          .findOne({
            where: { id: payment.orderId },
            lock: { mode: "pessimistic_write" },
          });
        if (!order) throw new Error("Order not found");
        payment.status = PaymentStatus.COMPLETED;
        payment.transactionId = transaction.getTransId();
        payment.authCode = transaction.getAuthCode();
        payment.paymentDetails = {
          lastFour: transaction.getAccountNumber(),
          cardType: transaction.getAccountType(),
        };
        order.transactionId = payment.transactionId;
        order.paymentStatus = payment.status;
        // Staff cancelled it while the answer was missing: its stock is gone, so it
        // stays cancelled and the charge has to be refunded.
        if (order.status === OrderStatus.CANCELLED) {
          console.error("Card charged for a cancelled order:", order.id);
          const history = manager.getRepository(OrderHistory);
          await history.save(
            history.create({
              orderId: order.id,
              previousStatus: order.status,
              status: order.status,
              comment: `The card was charged ${money(payment.amount)} after this order was cancelled. Refund this payment.`,
              createdByName: "System",
            }),
          );
        } else order.status = OrderStatus.CONFIRMED;
        await manager.getRepository(Order).save(order);
      }
      return manager.getRepository(Payment).save(payment);
    });
  }

  // A declined card places no order: stock, gift voucher and coupon are released
  // and the items go back to the cart. The order stays as a cancelled record with
  // payment status "failed", which only staff see in their lists.
  private static async undoDeclinedOrder(
    manager: EntityManager,
    payment: Payment,
    cartId?: string,
  ) {
    const orders = manager.getRepository(Order);
    const { userId } = await orders.findOneByOrFail({ id: payment.orderId });
    // Same lock order as checkout: user, then order, products and voucher.
    await manager.getRepository(User).findOneOrFail({
      where: { id: userId },
      lock: { mode: "pessimistic_write" },
    });
    const order = await orders
      .createQueryBuilder("order")
      .addSelect("order.inventoryReservations")
      .where("order.id = :id", { id: payment.orderId })
      .setLock("pessimistic_write")
      .getOne();
    const previousStatus = order.status;
    await releaseInventory(manager, order.inventoryReservations || []);
    await returnGiftVoucher(manager, order);
    await manager.getRepository(CouponUsage).delete({ orderId: order.id });
    order.inventoryReservations = [];
    order.status = OrderStatus.CANCELLED;
    order.paymentStatus = PaymentStatus.FAILED;
    await orders.save(order);
    const history = manager.getRepository(OrderHistory);
    await history.save(
      history.create({
        orderId: order.id,
        previousStatus,
        status: order.status,
        comment: "Card declined: " + payment.failureMessage,
        createdByName: "System",
      }),
    );
    await returnItemsToCart(
      manager,
      userId,
      await manager.getRepository(OrderItem).findBy({ orderId: order.id }),
      cartId,
    );
  }

  static async refundTransaction(
    paymentId: string,
    amount: number,
    actor: Actor = {},
  ) {
    const payment = await AuthorizeNetService.reserveRefund(paymentId, amount);
    let outcome: RefundOutcome;
    try {
      outcome = await AuthorizeNetService.sendRefund(payment);
      // A charge that has not settled cannot be refunded, only voided as a whole.
      // The gateway refuses to void a settled charge, so trying it is safe.
      if (outcome.result === "rejected" && outcome.code === NOT_SETTLED) {
        if (roundMoney(amount) < Number(payment.amount))
          outcome.reason =
            "This charge cannot be partly refunded yet. Charges usually settle within a day: try again tomorrow, or refund the full amount to cancel it now.";
        else {
          payment.pendingRefund.type = "void";
          await paymentRepository.update(paymentId, {
            pendingRefund: payment.pendingRefund,
          });
          const voided = await AuthorizeNetService.sendRefund(payment);
          if (voided.result !== "rejected") outcome = voided;
        }
      }
    } catch (error) {
      // Thrown while preparing a request, so that request was never sent.
      await AuthorizeNetService.clearRefund(payment);
      throw error;
    }

    if (outcome.result === "rejected") {
      console.error("Refund rejected:", paymentId, outcome.reason);
      await AuthorizeNetService.clearRefund(payment);
      throw new ApiError(400, outcome.reason);
    }
    if (outcome.result === "unclear") {
      await AuthorizeNetService.markRefundUnclear(payment, actor);
      throw new ApiError(
        502,
        "It is not clear whether this refund went through. Check it in Authorize.net before trying again.",
      );
    }
    try {
      return await AuthorizeNetService.recordRefund(payment, actor);
    } catch (error) {
      console.error("Refund was sent but not recorded:", paymentId, error);
      throw new ApiError(
        500,
        "The money was refunded, but the order could not be updated. Do not refund it again.",
      );
    }
  }

  // Staff checked a refund without a clear answer at the gateway: record it when
  // it went through, otherwise allow a new one.
  static async resolveRefund(
    paymentId: string,
    sent: boolean,
    actor: Actor = {},
  ) {
    const payment = await paymentRepository.findOneBy({ id: paymentId });
    if (!payment) throw new ApiError(404, "Payment not found");
    const pending = payment.pendingRefund;
    if (!pending) throw new ApiError(409, "There is no refund to check");
    if (
      !pending.unclear &&
      Date.now() - Date.parse(pending.startedAt) < REFUND_INTERRUPTED_MS
    )
      throw new ApiError(409, "This refund is still being processed");
    if (sent) return AuthorizeNetService.recordRefund(payment, actor);

    return AppDataSource.transaction(async (manager) => {
      const { order, current } = await AuthorizeNetService.lockRefund(
        manager,
        payment,
      );
      current.pendingRefund = null;
      await AuthorizeNetService.addRefundHistory(
        manager,
        order,
        order.status,
        `Refund of ${money(pending.amount)} was checked and did not go through`,
        actor,
      );
      return {
        payment: await manager.getRepository(Payment).save(current),
        notification: "not_requested" as const,
      };
    });
  }

  // Marks the refund on the payment before any money is sent, so a second request
  // at the same time, or after an unclear answer, is stopped.
  private static async reserveRefund(
    paymentId: string,
    amount: number,
  ) {
    const found = await paymentRepository.findOneBy({ id: paymentId });
    if (!found) throw new ApiError(404, "Payment not found");
    return AppDataSource.transaction(async (manager) => {
      const order = await manager.getRepository(Order).findOneOrFail({
        where: { id: found.orderId },
        lock: { mode: "pessimistic_write" },
      });
      const payment = await manager
        .getRepository(Payment)
        .findOneByOrFail({ id: paymentId });
      if (!payment.transactionId)
        throw new ApiError(400, "This payment has no card charge to refund");
      // The gateway answers with ID 0 in Test Mode, where it saves no charge.
      if (payment.transactionId === "0")
        throw new ApiError(
          400,
          "This was a test payment, so there is nothing to refund",
        );
      if (payment.status !== PaymentStatus.COMPLETED)
        throw new ApiError(400, "Only a completed payment can be refunded");
      if (payment.pendingRefund)
        throw new ApiError(
          409,
          `A refund of ${money(payment.pendingRefund.amount)} is in progress or was not confirmed. Check it in Authorize.net before sending another.`,
        );
      const remaining = roundMoney(
        Number(payment.amount) - Number(payment.refundedAmount),
      );
      const refundAmount = roundMoney(amount);
      if (refundAmount <= 0 || refundAmount > remaining)
        throw new ApiError(
          400,
          `The refund must be between 0.01 and ${remaining.toFixed(2)}`,
        );
      payment.pendingRefund = {
        amount: refundAmount,
        type: "refund",
        startedAt: new Date().toISOString(),
      };
      return manager.getRepository(Payment).save(payment);
    });
  }

  // Nothing was sent or the gateway refused, so another refund may be tried.
  private static clearRefund(payment: Payment) {
    return AppDataSource.transaction(async (manager) => {
      const { current } = await AuthorizeNetService.lockRefund(manager, payment);
      current.pendingRefund = null;
      await manager.getRepository(Payment).save(current);
    });
  }

  // Sends the payment's pending refund or void.
  private static async sendRefund(payment: Payment): Promise<RefundOutcome> {
    const { amount, type } = payment.pendingRefund;
    const transactionRequestType = new ApiContracts.TransactionRequestType();
    transactionRequestType.setRefTransId(payment.transactionId);
    if (type === "void") {
      transactionRequestType.setTransactionType(
        ApiContracts.TransactionTypeEnum.VOIDTRANSACTION,
      );
    } else {
      // The gateway needs the card's last four digits; the expiry date is masked.
      const creditCard = new ApiContracts.CreditCardType();
      creditCard.setCardNumber(payment.paymentDetails?.lastFour?.slice(-4));
      creditCard.setExpirationDate("XXXX");
      const paymentType = new ApiContracts.PaymentType();
      paymentType.setCreditCard(creditCard);
      transactionRequestType.setTransactionType(
        ApiContracts.TransactionTypeEnum.REFUNDTRANSACTION,
      );
      transactionRequestType.setAmount(amount);
      transactionRequestType.setPayment(paymentType);
    }

    const createRequest = new ApiContracts.CreateTransactionRequest();
    createRequest.setMerchantAuthentication(
      AuthorizeNetService.createMerchantAuthentication(),
    );
    createRequest.setTransactionRequest(transactionRequestType);

    const controller = new ApiControllers.CreateTransactionController(
      createRequest.getJSON(),
    );
    controller.setEnvironment(AuthorizeNetService.getEnvironment());

    let timer: NodeJS.Timeout;
    try {
      return await new Promise<RefundOutcome>((resolve) => {
        timer = setTimeout(
          () => resolve({ result: "unclear" }),
          AuthorizeNetService.refundTimeoutMs,
        );
        controller.execute(() =>
          resolve(AuthorizeNetService.readRefundOutcome(controller.getResponse())),
        );
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private static readRefundOutcome(response: any): RefundOutcome {
    const transaction = response?.transactionResponse;
    const responseCode = String(transaction?.responseCode);
    if (responseCode === "1") return { result: "accepted" };
    const error = transaction?.errors?.[0];
    const message = response?.messages?.message?.[0];
    // E00001 is a fault at the gateway itself, which does not say what was done.
    const refused =
      ["2", "3"].includes(responseCode) ||
      (response?.messages?.resultCode === "Error" &&
        responseCode !== "4" &&
        message?.code !== "E00001");
    if (!refused) return { result: "unclear" };
    return {
      result: "rejected",
      code: error?.errorCode && String(error.errorCode),
      reason:
        error?.errorText ||
        message?.text ||
        "The payment gateway did not accept the refund",
    };
  }

  // Locks the order and reads the payment again, making sure this refund is still
  // the pending one, so it is recorded or cleared only once.
  private static async lockRefund(manager: EntityManager, payment: Payment) {
    const order = await manager
      .getRepository(Order)
      .createQueryBuilder("order")
      .addSelect("order.inventoryReservations")
      .where("order.id = :id", { id: payment.orderId })
      .setLock("pessimistic_write")
      .getOne();
    const current = await manager
      .getRepository(Payment)
      .findOneByOrFail({ id: payment.id });
    if (current.pendingRefund?.startedAt !== payment.pendingRefund.startedAt)
      throw new ApiError(409, "This refund was already handled");
    return { order, current };
  }

  private static addRefundHistory(
    manager: EntityManager,
    order: Order,
    previousStatus: string,
    comment: string,
    actor: Actor,
  ) {
    const history = manager.getRepository(OrderHistory);
    return history.save(
      history.create({
        orderId: order.id,
        previousStatus,
        status: order.status,
        comment,
        ...actor,
      }),
    );
  }

  private static async markRefundUnclear(payment: Payment, actor: Actor) {
    try {
      await AppDataSource.transaction(async (manager) => {
        const { order, current } = await AuthorizeNetService.lockRefund(
          manager,
          payment,
        );
        current.pendingRefund = { ...current.pendingRefund, unclear: true };
        await manager.getRepository(Payment).save(current);
        await AuthorizeNetService.addRefundHistory(
          manager,
          order,
          order.status,
          `Refund of ${money(current.pendingRefund.amount)} was not confirmed by the payment gateway`,
          actor,
        );
      });
    } catch (error) {
      // The refund stays pending, so it still cannot be sent twice.
      console.error("Unclear refund could not be marked:", payment.id, error);
    }
  }

  // A partial refund only adds to refundedAmount. A full refund returns the gift
  // voucher amount and, unless the order was sent out, cancels it and returns its
  // stock.
  private static async recordRefund(payment: Payment, actor: Actor) {
    const { amount, type } = payment.pendingRefund;
    const saved = await AppDataSource.transaction(async (manager) => {
      const { order, current } = await AuthorizeNetService.lockRefund(
        manager,
        payment,
      );
      const previousStatus = order.status;
      current.pendingRefund = null;
      current.refundedAmount = roundMoney(
        Number(current.refundedAmount) + amount,
      );
      if (current.refundedAmount >= Number(current.amount)) {
        current.status = PaymentStatus.REFUNDED;
        await returnGiftVoucher(manager, order);
        if (!isSentOut(order.status, await loadOrderStatuses(manager))) {
          await releaseInventory(manager, order.inventoryReservations || []);
          order.inventoryReservations = [];
          order.status = OrderStatus.CANCELLED;
        }
        order.paymentStatus = PaymentStatus.REFUNDED;
        await manager.getRepository(Order).save(order);
      }
      const refundText =
        type === "void"
          ? `Card payment of ${money(amount)} cancelled before it settled`
          : `Refunded ${money(amount)} to the card (${money(current.refundedAmount)} of ${money(current.amount)} in total)`;
      const history = await AuthorizeNetService.addRefundHistory(
        manager,
        order,
        previousStatus,
        refundText,
        actor,
      );
      return {
        payment: await manager.getRepository(Payment).save(current),
        order,
        history,
      };
    });
    return {
      payment: saved.payment,
      notification: await AuthorizeNetService.notifyRefund(
        saved.order,
        saved.history,
        amount,
        type,
      ),
    };
  }

  // The refund is already done, so a failed email never fails the request.
  private static async notifyRefund(
    order: Order,
    history: OrderHistory,
    amount: number,
    type: PendingRefund["type"],
  ): Promise<"sent" | "failed"> {
    try {
      const to = order.shippingAddress?.email;
      if (!to) throw new Error("Order has no customer email address");
      await sendEmail({
        to,
        subject: `Refund for order ${order.orderNumber}`,
        html:
          (type === "void"
            ? `<p>The card payment of <strong>${money(amount)}</strong> for your order <strong>${escapeHtml(order.orderNumber)}</strong> has been cancelled. If your bank shows it as pending, it will disappear within a few days.</p>`
            : `<p>We have refunded <strong>${money(amount)}</strong> to your card for your order <strong>${escapeHtml(order.orderNumber)}</strong>. It can take a few business days to appear on your statement.</p>`),
      });
      await AppDataSource.getRepository(OrderHistory).update(history.id, {
        customerNotified: true,
      });
      return "sent";
    } catch (error) {
      console.error("Refund notification error:", error);
      return "failed";
    }
  }

  static async getTransactionDetails(transactionId: string) {
    try {
      const getRequest = new ApiContracts.GetTransactionDetailsRequest();
      getRequest.setMerchantAuthentication(
        AuthorizeNetService.createMerchantAuthentication(),
      );
      getRequest.setTransId(transactionId);

      const controller = new ApiControllers.GetTransactionDetailsController(
        getRequest.getJSON(),
      );
      controller.setEnvironment(AuthorizeNetService.getEnvironment());

      return new Promise((resolve, reject) => {
        controller.execute(() => {
          const apiResponse = controller.getResponse();
          const response = new ApiContracts.GetTransactionDetailsResponse(
            apiResponse,
          );
          resolve(response);
        });
      });
    } catch (error) {
      console.error("Get transaction details error:", error);
      throw error;
    }
  }
}
