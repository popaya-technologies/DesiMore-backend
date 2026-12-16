const test = require("node:test");
const assert = require("node:assert/strict");
const { AppDataSource } = require("../src/data-source");
const { Coupon } = require("../src/entities/coupon.entity");

const originalGetRepository = AppDataSource.getRepository;
let capturedConditions = [];
AppDataSource.getRepository = function (entity) {
  if (entity === Coupon) {
    return {
      createQueryBuilder() {
        capturedConditions = [];
        return {
          andWhere(condition, parameters) {
            capturedConditions.push({ condition, parameters });
            return this;
          },
          orderBy() {
            return this;
          },
          skip() {
            return this;
          },
          take() {
            return this;
          },
          async getManyAndCount() {
            return [[], 0];
          },
        };
      },
    };
  }
  return originalGetRepository.call(this, entity);
};

require("../src/middlewares/auth.middleware");
const { CouponController } = require("../src/controllers/coupon.controller");
AppDataSource.getRepository = originalGetRepository;

const listCoupons = async (query) => {
  let responseBody;
  const response = {
    status() {
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    },
  };
  await CouponController.getCoupons({ query }, response);
  return responseBody;
};

test("coupon date filter matches coupons whose validity overlaps that day", async () => {
  await listCoupons({ date: "2026-12-16" });
  assert.deepEqual(capturedConditions, [
    {
      condition: "coupon.dateEnd >= :rangeStart",
      parameters: { rangeStart: "2026-12-16" },
    },
    {
      condition: "coupon.dateStart <= :rangeEnd",
      parameters: { rangeEnd: "2026-12-16" },
    },
  ]);
});

test("coupon date range matches any overlapping validity interval", async () => {
  await listCoupons({ startDate: "2026-12-01", endDate: "2026-12-31" });
  assert.deepEqual(capturedConditions, [
    {
      condition: "coupon.dateEnd >= :rangeStart",
      parameters: { rangeStart: "2026-12-01" },
    },
    {
      condition: "coupon.dateStart <= :rangeEnd",
      parameters: { rangeEnd: "2026-12-31" },
    },
  ]);
});
