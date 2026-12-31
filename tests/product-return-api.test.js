const { test, before, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
// Never use the application's configured database for integration tests.
const url = process.env.RETURN_TEST_DATABASE_URL;
if (!url || !/^postgres(?:ql)?:\/\/[^/]+\/desimore_return_test(?:\?.*)?$/.test(url))
  throw new Error("Set RETURN_TEST_DATABASE_URL to an isolated desimore_return_test database");
process.env.DATABASE_URL = url;
process.env.DB_SSL = "false";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "return-test-only";
const SDK = require("authorizenet");
const originalController = SDK.APIControllers.CreateTransactionController;
let sent = [];
const approved = { transactionResponse: { responseCode: "1", transId: "R1" }, messages: { resultCode: "Ok" } };
// No request ever reaches the payment gateway, and no email is sent.
SDK.APIControllers.CreateTransactionController = class {
  constructor(json) { sent.push(json.createTransactionRequest.transactionRequest); }
  setEnvironment() {}
  execute(done) { done(); }
  getResponse() { return approved; }
};
const mail = require("../src/utils/email");
const originalMail = mail.sendEmail;
let mails = [];
mail.sendEmail = async (options) => { mails.push(options); };

const { AppDataSource: db } = require("../src/data-source");
const { User } = require("../src/entities/user.entity");
const { Product } = require("../src/entities/product.entity");
const { StockStatus } = require("../src/entities/stock-status.entity");
const { OrderStatus } = require("../src/entities/order-status.entity");
const { Order } = require("../src/entities/order.entity");
const { Payment } = require("../src/entities/payment.entity");
const { OrderHistory } = require("../src/entities/cancelled-order.entity");
const { ProductReturn } = require("../src/entities/product-return.entity");
const { ReturnReason } = require("../src/entities/return-reason.entity");
const { LinkReturnsToOrders1793404800000 } = require("../src/migrations/1793404800000-LinkReturnsToOrders");
const { storeCookie } = require("./helpers/session");
const api = request(require("../src/app").default);

const address = { firstName: "Asha", lastName: "Rao", email: "asha@example.com", phone: "+12015550123",
  address: "1 Main St", city: "Newark", state: "NJ", country: "US", zipCode: "07102" };
let admin, customer, customerId, rice, pan, count = 0;

const call = (method, path, body, cookie = admin) => api[method]("/api/product-returns" + path).set("Cookie", cookie).send(body);
const stock = async ({ id }) => Number((await db.getRepository(Product).findOneBy({ id })).quantity);
const getOrder = (id) => db.getRepository(Order).findOneBy({ id });
const lastComment = async (orderId) => (await db.getRepository(OrderHistory).find({ where: { orderId }, order: { createdAt: "DESC" }, take: 1 }))[0]?.comment;

// 2 rice ($10) + 1 pan ($30) = 50, less $5 discount, plus $5 tax and $10 shipping = $60.
const makeOrder = async ({ card = true, transactionId = "T1", ...values } = {}) => {
  const repo = db.getRepository(Order);
  const line = (product, quantity, price) => ({ productId: product.id, productName: product.title, productImages: [], quantity, price, discountedPrice: null, total: price * quantity, selectedOptions: [] });
  const taken = (product, quantity) => ({ productId: product.id, quantity, wholesale: false, productDeducted: true, optionValueIds: [] });
  const order = await repo.save(repo.create({ orderNumber: "R-" + ++count, userId: customerId, status: "delivered", paymentStatus: "completed",
    subtotal: 50, discount: 5, tax: 5, shipping: 10, total: 60, shippingAddress: address, billingAddress: address, paymentMethod: "credit_card",
    items: [line(rice, 2, 10), line(pan, 1, 30)], inventoryReservations: [taken(rice, 2), taken(pan, 1)], ...values }));
  if (card) {
    const payments = db.getRepository(Payment);
    order.payment = await payments.save(payments.create({ orderId: order.id, amount: order.total, status: "completed", transactionId,
      paymentMethod: "credit_card", paymentDetails: { lastFour: "XXXX1111" } }));
  }
  order.rice = order.items.find((i) => i.productId === rice.id).id;
  order.pan = order.items.find((i) => i.productId === pan.id).id;
  return order;
};
const makeReturn = async (order, items) => {
  const { status, body } = await call("post", "", { orderId: order.id, items, returnStatus: "Pending" });
  assert.equal(status, 201, JSON.stringify(body));
  return body;
};
const all = (order) => [{ orderItemId: order.rice, quantity: 2 }, { orderItemId: order.pan, quantity: 1 }];

before(async () => {
  await db.initialize();
  await db.dropDatabase();
  await db.synchronize();
  for (const [role, index] of [["su", 1], ["customer", 2]]) {
    const user = db.getRepository(User).create({ firstname: "Return", lastname: "Tester", username: "return" + index,
      email: `return${index}@example.com`, phone: "555000200" + index, userRole: role });
    user.setPassword("return-test-password");
    await db.getRepository(User).save(user);
    const cookie = await storeCookie(user);
    if (role === "su") admin = cookie; else { customer = cookie; customerId = user.id; }
  }
  const statuses = db.getRepository(OrderStatus);
  await statuses.save(statuses.create({ name: "Delivered", code: "delivered", isActive: true }));
  const stockStatus = await db.getRepository(StockStatus).save(db.getRepository(StockStatus).create({ name: "In Stock" }));
  const product = (title) => db.getRepository(Product).save(db.getRepository(Product).create({ title, summary: title, model: "M-" + title,
    metaTitle: title, price: 10, quantity: "5", inStock: true, isActive: true, subtractStock: true, requiresShipping: false,
    minimumQuantity: 1, images: [], stockStatusId: stockStatus.id }));
  rice = await product("Rice"); pan = await product("Pan <b>");
});
beforeEach(async () => {
  sent = []; mails = [];
  for (const { id } of [rice, pan]) await db.getRepository(Product).update(id, { quantity: "5" });
});
after(async () => {
  SDK.APIControllers.CreateTransactionController = originalController;
  mail.sendEmail = originalMail;
  if (db.isInitialized) await db.destroy();
});

test("the migration creates what the entities expect and keeps older returns", async () => {
  const repo = db.getRepository(ProductReturn);
  const old = await repo.save(repo.create({ orderId: "OLD", firstName: "A", lastName: "B", email: "a@example.com", product: "Tea", model: "T", quantity: 1, opened: false }));
  const runner = db.createQueryRunner();
  const migration = new LinkReturnsToOrders1793404800000();
  await runner.query('DROP TABLE "product_return_items"');
  await runner.query('ALTER TABLE "product_returns" DROP COLUMN "linkedOrderId"');
  await migration.up(runner);
  await runner.release();
  // The columns of the earlier, automatic returns stay in the table unused.
  const unused = /DROP COLUMN "(state|refundMethod|refundAmount|refundShipping|rejectReason|closedAt|closedByName|restock)"/;
  const changes = await db.driver.createSchemaBuilder().log();
  assert.deepEqual(changes.upQueries.map((q) => q.query).filter((q) => /product_return/.test(q) && !unused.test(q)), []);
  const { body } = await call("get", "/" + old.id);
  assert.deepEqual([body.product, body.linkedOrderId, body.items], ["Tea", null, []]);
  const changed = await call("put", "/" + old.id, { returnStatus: "Complete" });
  assert.deepEqual([changed.status, changed.body.returnStatus], [200, "Complete"]);
  assert.equal((await call("delete", "/" + old.id)).status, 204);
  assert.equal((await call("get", "/" + old.id)).status, 404);
});
test("only staff can use returns, and the removed steps are gone", async () => {
  const order = await makeOrder();
  const row = await makeReturn(order, all(order));
  for (const [method, path] of [["post", ""], ["get", ""], ["get", "/" + row.id], ["get", "/order/" + order.id], ["put", "/" + row.id], ["delete", "/" + row.id]])
    assert.equal((await call(method, path, {}, customer)).status, 403, method + path);
  for (const step of ["complete", "reject", "approve", "receive"])
    assert.equal((await call("post", `/${row.id}/${step}`, {})).status, 404, step);
  assert.notEqual((await call("get", "/mine", undefined, customer)).status, 200);
  assert.equal((await call("post", "/mine", {}, customer)).status, 404);
});
test("a return copies the order's details and checks items and quantities", async () => {
  const order = await makeOrder();
  const row = await makeReturn(order, [{ orderItemId: order.rice, quantity: 1, returnReason: "Faulty", opened: true }]);
  assert.deepEqual([row.orderId, row.linkedOrderId, row.customer, row.email, row.telephone, row.product, row.model, row.quantity, row.opened, row.returnStatus],
    [order.orderNumber, order.id, "Asha Rao", address.email, address.phone, "Rice", "M-Rice", 1, true, "Pending"]);
  const saved = (await call("get", "/" + row.id)).body;
  assert.deepEqual(saved.items.map((i) => [i.productName, i.quantity, i.returnReason, i.opened]), [["Rice", 1, "Faulty", true]]);
  const bad = async (body, message) => {
    const result = await call("post", "", { orderId: order.id, returnStatus: "Pending", ...body });
    assert.equal(result.status, 400, JSON.stringify(result.body));
    assert.match(result.body.message, message);
  };
  const pan = { orderItemId: order.pan, quantity: 1 };
  await bad({ items: [{ ...pan, quantity: 2 }] }, /exceeds the purchased quantity/);
  await bad({ items: [{ ...pan, orderItemId: order.id }] }, /not part of this order/);
  await bad({ items: [] }, /at least one item/);
  await bad({ items: null }, /./);
  await bad({ items: [pan, pan] }, /only once/);
  await bad({ items: [{ ...pan, quantity: 0 }] }, /./);
  await bad({ items: [pan], returnStatus: " " }, /Choose a return status/);
  const { body } = await call("get", "/order/" + order.id);
  assert.deepEqual([body.orderNumber, body.customer.name, body.items.map((i) => i.quantity).sort()], [order.orderNumber, "Asha Rao", [1, 2]]);
  assert.equal((await call("get", "/not-an-id")).status, 400);
  const shipped = await makeOrder({ status: "shipped" });
  assert.equal((await call("post", "", { orderId: shipped.id, items: all(shipped), returnStatus: "Pending" })).status, 400);
  assert.equal((await call("post", "", { orderId: rice.id, items: all(order), returnStatus: "Pending" })).status, 404);
});
test("changing the status changes nothing else", async () => {
  const order = await makeOrder();
  const row = await makeReturn(order, all(order));
  for (const returnStatus of ["Complete", "Rejected", "Pending"]) {
    const { status, body } = await call("put", "/" + row.id, { returnStatus });
    assert.deepEqual([status, body.returnStatus, body.items.length], [200, returnStatus, 2]);
  }
  for (const body of [{}, { returnStatus: null }, { returnStatus: "" }, { returnStatus: "Complete", quantity: 9 }])
    assert.equal((await call("put", "/" + row.id, body)).status, 400, JSON.stringify(body));
  assert.equal((await call("put", "/" + order.id, { returnStatus: "Complete" })).status, 404);
  const saved = await getOrder(order.id);
  const payment = await db.getRepository(Payment).findOneBy({ id: order.payment.id });
  assert.deepEqual([saved.status, saved.paymentStatus, Number(payment.refundedAmount), await stock(rice), await stock(pan), sent.length, mails.length],
    ["delivered", "completed", 0, 5, 5, 0, 0]);
  assert.equal((await call("delete", "/" + row.id)).status, 204);
});
test("the list filters by status and order", async () => {
  const order = await makeOrder();
  const row = await makeReturn(order, all(order));
  await call("put", "/" + row.id, { returnStatus: "Awaiting Products" });
  const ids = async (query) => (await call("get", "?" + query)).body.data.map(({ id }) => id);
  assert.deepEqual(await ids("returnStatus=Awaiting%20Products"), [row.id]);
  assert.deepEqual(await ids("orderId=" + order.orderNumber + "&returnStatus=Pending"), []);
  assert.deepEqual(await ids("search=" + row.id), [row.id]);
});
test("a card charged after its order was cancelled does not bring the order back", async () => {
  const { AuthorizeNetService } = require("../src/services/authorize-net.service");
  const order = await makeOrder({ status: "cancelled", paymentStatus: "failed", transactionId: null, inventoryReservations: [] });
  await db.getRepository(Payment).update(order.payment.id, { status: "processing" });
  await AuthorizeNetService.handleTransactionResponse(order.payment.id, new SDK.APIContracts.CreateTransactionResponse({
    transactionResponse: { responseCode: "1", transId: "L1", accountNumber: "XXXX1111" }, messages: { resultCode: "Ok", message: [{ code: "I00001", text: "ok" }] } }));
  const saved = await getOrder(order.id);
  assert.deepEqual([saved.status, saved.paymentStatus], ["cancelled", "completed"]);
  assert.match(await lastComment(order.id), /charged \$60\.00 after this order was cancelled/);
  assert.equal((await api.post(`/api/payments/refund/${order.payment.id}`).set("Cookie", admin).send({ amount: 60 })).status, 200);
  assert.deepEqual([(await getOrder(order.id)).status, await stock(rice)], ["cancelled", 5]);
});
test("a return reason in use cannot be deleted", async () => {
  const reasons = db.getRepository(ReturnReason);
  const reason = await reasons.save(reasons.create({ name: "Dented" }));
  const order = await makeOrder();
  await makeReturn(order, [{ orderItemId: order.pan, quantity: 1, returnReason: "Dented" }]);
  assert.equal((await api.delete("/api/return-reasons/" + reason.id).set("Cookie", admin)).status, 409);
});
