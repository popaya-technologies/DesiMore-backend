const { test, before, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
// Never use the application's configured database for integration tests.
const url = process.env.VOUCHER_TEST_DATABASE_URL;
if (!url || !/^postgres(?:ql)?:\/\/[^/]+\/desimore_voucher_test(?:\?.*)?$/.test(url))
  throw new Error("Set VOUCHER_TEST_DATABASE_URL to an isolated desimore_voucher_test database");
process.env.DATABASE_URL = url;
process.env.DB_SSL = "false";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "voucher-test-only";
const SDK = require("authorizenet");
const originalController = SDK.APIControllers.CreateTransactionController;
let responseCode, sent;
// Answers for the next refund or void requests; "none" never calls back.
let answers = [];
const mail = require("../src/utils/email");
const originalMail = mail.sendEmail;
let mails = [], failMail = false;
mail.sendEmail = async (options) => {
  if (failMail) throw new Error("mail down");
  mails.push(options);
};
// No request ever reaches the payment gateway.
SDK.APIControllers.CreateTransactionController = class {
  constructor(json) {
    sent.push(json.createTransactionRequest.transactionRequest);
  }
  setEnvironment() {}
  execute(done) {
    this.answer = answers.shift();
    if (this.answer === "none") return;
    if (this.answer?.wait) return void this.answer.wait.then(done);
    done();
  }
  getResponse() {
    if (this.answer && !this.answer.wait) return this.answer;
    return {
      transactionResponse: {
        responseCode, authCode: "TEST", transId: "T" + sent.length,
        accountNumber: "XXXX1111", accountType: "Visa",
        errors: responseCode === "1" ? undefined : [{ errorCode: "2", errorText: "Declined" }],
      },
      messages: { resultCode: "Ok", message: [{ code: "I00001", text: "Successful." }] },
    };
  }
};
const { AppDataSource: db } = require("../src/data-source");
const { User } = require("../src/entities/user.entity");
const { Product } = require("../src/entities/product.entity");
const { Category } = require("../src/entities/category.entity");
const { Cart } = require("../src/entities/cart.entity");
const { CartItem } = require("../src/entities/cart-item.entity");
const { Coupon } = require("../src/entities/coupon.entity");
const { GiftVoucher } = require("../src/entities/gift_voucher.entity");
const { Order } = require("../src/entities/order.entity");
const { StockStatus } = require("../src/entities/stock-status.entity");
const { OrderStatus } = require("../src/entities/order-status.entity");
const { AddVoucherReturnAndRefundTracking1793232000000 } = require("../src/migrations/1793232000000-AddVoucherReturnAndRefundTracking");
const { AddPendingRefund1793318400000 } = require("../src/migrations/1793318400000-AddPendingRefund");
const { AddOrderShippingMethod1793577600000 } = require("../src/migrations/1793577600000-AddOrderShippingMethod");
const { Payment } = require("../src/entities/payment.entity");
const { OrderHistory } = require("../src/entities/cancelled-order.entity");
const { AuthorizeNetService } = require("../src/services/authorize-net.service");
const { storeCookie } = require("./helpers/session");
const api = request(require("../src/app").default);

const address = { firstName: "Test", lastName: "Buyer", email: "test@example.com", phone: "+14155552671",
  address: "1 Main St", city: "Boston", state: "MA", country: "US", zipCode: "02101" };
const card = { cardNumber: "4111111111111111", expirationDate: "12/29", cardCode: "123" };
let admin, customer, customerId, product, category, voucher;

const post = (path, body, cookie = customer) => api.post(path).set("Cookie", cookie).send(body);
const fillCart = async (quantity = 1) => {
  await api.delete("/api/cart").set("Cookie", customer);
  const added = await post("/api/cart/items", { productId: product.id, quantity });
  assert.ok(added.status < 300, JSON.stringify(added.body));
};
const checkout = (extra) => post("/api/payments/process", { ...card, shippingAddress: address, paymentMethod: "credit_card", ...extra });
const retry = (orderId) => post("/api/payments/process", { ...card, orderId });
const myOrders = async () => (await api.get("/api/orders?limit=100").set("Cookie", customer)).body.orders.map((o) => o.id);
const refund = (payment, amount) => post("/api/payments/refund/" + payment.id, { amount }, admin);
const resolve = (payment, sent, cookie = admin) => post(`/api/payments/refund/${payment.id}/resolve`, { sent }, cookie);
const getPayment = ({ id }) => db.getRepository(Payment).findOneBy({ id });
const getOrder = (id) => db.getRepository(Order).findOneBy({ id });
const comments = async (orderId) => (await db.getRepository(OrderHistory).find({ where: { orderId }, order: { createdAt: "ASC" } })).map((h) => h.comment);
const unsettled = { transactionResponse: { responseCode: "3", errors: [{ errorCode: "54", errorText: "Not eligible for credit" }] }, messages: { resultCode: "Error", message: [{ code: "E00027", text: "Unsuccessful." }] } };
const setStatus = (id, status) => api.put(`/api/orders/${id}/status`).set("Cookie", admin).send({ status });
const setPayment = (id, paymentStatus) => api.put(`/api/orders/${id}/payment-status`).set("Cookie", admin).send({ paymentStatus });
const balance = async () => {
  const { amount, isActive } = await db.getRepository(GiftVoucher).findOneBy({ id: voucher.id });
  return [Number(amount), isActive];
};
const stock = async () => Number((await db.getRepository(Product).findOneBy({ id: product.id })).quantity);
const setVoucher = (values) => db.getRepository(GiftVoucher).update(voucher.id, values);

before(async () => {
  sent = [];
  await db.initialize();
  await db.dropDatabase();
  await db.synchronize();
  for (const [role, index] of [["su", 1], ["customer", 2]]) {
    const user = db.getRepository(User).create({ firstname: "Voucher", lastname: "Test", username: "voucher" + index,
      email: `voucher${index}@example.com`, phone: "555000100" + index, userRole: role });
    user.setPassword("voucher-test-password");
    await db.getRepository(User).save(user);
    const cookie = await storeCookie(user);
    if (role === "su") admin = cookie; else { customer = cookie; customerId = user.id; }
  }
  const statuses = db.getRepository(OrderStatus);
  // The last one is sorted after Delivered, as an admin might add it.
  for (const [index, code] of ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled", "refunded", "ready-for-pickup"].entries())
    await statuses.save(statuses.create({ name: code, code, sortOrder: index + 1, isActive: true, isDefault: code === "pending" }));
  category = await db.getRepository(Category).save(db.getRepository(Category).create({ name: "Spices", slug: "spices" }));
  const stockStatus = await db.getRepository(StockStatus).save(db.getRepository(StockStatus).create({ name: "In Stock" }));
  product = await db.getRepository(Product).save(db.getRepository(Product).create({
    title: "Rice", summary: "Rice", model: "R1", metaTitle: "Rice", price: 50, quantity: "20", inStock: true, isActive: true,
    subtractStock: true, requiresShipping: false, minimumQuantity: 1, images: [], stockStatusId: stockStatus.id, categories: [category] }));
});
beforeEach(async () => {
  responseCode = "1";
  sent = [];
  answers = [];
  mails = [];
  failMail = false;
  AuthorizeNetService.refundTimeoutMs = 2000;
  AuthorizeNetService.paymentTimeoutMs = 2000;
  await db.getRepository(Product).update(product.id, { quantity: "20" });
  await db.getRepository(GiftVoucher).clear();
  voucher = await db.getRepository(GiftVoucher).save(db.getRepository(GiftVoucher).create({ code: "GIFT", fromName: "A",
    fromEmail: "a@example.com", toName: "B", toEmail: "b@example.com", amount: 30, isActive: true }));
  await fillCart();
});
after(async () => {
  SDK.APIControllers.CreateTransactionController = originalController;
  mail.sendEmail = originalMail;
  if (db.isInitialized) await db.destroy();
});

test("migration adds the columns and marks only orders whose voucher was already returned", async () => {
  const paid = await checkout({ giftVoucherCode: "GIFT" });
  const repo = db.getRepository(Order);
  const original = await repo.findOneBy({ id: paid.body.orderId });
  const copy = (orderNumber, status, paymentStatus) => {
    const { id, ...row } = original;
    return repo.save(repo.create({ ...row, orderNumber, status, paymentStatus }));
  };
  const cancelled = await copy("OLD-1", "cancelled", "cancelled");
  const refunded = await copy("OLD-2", "cancelled", "refunded");
  const runner = db.createQueryRunner();
  const migration = new AddVoucherReturnAndRefundTracking1793232000000();
  await migration.down(runner);
  await migration.up(runner);
  await runner.release();
  const flag = async ({ id }) => (await repo.findOneBy({ id })).giftVoucherReturned;
  assert.deepEqual([await flag(cancelled), await flag(refunded), await flag(original)], [true, false, false]);
  const changes = await db.driver.createSchemaBuilder().log();
  assert.deepEqual(changes.upQueries.map((q) => q.query).filter((q) => /giftVoucherReturned|refundedAmount/.test(q)), []);
});
test("an order fully covered by a voucher completes without a charge", async () => {
  await setVoucher({ amount: 50 });
  const { status, body } = await checkout({ giftVoucherCode: "gift" });
  assert.equal(status, 200, JSON.stringify(body));
  assert.deepEqual([body.success, body.order.status, body.order.paymentStatus, Number(body.order.total)], [true, "confirmed", "completed", 0]);
  assert.equal(sent.length, 0);
  assert.deepEqual(await balance(), [0, false]);
  assert.equal((await retry(body.orderId)).status, 409);
  // The customer cannot undo a completed order, but staff can.
  assert.equal((await post(`/api/orders/${body.orderId}/cancel`, {})).status, 400);
  assert.equal((await setStatus(body.orderId, "cancelled")).status, 200);
  assert.deepEqual(await balance(), [50, true]);
  assert.equal(await stock(), 20);
});
test("a declined card places no order and leaves cart, stock, voucher and coupon as they were", async () => {
  const coupons = db.getRepository(Coupon);
  await coupons.save(coupons.create({ name: "Once", code: "ONCE", type: "Percentage", discount: 10, usesPerCustomer: 1,
    dateStart: "2000-01-01", dateEnd: "2099-12-31", categoryIds: [], productIds: [], isActive: true }));
  await fillCart(2);
  const codes = { giftVoucherCode: "GIFT", couponCode: "ONCE" };
  const cart = async () => (await api.get("/api/cart").set("Cookie", customer)).body;
  const cartBefore = await cart();
  const ordersBefore = await myOrders();
  responseCode = "2";
  for (let attempt = 0; attempt < 2; attempt++) {
    const declined = await checkout(codes);
    assert.equal(declined.status, 400, JSON.stringify(declined.body));
    assert.deepEqual(Object.keys(declined.body).sort(), ["message", "success"]);
    assert.equal(declined.headers["x-order-id"], undefined);
    assert.deepEqual([await balance(), await stock()], [[30, true], 20]);
    const { items, total, itemsCount } = await cart();
    assert.deepEqual(items.map((i) => [i.productId, i.quantity, i.price]), [[product.id, 2, cartBefore.items[0].price]]);
    assert.deepEqual([Number(total), itemsCount], [100, 2]);
  }
  // The customer sees no order; staff see a cancelled record with the reason.
  assert.deepEqual(await myOrders(), ordersBefore);
  const [record] = await db.getRepository(Order).find({ order: { createdAt: "DESC" }, take: 1 });
  assert.deepEqual([record.status, record.paymentStatus], ["cancelled", "failed"]);
  const detail = await api.get("/api/orders/admin/" + record.id).set("Cookie", admin);
  assert.equal(detail.body.history[0].comment, "Card declined: Declined");
  assert.equal((await retry(record.id)).status, 400);
  assert.equal((await setStatus(record.id, "cancelled")).status, 409);
  assert.deepEqual([await balance(), await stock()], [[30, true], 20]);
  responseCode = "1";
  const paid = await checkout(codes);
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  assert.equal(Number(sent.at(-1).amount), 60);
  assert.deepEqual([await balance(), await stock(), (await cart()).items], [[0, false], 18, []]);
  assert.equal((await myOrders()).length, ordersBefore.length + 1);
});
test("declined Buy Now goes back to the Buy Now cart, not the regular one", async () => {
  await api.delete("/api/cart").set("Cookie", customer);
  const buyNow = await post("/api/cart/buy-now", { productId: product.id, quantity: 3 });
  assert.equal(buyNow.status, 200, JSON.stringify(buyNow.body));
  responseCode = "2";
  assert.equal((await checkout({ cartId: buyNow.body.id })).status, 400);
  const items = async (type) => (await api.get("/api/cart?type=" + type).set("Cookie", customer)).body.items.map((i) => i.quantity);
  assert.deepEqual([await items("buy-now"), await items("regular")], [[3], []]);
});
test("two checkouts of the same cart at once charge only once", async () => {
  const results = await Promise.all([checkout(), checkout()]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  assert.equal(sent.length, 1);
});
test("a card that cannot be valid is rejected before an order is created", async () => {
  const before = [await db.getRepository(Order).count(), await stock()];
  const now = new Date();
  const year = String(now.getUTCFullYear() - 1).slice(2);
  for (const [bad, message] of [
    [{ cardNumber: "4111111111111111111" }, "Invalid card number"],
    [{ cardNumber: "4111111111111112" }, "Invalid card number"],
    [{ cardNumber: 4111111111111111 }, "Invalid card number"],
    [{ expirationDate: "12/" + year }, "This card has expired"],
    [{ expirationDate: "13/40" }, "Invalid expiration date (MM/YY)"],
    [{ cardCode: "1" }, "Invalid CVV"],
  ]) {
    const result = await checkout(bad);
    assert.deepEqual([result.status, result.body.message, result.body.orderId], [400, message, undefined]);
  }
  assert.equal(sent.length, 0);
  assert.deepEqual([await db.getRepository(Order).count(), await stock()], before);
  assert.equal((await api.get("/api/cart").set("Cookie", customer)).body.items.length, 1);
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  responseCode = "1";
  assert.equal((await checkout({ expirationDate: month + "/" + String(now.getUTCFullYear()).slice(2) })).status, 200);
});
test("a request the gateway refuses is a declined card, and card details are not kept", async () => {
  const text = "The 'AnetApi/xml/v1/schema/AnetApiSchema.xsd:cardNumber' element is invalid - The value &#39;4111111111111111&#39; is invalid according to its datatype 'String'";
  for (const extra of [{}, { transactionResponse: { SupplementalDataQualificationIndicator: 0 } }]) {
    const before = [await stock(), await balance()];
    answers = [{ ...extra, messages: { resultCode: "Error", message: [{ code: "E00003", text }] } }];
    const result = await checkout({ giftVoucherCode: "GIFT" });
    assert.equal(result.status, 400, JSON.stringify(result.body));
    assert.equal(result.body.orderId, undefined);
    assert.deepEqual([await stock(), await balance()], before);
    assert.equal((await api.get("/api/cart").set("Cookie", customer)).body.items.length, 1);
    const [payment] = await db.getRepository(Payment).find({ order: { createdAt: "DESC" }, take: 1 });
    assert.equal(payment.status, "failed");
    assert.match(payment.failureMessage, /cardNumber' element is invalid - The value is invalid/);
    assert.doesNotMatch(JSON.stringify([payment, await comments(payment.orderId)]), /4111/);
    const order = await getOrder(payment.orderId);
    assert.deepEqual([order.status, order.paymentStatus], ["cancelled", "failed"]);
  }
});
test("a fault at the gateway stays unconfirmed", async () => {
  answers = [{ messages: { resultCode: "Error", message: [{ code: "E00001", text: "An error occurred" }] } }];
  const result = await checkout();
  assert.equal(result.status, 502);
  assert.equal((await getOrder(result.body.orderId)).paymentStatus, "processing");
});
test("checkout stops waiting for the gateway, and a late answer is still recorded", async () => {
  AuthorizeNetService.paymentTimeoutMs = 100;
  answers = ["none"];
  const lost = await checkout();
  assert.equal(lost.status, 502);
  assert.equal((await getOrder(lost.body.orderId)).paymentStatus, "processing");
  assert.equal((await retry(lost.body.orderId)).status, 409);
  assert.equal(sent.length, 1);
  for (const [code, expected] of [["1", ["confirmed", "completed"]], ["2", ["cancelled", "failed"]]]) {
    await fillCart();
    responseCode = code;
    let release;
    answers = [{ wait: new Promise((done) => { release = done; }) }];
    const late = await checkout();
    assert.equal(late.status, 502);
    assert.equal((await getOrder(late.body.orderId)).paymentStatus, "processing");
    release();
    let order;
    for (let i = 0; i < 100; i++) {
      order = await getOrder(late.body.orderId);
      if (order.paymentStatus !== "processing") break;
      await new Promise((done) => setTimeout(done, 20));
    }
    assert.deepEqual([order.status, order.paymentStatus], expected);
  }
});
test("an unclear gateway answer keeps the voucher on the order", async () => {
  responseCode = "4";
  const result = await checkout({ giftVoucherCode: "GIFT" });
  assert.equal(result.status, 502);
  assert.deepEqual(await balance(), [0, false]);
  // The cart stays empty and the order visible, so the customer does not pay twice.
  assert.deepEqual((await api.get("/api/cart").set("Cookie", customer)).body.items, []);
  assert.ok((await myOrders()).includes(result.body.orderId));
  assert.equal((await retry(result.body.orderId)).status, 409);
  assert.equal((await setStatus(result.body.orderId, "cancelled")).status, 400);
  assert.deepEqual(await balance(), [0, false]);
});
test("cancelling returns the voucher but keeps one an admin disabled", async () => {
  await setVoucher({ amount: 80 });
  const order = await post("/api/orders", { shippingAddress: address, paymentMethod: "credit_card", giftVoucherCode: "GIFT" });
  assert.equal(order.status, 201, JSON.stringify(order.body));
  assert.deepEqual(await balance(), [30, true]);
  await setVoucher({ isActive: false });
  assert.equal((await post(`/api/orders/${order.body.id}/cancel`, {})).status, 200);
  assert.deepEqual(await balance(), [80, false]);
});
test("partial refunds keep the order; the full refund returns voucher and stock once", async () => {
  const { body } = await checkout({ giftVoucherCode: "GIFT" });
  assert.equal(await stock(), 19);
  const order = () => db.getRepository(Order).findOneBy({ id: body.orderId });
  assert.equal((await refund(body.payment, 20.01)).status, 400);
  assert.equal(sent.length, 1);
  const partial = await refund(body.payment, 5);
  assert.equal(partial.status, 200, JSON.stringify(partial.body));
  assert.deepEqual([partial.body.payment.status, Number(partial.body.payment.refundedAmount)], ["completed", 5]);
  assert.deepEqual([sent.at(-1).refTransId, sent.at(-1).payment.creditCard.cardNumber, sent.at(-1).payment.creditCard.expirationDate], ["T1", "1111", "XXXX"]);
  assert.deepEqual([(await order()).status, (await order()).paymentStatus], ["confirmed", "completed"]);
  assert.deepEqual([await balance(), await stock()], [[0, false], 19]);
  const full = await refund(body.payment, 15);
  assert.equal(full.body.payment.status, "refunded");
  assert.deepEqual([(await order()).status, (await order()).paymentStatus], ["cancelled", "refunded"]);
  assert.deepEqual([await balance(), await stock()], [[30, true], 20]);
  assert.equal((await refund(body.payment, 1)).status, 400);
  assert.equal((await setPayment(body.orderId, "refunded")).status, 200);
  assert.deepEqual(await balance(), [30, true]);
});
test("a delivered or shipped order stays so when refunded; the voucher returns but not the stock", async () => {
  const shipped = (await checkout()).body;
  assert.equal((await setStatus(shipped.orderId, "shipped")).status, 200);
  assert.equal((await refund(shipped.payment, 50)).status, 200);
  assert.equal((await getOrder(shipped.orderId)).status, "shipped");
  await db.getRepository(Product).update(product.id, { quantity: "20" });
  await fillCart();
  const { body } = await checkout({ giftVoucherCode: "GIFT" });
  assert.equal((await setStatus(body.orderId, "delivered")).status, 200);
  assert.equal((await refund(body.payment, 20)).status, 200);
  const order = await getOrder(body.orderId);
  assert.deepEqual([order.status, order.paymentStatus], ["delivered", "refunded"]);
  assert.equal((await setStatus(body.orderId, "cancelled")).status, 400);
  assert.deepEqual([await balance(), await stock()], [[30, true], 19]);
});
test("a refund the gateway rejects changes nothing", async () => {
  const { body } = await checkout({ giftVoucherCode: "GIFT" });
  responseCode = "3";
  const result = await refund(body.payment, 20);
  assert.deepEqual([result.status, result.body.message], [400, "Declined"]);
  assert.deepEqual([await balance(), await stock()], [[0, false], 19]);
  assert.equal((await db.getRepository(Order).findOneBy({ id: body.orderId })).status, "confirmed");
});
test("migration adds the pending refund column", async () => {
  const runner = db.createQueryRunner();
  const migration = new AddPendingRefund1793318400000();
  await migration.down(runner);
  await migration.up(runner);
  await runner.release();
  const changes = await db.driver.createSchemaBuilder().log();
  assert.deepEqual(changes.upQueries.map((q) => q.query).filter((q) => /pendingRefund/.test(q)), []);
});
test("each refund is saved in the history with the staff name and emailed", async () => {
  const { body } = await checkout();
  const first = await refund(body.payment, 5);
  assert.deepEqual([first.body.notification, first.body.payment.pendingRefund], ["sent", null]);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, address.email);
  assert.match(mails[0].html, /\$5\.00/);
  failMail = true;
  const second = await refund(body.payment, 45);
  assert.deepEqual([second.status, second.body.notification], [200, "failed"]);
  const history = await db.getRepository(OrderHistory).find({ where: { orderId: body.orderId }, order: { createdAt: "ASC" } });
  assert.deepEqual(history.map((h) => [h.previousStatus, h.status, h.comment, h.createdByName, h.customerNotified]), [
    ["confirmed", "confirmed", "Refunded $5.00 to the card ($5.00 of $50.00 in total)", "Voucher Test", true],
    ["confirmed", "cancelled", "Refunded $45.00 to the card ($50.00 of $50.00 in total)", "Voucher Test", false],
  ]);
});
test("an unsettled charge is voided when refunded in full, and refused when in part", async () => {
  const { body } = await checkout();
  answers = [unsettled];
  const partial = await refund(body.payment, 5);
  assert.equal(partial.status, 400);
  assert.match(partial.body.message, /try again tomorrow/);
  assert.equal((await getPayment(body.payment)).pendingRefund, null);
  // Not voidable either: the refund's own reason is reported.
  answers = [unsettled, unsettled];
  const refused = await refund(body.payment, 50);
  assert.deepEqual([refused.status, refused.body.message], [400, "Not eligible for credit"]);
  assert.equal((await getOrder(body.orderId)).status, "confirmed");
  answers = [unsettled];
  const full = await refund(body.payment, 50);
  assert.equal(full.status, 200, JSON.stringify(full.body));
  assert.deepEqual([sent.at(-1).transactionType, sent.at(-1).refTransId, sent.at(-1).amount, sent.at(-1).payment], ["voidTransaction", "T1", undefined, undefined]);
  assert.deepEqual([full.body.payment.status, (await getOrder(body.orderId)).status, await stock()], ["refunded", "cancelled", 20]);
  assert.deepEqual(await comments(body.orderId), ["Card payment of $50.00 cancelled before it settled"]);
  assert.match(mails.at(-1).html, /has been cancelled/);
});
test("an unclear refund blocks another one until staff say whether it went through", async () => {
  const { body } = await checkout();
  const faults = ["none", undefined, { messages: { resultCode: "Error", message: [{ code: "E00001", text: "Error" }] } }];
  for (const fault of faults) {
    AuthorizeNetService.refundTimeoutMs = 50;
    if (fault) answers = [fault]; else responseCode = "4";
    const unclear = await refund(body.payment, 10);
    assert.equal(unclear.status, 502, JSON.stringify(unclear.body));
    assert.match(unclear.body.message, /not clear/);
    responseCode = "1";
    const requests = sent.length;
    assert.equal((await refund(body.payment, 10)).status, 409);
    assert.equal(sent.length, requests);
    if (fault === faults.at(-1)) break;
    assert.equal((await resolve(body.payment, false)).status, 200);
  }
  assert.equal(mails.length, 0);
  assert.equal(Number((await getPayment(body.payment)).refundedAmount), 0);
  assert.equal((await resolve(body.payment, true, customer)).status, 403);
  assert.equal((await resolve(body.payment, "yes")).status, 400);
  const answersNow = await Promise.all([resolve(body.payment, true), resolve(body.payment, true)]);
  assert.deepEqual(answersNow.map((r) => r.status).sort(), [200, 409]);
  const payment = await getPayment(body.payment);
  assert.deepEqual([Number(payment.refundedAmount), payment.pendingRefund, payment.status], [10, null, "completed"]);
  assert.equal(mails.length, 1);
  assert.equal((await resolve(body.payment, false)).status, 409);
  assert.equal((await refund(body.payment, 40)).status, 200);
});
test("a payment made in the gateway's Test Mode has nothing to refund", async () => {
  const { body } = await checkout();
  await db.getRepository(Payment).update(body.payment.id, { transactionId: "0" });
  const result = await refund(body.payment, 50);
  assert.deepEqual([result.status, result.body.message], [400, "This was a test payment, so there is nothing to refund"]);
  assert.equal(sent.length, 1);
  assert.equal((await getPayment(body.payment)).pendingRefund, null);
});
test("two refunds at once send the money once, and a running one cannot be resolved", async () => {
  const { body } = await checkout();
  let release;
  answers = [{ wait: new Promise((done) => { release = done; }) }];
  const first = refund(body.payment, 10).then((r) => r);
  while (sent.length < 2) await new Promise((done) => setTimeout(done, 10));
  assert.equal((await refund(body.payment, 10)).status, 409);
  assert.equal((await resolve(body.payment, false)).status, 409);
  release();
  assert.equal((await first).status, 200);
  assert.equal(sent.length, 2);
  assert.equal(Number((await getPayment(body.payment)).refundedAmount), 10);
});
test("a rejected request without a transaction and an unknown payment are clear errors", async () => {
  const { body } = await checkout();
  answers = [{ messages: { resultCode: "Error", message: [{ code: "E00007", text: "Authentication failed" }] } }];
  const result = await refund(body.payment, 10);
  assert.deepEqual([result.status, result.body.message], [400, "Authentication failed"]);
  assert.equal((await getPayment(body.payment)).pendingRefund, null);
  assert.equal((await refund({ id: "11111111-1111-4111-8111-111111111111" }, 1)).status, 404);
});
const details = async (id) => (await api.get("/api/orders/admin/" + id).set("Cookie", admin)).body;
test("staff are offered, and can only make, the next steps of a paid order", async () => {
  const { body } = await checkout();
  const id = body.orderId;
  let order = await details(id);
  assert.equal(order.isSentOut, false);
  assert.deepEqual(order.nextStatuses, ["processing", "shipped", "ready-for-pickup", "delivered"]);
  assert.deepEqual([order.payment.id, Number(order.payment.amount), Number(order.payment.refundedAmount), order.payment.pendingRefund, order.payment.authorizeNetResponse],
    [body.payment.id, 50, 0, null, undefined]);
  for (const status of ["pending", "cancelled", "refunded"]) assert.equal((await setStatus(id, status)).status, 400, status);
  assert.equal((await setStatus(id, "shipped")).status, 200);
  order = await details(id);
  assert.deepEqual([order.nextStatuses, order.isSentOut], [["delivered"], true]);
  assert.equal((await setStatus(id, "ready-for-pickup")).status, 400);
  const delivered = await setStatus(id, "delivered");
  assert.deepEqual([delivered.status, delivered.body.status, delivered.body.items.length], [200, "delivered", 1]);
  assert.deepEqual((await details(id)).nextStatuses, []);
  assert.equal((await setStatus(id, "pending")).status, 400);
});
test("a status sorted after Delivered can still be delivered, or refunded with its stock", async () => {
  const first = (await checkout()).body;
  assert.equal((await setStatus(first.orderId, "ready-for-pickup")).status, 200);
  assert.deepEqual((await details(first.orderId)).nextStatuses, ["delivered"]);
  assert.equal((await setStatus(first.orderId, "delivered")).status, 200);
  await fillCart();
  const second = (await checkout()).body;
  await setStatus(second.orderId, "ready-for-pickup");
  const before = await stock();
  assert.equal((await refund(second.payment, 50)).status, 200);
  assert.deepEqual([(await getOrder(second.orderId)).status, await stock()], ["cancelled", before + 1]);
});
test("an unpaid order can only be cancelled, and an unclear payment changes nothing", async () => {
  const { body } = await post("/api/orders", { shippingAddress: address, paymentMethod: "credit_card" });
  assert.deepEqual((await details(body.id)).nextStatuses, ["cancelled"]);
  assert.match((await setStatus(body.id, "shipped")).body.message, /must be paid/);
  // Staff can cancel an unpaid order in processing; a guest order gets that far.
  await db.getRepository(Order).update(body.id, { status: "processing" });
  assert.equal((await post(`/api/orders/${body.id}/cancel`, {})).status, 400);
  assert.equal((await setStatus(body.id, "cancelled")).status, 200);
  assert.equal(await stock(), 20);
  assert.deepEqual((await details(body.id)).nextStatuses, []);
  await fillCart();
  responseCode = "4";
  const unclear = await checkout();
  assert.deepEqual((await details(unclear.body.orderId)).nextStatuses, []);
});
test("a guest order moves forward unpaid; once paid and refunded it can only be cancelled", async () => {
  const { body } = await post("/api/orders", { shippingAddress: address, paymentMethod: "cash" });
  await db.getRepository(Order).update(body.id, { userId: null });
  assert.equal((await setStatus(body.id, "confirmed")).status, 200);
  assert.deepEqual((await details(body.id)).nextStatuses, ["processing", "shipped", "ready-for-pickup", "delivered", "cancelled"]);
  await setPayment(body.id, "completed");
  assert.ok(!(await details(body.id)).nextStatuses.includes("cancelled"));
  await setPayment(body.id, "refunded");
  assert.deepEqual((await details(body.id)).nextStatuses, ["cancelled"]);
  const cancelled = await setStatus(body.id, "cancelled");
  assert.deepEqual([cancelled.status, cancelled.body.paymentStatus], [200, "refunded"]);
  assert.equal(await stock(), 20);
});
test("changing the payment status by hand moves the voucher once each way", async () => {
  const { body } = await checkout({ giftVoucherCode: "GIFT" });
  const result = await setPayment(body.orderId, "refunded");
  assert.deepEqual([result.status, result.body.paymentStatus, result.body.items.length], [200, "refunded", 1]);
  await setPayment(body.orderId, "refunded");
  assert.deepEqual(await balance(), [30, true]);
  await setPayment(body.orderId, "completed");
  assert.deepEqual(await balance(), [0, false]);
  assert.equal((await setPayment("11111111-1111-4111-8111-111111111111", "completed")).status, 404);
});
test("a coupon limited to a category works at checkout and leaves the categories alone", async () => {
  const coupons = db.getRepository(Coupon);
  const coupon = (code, id) => coupons.save(coupons.create({ name: code, code, type: "Percentage", discount: 10,
    dateStart: "2000-01-01", dateEnd: "2099-12-31", categoryIds: [id], productIds: [], isActive: true }));
  await coupon("SPICE10", category.id);
  await coupon("OTHER10", "33333333-3333-4333-8333-333333333333");
  assert.equal((await checkout({ couponCode: "OTHER10" })).status, 400);
  assert.equal(await stock(), 20);
  const { status, body } = await checkout({ couponCode: "SPICE10" });
  assert.equal(status, 200, JSON.stringify(body));
  assert.deepEqual([Number(body.order.discount), Number(body.order.total)], [5, 45]);
  const saved = await db.getRepository(Product).findOne({ where: { id: product.id }, relations: ["categories"] });
  assert.deepEqual(saved.categories.map((c) => c.id), [category.id]);
});
test("the shipping method migration can be reverted and run again", async () => {
  const runner = db.createQueryRunner();
  const columns = async () => (await runner.query(`SELECT column_name FROM information_schema.columns
    WHERE table_name = 'orders' AND column_name IN ('shippingCode', 'shippingMethod') ORDER BY 1`)).map((c) => c.column_name);
  const migration = new AddOrderShippingMethod1793577600000();
  try {
    await migration.down(runner);
    assert.deepEqual(await columns(), []);
    await migration.up(runner);
    assert.deepEqual(await columns(), ["shippingCode", "shippingMethod"]);
    // Nothing left to change means the migration matches the entity.
    const pending = (await db.driver.createSchemaBuilder().log()).upQueries.map((q) => q.query);
    assert.deepEqual(pending.filter((q) => /shipping(Code|Method)/.test(q)), []);
  } finally {
    await runner.release();
  }
});
test("checkout charges the UPS price and saves the chosen method", async (t) => {
  const originalFetch = global.fetch;
  const ups = { up: true, calls: 0 };
  Object.assign(process.env, { UPS_OAuth_Client_ID: "test", UPS_OAuth_Client_Secret: "test", UPS_ACCOUNT_NUMBER: "TEST01",
    UPS_ORIGIN_CITY: "Edison", UPS_ORIGIN_STATE: "NJ", UPS_ORIGIN_ZIP: "08817" });
  // No request reaches UPS.
  global.fetch = async (url) => {
    if (!ups.up) throw new TypeError("fetch failed");
    if (url.endsWith("/oauth/token")) return new Response(JSON.stringify({ access_token: "t", expires_in: "14399" }));
    ups.calls++;
    return new Response(JSON.stringify({ RateResponse: { RatedShipment: [{ Service: { Code: "03" },
      NegotiatedRateCharges: { TotalCharge: { CurrencyCode: "USD", MonetaryValue: "70.26" } } }] } }));
  };
  t.mock.method(console, "error", () => {});
  const weigh = (weight) => db.getRepository(Product).update(product.id, { requiresShipping: true, weight, weightClass: "pound" });
  t.after(async () => {
    global.fetch = originalFetch;
    await db.getRepository(Product).update(product.id, { requiresShipping: false, weight: null });
  });
  await weigh(30);
  const before = (await myOrders()).length;
  assert.equal((await checkout()).status, 400);
  assert.equal((await checkout({ shippingCode: "ups.01" })).status, 400);
  assert.equal((await checkout({ shippingCode: "ups.03", shippingAddress: { ...address, country: "CA" } })).status, 400);
  const { status, body } = await checkout({ shippingCode: "ups.03" });
  assert.equal(status, 200, JSON.stringify(body));
  const saved = await getOrder(body.orderId);
  assert.deepEqual([saved.shippingCode, saved.shippingMethod, Number(saved.shipping), Number(saved.total)],
    ["ups.03", "UPS Ground", 70.26, 120.26]);
  assert.equal(Number(sent.at(-1).amount), 120.26);
  const detail = await api.get("/api/orders/admin/" + body.orderId).set("Cookie", admin);
  assert.equal(detail.body.shippingMethod, "UPS Ground");
  assert.equal(ups.calls, 1);
  assert.equal(await stock(), 19);

  // UPS is down: no order, no charge and no stock taken. Free shipping still works.
  ups.up = false;
  await weigh(31);
  await fillCart();
  const charges = sent.length;
  assert.equal((await checkout({ shippingCode: "ups.03" })).status, 503);
  assert.deepEqual([(await myOrders()).length, sent.length, await stock()], [before + 1, charges, 19]);
  const coupons = db.getRepository(Coupon);
  await coupons.save(coupons.create({ name: "SHIPFREE", code: "SHIPFREE", type: "Percentage", discount: 10, freeShipping: true,
    dateStart: "2000-01-01", dateEnd: "2099-12-31", categoryIds: [], productIds: [], isActive: true }));
  const free = await checkout({ shippingCode: "ups.03", couponCode: "SHIPFREE" });
  assert.equal(free.status, 200, JSON.stringify(free.body));
  const freeOrder = await getOrder(free.body.orderId);
  assert.deepEqual([freeOrder.shippingMethod, Number(freeOrder.shipping)], ["UPS Ground", 0]);
});
