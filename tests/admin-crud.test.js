const { test } = require("node:test");
const assert = require("node:assert/strict");
const { AppDataSource: db } = require("../src/data-source");
const { validate } = require("class-validator");
const { plainToInstance } = require("class-transformer");

// In-memory repositories, so no database is needed. They are replaced before the
// controllers are loaded, because the controllers keep references to them.
const tables = {};
const failRemove = {};
const real = db.getRepository.bind(db);
db.getRepository = (entity) => {
  const name = entity.name;
  const rows = (tables[name] ??= []);
  const fail = async () => { throw Object.assign(new Error("in use"), { code: failRemove[name] }); };
  return {
    target: entity,
    create: (row) => ({ ...row }),
    findOne: async ({ where }) => rows.find((row) => Object.entries(where).every(([k, v]) => row[k] === v)) ?? null,
    save: async (row) => {
      if (!row.id) rows.push(Object.assign(row, { id: `${name}-${rows.length + 1}` }));
      return row;
    },
    remove: fail,
    delete: fail,
    // Only used by the coupon and voucher code checks and the brand name check.
    createQueryBuilder: () => {
      let code, name, excludeId;
      const query = {
        where: (_, p) => ((code = p.code), (name = p.name), query),
        andWhere: (_, p) => ((excludeId = p.excludeId ?? p.exceptId), query),
        getCount: async () => rows.filter((r) => r.id !== excludeId && r.name.toLowerCase() === name.toLowerCase()).length,
        getExists: async () => rows.some((r) => r.id !== excludeId && r.code.trim().toLowerCase() === code.trim().toLowerCase()),
      };
      return query;
    },
  };
};
const { BrandController } = require("../src/controllers/brand.controller");
const { CouponController } = require("../src/controllers/coupon.controller");
const { GiftVoucherController } = require("../src/controllers/gift_voucher.controller");
const { CarrierController } = require("../src/controllers/carrier.controller");
const { AuthController } = require("../src/controllers/auth.controller");
const { CreateSystemUserDto, UpdateSystemUserDto } = require("../src/dto/system-user.dto");
const { CreateCategoryDto } = require("../src/dto/category.dto");
db.getRepository = real;

const call = async (handler, body, id) => {
  const res = { status(code) { this.code = code; return this; }, json(data) { this.body = data; return this; }, send() { return this; } };
  await handler({ body, params: { id } }, res);
  return res;
};

test("brand keywords are optional, generated and kept", async () => {
  const first = await call(BrandController.createBrand, { name: "Eris & Co", sortOrder: 0, keyword: "" });
  assert.equal(first.code, 201, JSON.stringify(first.body));
  assert.equal(first.body.keyword, "eris-co");
  const second = await call(BrandController.createBrand, { name: "Eris Co", sortOrder: 0 });
  assert.equal(second.body.keyword, "eris-co-2");
  const kept = await call(BrandController.updateBrand, { name: "Renamed", keyword: "" }, first.body.id);
  assert.equal(kept.code, 200);
  assert.equal(kept.body.keyword, "eris-co");
});

test("validation errors name the problem and limits match the database", async () => {
  const bad = await call(BrandController.createBrand, { name: "X", sortOrder: 0, keyword: "Bad Url" });
  assert.equal(bad.code, 400);
  assert.match(bad.body.message, /^Keyword must contain only/);
  assert.ok(Array.isArray(bad.body.errors));
  for (const body of [{ name: "x".repeat(256), sortOrder: 0 }, { name: "Y", sortOrder: 3e9 }])
    assert.equal((await call(BrandController.createBrand, body)).code, 400);
  const problems = async (dto, body) =>
    (await validate(plainToInstance(dto, body), { skipMissingProperties: true })).map((e) => e.property);
  assert.deepEqual(await problems(CreateCategoryDto, { metaDescription: "x".repeat(256) }), ["metaDescription"]);
  assert.deepEqual(await problems(CreateSystemUserDto, { firstName: "x".repeat(51), username: "a b" }), ["username", "firstName"]);
  assert.deepEqual(await problems(UpdateSystemUserDto, { username: "a b" }), []);
});

test("coupon and voucher codes are unique ignoring capitals", async () => {
  const coupon = { name: "Sale", discount: 1, totalAmount: 0, dateStart: "2027-01-01", dateEnd: "2027-02-01", usesPerCoupon: 0, usesPerCustomer: 0 };
  const voucher = { fromName: "A", fromEmail: "a@example.com", toName: "B", toEmail: "b@example.com", amount: 5 };
  for (const [controller, create, update, body] of [
    [CouponController, "createCoupon", "updateCoupon", coupon],
    [GiftVoucherController, "createGiftVoucher", "updateGiftVoucher", voucher],
  ]) {
    const saved = await call(controller[create], { ...body, code: "SAVE10" });
    assert.equal(saved.code, 201, JSON.stringify(saved.body));
    assert.equal((await call(controller[create], { ...body, code: " save10 " })).code, 409);
    const other = await call(controller[create], { ...body, code: "OTHER" });
    assert.equal((await call(controller[update], { code: "Save10" }, other.body.id)).code, 409);
    assert.equal((await call(controller[update], { code: "SAVE10" }, saved.body.id)).code, 200);
    assert.equal((await call(controller[update], { code: "save10" }, saved.body.id)).code, 200);
  }
});

test("deleting used coupons and customers with orders explains why", async () => {
  tables.Coupon.push({ id: "used", code: "USED" });
  (tables.User ??= []).push({ id: "buyer" });
  failRemove.Coupon = failRemove.User = "23503";
  const coupon = await call(CouponController.deleteCoupon, {}, "used");
  assert.equal(coupon.code, 409);
  assert.match(coupon.body.message, /Disable it instead/);
  const user = await call(AuthController.deleteUser, {}, "buyer");
  assert.equal(user.code, 409);
  assert.match(user.body.message, /cannot be deleted/);
});

test("a carrier URL can be cleared but not be invalid", async () => {
  const body = { name: "UPS", trackingNoLength: 0, sortOrder: 0 };
  const saved = await call(CarrierController.createCarrier, { ...body, carrierUrl: "https://example.com" });
  assert.equal(saved.code, 201, JSON.stringify(saved.body));
  assert.equal((await call(CarrierController.createCarrier, { ...body, carrierUrl: "" })).code, 201);
  assert.equal((await call(CarrierController.updateCarrier, { carrierUrl: "nope" }, saved.body.id)).code, 400);
  const cleared = await call(CarrierController.updateCarrier, { carrierUrl: "" }, saved.body.id);
  assert.equal(cleared.code, 200, JSON.stringify(cleared.body));
  assert.equal(cleared.body.carrierUrl, null);
});
