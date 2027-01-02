const test = require("node:test");
const assert = require("node:assert/strict");
const {
  calculateRetailShippingWeight,
  retailCartRequiresShipping,
} = require("../src/services/shipping.service");
const {
  getShippingQuotes,
  selectShippingQuote,
  validateUsShippingAddress,
} = require("../src/services/shipping-quote.service");
const { splitPackages } = require("../src/services/ups.service");
const { freight } = require("../src/services/product-pricing.service");
const { ShippingController } = require("../src/controllers/shipping.controller");
const { AppDataSource } = require("../src/data-source");

Object.assign(process.env, {
  UPS_OAuth_Client_ID: "test-id",
  UPS_OAuth_Client_Secret: "test-secret",
  UPS_ACCOUNT_NUMBER: "TEST01",
  UPS_ORIGIN_CITY: "Edison",
  UPS_ORIGIN_STATE: "NJ",
  UPS_ORIGIN_ZIP: "08817",
});
delete process.env.UPS_MAX_BOX_WEIGHT;

// Tests never reach UPS: every request gets a fake reply.
const rated = (code, standard, negotiated) => ({
  Service: { Code: code },
  TotalCharges: { CurrencyCode: "USD", MonetaryValue: standard },
  ...(negotiated && {
    NegotiatedRateCharges: { TotalCharge: { CurrencyCode: "USD", MonetaryValue: negotiated } },
  }),
});
const ALL_RATES = [
  rated("01", "548.25", "254.49"),
  rated("14", "586.80", "593.63"),
  rated("02", "406.87", "211.14"),
  rated("12", "300.54", "157.97"),
  rated("03", "84.32", "70.26"),
];
const fakeUps = (t, { rates = ALL_RATES, status = 200, errors } = {}) => {
  const original = global.fetch;
  t.after(() => { global.fetch = original; });
  const requests = [];
  global.fetch = async (url, options) => {
    if (url.endsWith("/oauth/token"))
      return new Response(JSON.stringify({ access_token: "token", expires_in: "14399" }));
    requests.push(JSON.parse(options.body).RateRequest.Shipment);
    return new Response(
      JSON.stringify(errors ? { response: { errors } } : { RateResponse: { RatedShipment: rates } }),
      { status },
    );
  };
  return requests;
};

const item = ({ weight, weightClass = "pound", quantity = 1, requiresShipping = true, adjustments = [] }) => ({
  quantity,
  product: { weight, weightClass, requiresShipping },
  selectedOptions: adjustments.map((weightAdjustment) => ({ weightAdjustment })),
});

test("retail weight includes signed option adjustments and quantity once", () => {
  const cart = { items: [item({ weight: 10, quantity: 2, adjustments: [2, -1] })] };
  assert.equal(calculateRetailShippingWeight(cart), 22);
});

test("retail weight converts supported units to pounds", () => {
  const cart = { items: [item({ weight: 1, weightClass: "kilogram" }), item({ weight: 16, weightClass: "ounce" })] };
  assert.equal(calculateRetailShippingWeight(cart), 3.2);
});

test("non-shippable products are excluded and need no method", async () => {
  const cart = { items: [item({ weight: 30, requiresShipping: false })] };
  assert.equal(calculateRetailShippingWeight(cart), 0);
  assert.equal(retailCartRequiresShipping(cart), false);
  assert.deepEqual(await getShippingQuotes(0, { city: "Los Angeles", zipCode: "90001" }), []);
});

test("negotiated UPS rates are returned for the supported services and cached", async (t) => {
  const requests = fakeUps(t);
  const address = { city: "Los Angeles", zipCode: "90001-1234" };
  const quotes = await getShippingQuotes(31, address);
  assert.deepEqual(
    quotes.map(({ shippingCode, price }) => [shippingCode, price]),
    [["ups.03", 70.26], ["ups.12", 157.97], ["ups.02", 211.14], ["ups.01", 254.49]],
  );
  assert.deepEqual(await getShippingQuotes(31, address), quotes);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].ShipTo.Address.PostalCode, "90001");
  assert.equal(requests[0].Package[0].PackageWeight.Weight, "31.0");
});

test("a service without a negotiated rate is not offered", async (t) => {
  fakeUps(t, { rates: [rated("03", "84.32", "70.26"), rated("01", "548.25")] });
  const quotes = await getShippingQuotes(32, { city: "Los Angeles", zipCode: "90001" });
  assert.deepEqual(quotes.map(({ shippingCode }) => shippingCode), ["ups.03"]);
  assert.throws(() => selectShippingQuote(quotes, "ups.01"), /Invalid or unavailable/);
});

