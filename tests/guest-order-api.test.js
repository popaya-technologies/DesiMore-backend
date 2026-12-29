const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const express = require('express');
const request = require('supertest');
const { AppDataSource: db } = require('../src/data-source');
const { Order } = require('../src/entities/order.entity');
const { OrderHistory } = require('../src/entities/cancelled-order.entity');
const { OrderStatus } = require('../src/entities/order-status.entity');
const auth = require('../src/middlewares/auth.middleware');
const { RBACService } = require('../src/services/rbac.service');
const inventory = require('../src/services/inventory.service');
const pricing = require('../src/services/product-pricing.service');
const reference = require('../src/utils/reference-number.util');
const { ApiError } = require('../src/utils/api-error');

const originals = {
  auth: auth.authenticate, permission: RBACService.hasPermission, transaction: db.transaction,
  repo: db.getRepository, reserve: inventory.reserveCartInventory,
  context: pricing.resolvePricingContext, number: reference.generateOrderNumber,
};
const actor = randomUUID();
let saved, histories, reserved, granted, outOfStock;
auth.authenticate = (req, res, next) => {
  if (!req.get('x-role')) return res.status(401).json({ message: 'Unauthorized' });
  req.user = { id: actor, userRole: req.get('x-role'), firstname: 'Asha', lastname: 'Rao', accountType: 'user' };
  next();
};
RBACService.hasPermission = async (_id, resource, action) => resource === 'order' && granted.includes(action);
pricing.resolvePricingContext = async (_manager, groupId, wholesale) => ({ groupId, wholesale });
reference.generateOrderNumber = async () => 'INV-2026-000001';
inventory.reserveCartInventory = async (_manager, cart, context) => {
  assert.equal(context.wholesale, false);
  if (outOfStock) throw new ApiError(400, 'Rice: Insufficient stock');
  reserved = cart.items.map((item) => ({ productId: item.productId, quantity: item.quantity }));
  for (const item of cart.items) item.product = { title: 'Rice', images: ['rice.png'] };
  return reserved;
};
const statuses = ['pending', 'confirmed', 'delivered', 'cancelled', 'refunded'];
const repositories = new Map([
  [Order, {
    create: (row) => row,
    save: async (row) => (saved = { ...row, id: randomUUID() }),
    findOne: async () => { const { inventoryReservations, ...row } = saved; return row; },
  }],
  [OrderHistory, { create: (row) => row, save: async (row) => { histories.push(row); return row; } }],
  [OrderStatus, {
    findOne: async ({ where }) => where.isDefault ? { code: 'pending' }
      : statuses.includes(where.code) ? { code: where.code } : null,
  }],
]);

const app = express();
app.use(express.json());
app.use('/api/guest-orders', require('../src/routes/guest-order.routes').default);
const post = (body, role = 'su') => request(app).post('/api/guest-orders').set('x-role', role).send(body);
const contact = { firstName: 'Ravi', lastName: 'Patel', email: '', phone: '+1 555 010 2233' };
const address = { ...contact, address: '1 Main St', city: 'Edison', state: 'NJ', zipCode: '08817', country: 'United States' };
const payload = (extra) => ({
  items: [{ productId: randomUUID(), quantity: 2, price: 10 }],
  fulfillmentMethod: 'delivery', billingAddress: address,
  paymentMethod: 'cash', paymentStatus: 'pending', ...extra,
});

before(async () => {
  await db.buildMetadatas();
  const real = db.getRepository.bind(db);
  const getRepository = (entity) => repositories.get(entity) ?? real(entity);
  db.transaction = async (cb) => cb({ getRepository });
});
beforeEach(() => { saved = null; histories = []; reserved = null; granted = []; outOfStock = false; });
after(() => {
  auth.authenticate = originals.auth; RBACService.hasPermission = originals.permission;
  db.transaction = originals.transaction; inventory.reserveCartInventory = originals.reserve;
  pricing.resolvePricingContext = originals.context; reference.generateOrderNumber = originals.number;
});