test("UPS address errors return 400 and other failures return 503", async (t) => {
  t.mock.method(console, "error", () => {});
  const address = { city: "Los Angeles", zipCode: "00000" };
  fakeUps(t, { status: 400, errors: [{ code: "111210", message: "unavailable" }] });
  await assert.rejects(getShippingQuotes(33, address), { status: 400 });
  fakeUps(t, { status: 500, errors: [{ code: "1", message: "down" }] });
  await assert.rejects(getShippingQuotes(33, address), { status: 503 });
  global.fetch = async () => { throw new TypeError("fetch failed"); };
  await assert.rejects(getShippingQuotes(33, address), { status: 503 });
});

test("a missing ship-from address returns 503", async (t) => {
  t.mock.method(console, "error", () => {});
  fakeUps(t);
  delete process.env.UPS_ORIGIN_ZIP;
  t.after(() => { process.env.UPS_ORIGIN_ZIP = "08817"; });
  await assert.rejects(getShippingQuotes(34, { city: "Los Angeles", zipCode: "90001" }), { status: 503 });
});

test("heavy carts are split into equal boxes", () => {
  assert.deepEqual(splitPackages(150), ["150.0"]);
  assert.deepEqual(splitPackages(200), ["100.0", "100.0"]);
  assert.deepEqual(splitPackages(10.01), ["10.1"]);
  assert.deepEqual(splitPackages(0.01), ["0.1"]);
  process.env.UPS_MAX_BOX_WEIGHT = "50";
  assert.deepEqual(splitPackages(120), ["40.0", "40.0", "40.0"]);
  delete process.env.UPS_MAX_BOX_WEIGHT;
});

test("only United States addresses are accepted", () => {
  validateUsShippingAddress({ ...requestBody.shippingAddress, country: "United States" });
  assert.throws(
    () => validateUsShippingAddress({ ...requestBody.shippingAddress, country: "CA" }),
    /only in the United States/,
  );
});

test("existing wholesale freight tiers remain unchanged", () => {
  assert.equal(freight(1199), 199);
  assert.equal(freight(1200), 150);
  assert.equal(freight(3500), 0);
});

const requestBody = {
  cartId: "11111111-1111-4111-8111-111111111111",
  shippingAddress: {
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: "+14155552671",
    address: "123 Main Street",
    city: "Los Angeles",
    state: "CA",
    country: "US",
    zipCode: "90001",
  },
};

const responseRecorder = () => ({
  statusCode: 200,
  body: undefined,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test("quote endpoint returns the four server-calculated methods", async (t) => {
  fakeUps(t);
  const original = AppDataSource.getRepository;
  const originalManager = AppDataSource.manager;
  t.after(() => {
    AppDataSource.getRepository = original;
    AppDataSource.manager = originalManager;
  });
  AppDataSource.getRepository = () => ({
    findOne: async () => ({
      id: requestBody.cartId,
      items: [item({ weight: 30 })],
    }),
  });
  // The quote also loads admin weight classes (added with the weight-class
  // change). No classes configured -> the built-in pound conversion is used.
  AppDataSource.manager = { getRepository: () => ({ find: async () => [] }) };
  const res = responseRecorder();
  await ShippingController.quote(
    { body: requestBody, user: { id: "22222222-2222-4222-8222-222222222222", userRole: "customer", roles: [] } },
    res,
  );
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.shippingMethods.length, 4);
  assert.equal(res.body.shippingMethods[0].price, 70.26);
});

test("quote endpoint rejects a missing cart", async (t) => {
  const original = AppDataSource.getRepository;
  t.after(() => { AppDataSource.getRepository = original; });
  AppDataSource.getRepository = () => ({ findOne: async () => null });
  const res = responseRecorder();
  await ShippingController.quote(
    { body: requestBody, user: { id: "22222222-2222-4222-8222-222222222222", userRole: "customer", roles: [] } },
    res,
  );
  assert.equal(res.statusCode, 404);
  assert.equal(res.body.message, "Cart not found");
});

test("quote endpoint rejects invalid addresses", async () => {
  const res = responseRecorder();
  await ShippingController.quote(
    { body: { ...requestBody, shippingAddress: { ...requestBody.shippingAddress, zipCode: "bad" } }, user: { id: "22222222-2222-4222-8222-222222222222", userRole: "customer", roles: [] } },
    res,
  );
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, "Invalid United States ZIP code");
});