test('orders may have no user', () => {
  assert.equal(db.getMetadata(Order).findColumnWithPropertyName('userId').isNullable, true);
});
test('only staff with order:create may create guest orders', async () => {
  assert.equal((await request(app).post('/api/guest-orders').send(payload())).status, 401);
  granted = ['create'];
  for (const role of ['customer', 'wholesaler', 'user']) assert.equal((await post(payload(), role)).status, 403);
  assert.equal((await post(payload(), 'admin')).status, 201);
  granted = ['read'];
  assert.equal((await post(payload(), 'admin')).status, 403);
});
test('delivery order: totals, stock, notes and history', async () => {
  const response = await post(payload({
    items: [{ productId: randomUUID(), quantity: 2, price: 10, discountedPrice: 7.5 }, { productId: randomUUID(), quantity: 1, price: 4, discountedPrice: 0 }],
    tax: 1.25, shipping: 6, discount: 3, customerNote: 'Ring the bell', adminNote: 'Regular', paymentStatus: 'completed', transactionId: 'T1',
  }));
  assert.equal(response.status, 201);
  const { body } = response;
  assert.equal(body.userId, null);
  assert.deepEqual([body.subtotal, body.tax, body.shipping, body.discount, body.total], [15, 1.25, 6, 3, 19.25]);
  assert.deepEqual([body.status, body.paymentStatus, body.transactionId, body.notes], ['pending', 'completed', 'T1', 'Ring the bell']);
  assert.equal(body.shippingAddress.city, 'Edison');
  assert.equal(body.items[1].total, 0);
  assert.ok(!('inventoryReservations' in body));
  assert.deepEqual(saved.inventoryReservations, reserved);
  assert.equal(histories.length, 1);
  assert.deepEqual([histories[0].comment, histories[0].createdBy, histories[0].createdByName], ['Regular', actor, 'Asha Rao']);
});
test('hand-over needs only a contact, has no shipping cost and an empty address', async () => {
  const { status, body } = await post(payload({ fulfillmentMethod: 'handover', billingAddress: contact, shipping: 12, status: 'delivered' }));
  assert.equal(status, 201);
  assert.deepEqual([body.shipping, body.total, body.status], [0, 20, 'delivered']);
  assert.deepEqual([body.shippingAddress.firstName, body.shippingAddress.address], ['Ravi', '']);
});
test('invalid orders are rejected and nothing is saved', async () => {
  const item = { productId: randomUUID(), quantity: 1, price: 10 };
  const invalid = [
    { items: [] }, { items: [{ ...item, quantity: 0 }] }, { items: [{ ...item, quantity: 1.5 }] },
    { items: [{ ...item, price: -1 }] }, { items: [{ ...item, price: 1.234 }] }, { items: [{ ...item, productId: 'custom' }] },
    { items: [{ ...item, discountedPrice: 11 }] }, { items: [{ ...item, quantity: 1000000, price: 1000 }] },
    { fulfillmentMethod: 'courier' }, { fulfillmentMethod: undefined }, { billingAddress: undefined }, { billingAddress: contact },
    { billingAddress: { ...address, phone: '123' } }, { billingAddress: { ...address, email: 'bad' } },
    { paymentMethod: 'upi' }, { paymentStatus: 'refunded' }, { discount: 20.01 }, { tax: -1 },
    { status: 'cancelled' }, { status: 'refunded' }, { status: 'unknown' }, { userId: randomUUID() }, { discountAmount: 1 },
  ];
  for (const extra of invalid) {
    const response = await post(payload(extra));
    assert.equal(response.status, 400, JSON.stringify(extra));
    assert.ok(response.body.message);
  }
  outOfStock = true;
  assert.equal((await post(payload())).body.message, 'Rice: Insufficient stock');
  assert.equal(saved, null);
  assert.equal(histories.length, 0);
});
