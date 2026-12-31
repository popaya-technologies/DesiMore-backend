const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const request = require("supertest");

// Never use the application's configured database for integration tests.
const url = process.env.PRODUCT_TEST_DATABASE_URL;
if (
  !url ||
  !/^postgres(?:ql)?:\/\/[^/]+\/desimore_product_test(?:\?.*)?$/.test(url)
) {
  throw new Error(
    "Set PRODUCT_TEST_DATABASE_URL to an isolated desimore_product_test database",
  );
}
process.env.DATABASE_URL = url;
process.env.DB_SSL = "false";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "product-integration-test-only";
process.env.JWT_REFRESH_SECRET = "product-integration-refresh-only";
process.env.UPLOAD_DIR = ".test-uploads";
process.env.DOWNLOAD_DIR = ".test-downloads";
const { AppDataSource: db } = require("../src/data-source");
const { Product } = require("../src/entities/product.entity");
const { Category } = require("../src/entities/category.entity");
const { Brand } = require("../src/entities/brand.entity");
const { Attribute } = require("../src/entities/attribute.entity");
const { AttributeGroup } = require("../src/entities/attribute-group.entity");
const { CatalogOption } = require("../src/entities/option.entity");
const { User } = require("../src/entities/user.entity");
const { Role } = require("../src/entities/role.entity");
const { UserRole } = require("../src/entities/user-role.entity");
const { Permission } = require("../src/entities/permission.entity");
const { RolePermission } = require("../src/entities/role-permission.entity");
const { CartItem } = require("../src/entities/cart-item.entity");
const { CustomerGroup } = require("../src/entities/customer-group.entity");
const { SystemLanguage } = require("../src/entities/system-language.entity");
const { LengthClass } = require("../src/entities/length-class.entity");
const { WeightClass } = require("../src/entities/weight-class.entity");
const { StockStatus } = require("../src/entities/stock-status.entity");
const {
  ExpandProductForm1790035200000,
} = require("../src/migrations/1790035200000-ExpandProductForm");
const { storeCookie, adminPanelCookie } = require("./helpers/session");
const app = require("../src/app").default;
let api,
  adminCookie,
  adminPanelLogin,
  customerCookie,
  wholesaleCookie,
  customer2Cookie,
  brand,
  category,
  attribute,
  finishOption,
  deliveryDateOption,
  customerGroup,
  wholesalerGroup,
  legacyId;
const address = {
  firstName: "Test",
  lastName: "Buyer",
  email: "test@example.com",
  phone: "+14155552671",
  address: "1 Main St",
  city: "Boston",
  state: "MA",
  country: "US",
  zipCode: "02101",
};
const payload = (overrides = {}) => ({
  title: "Product " + randomUUID(),
  model: "SKU-" + randomUUID(),
  metaTitle: "Product SEO",
  price: 20,
  quantity: 20,
  wholesalePrice: 100,
  wholesaleQuantity: 10,
  boxQuantity: 6,
  brandId: brand.id,
  categoryIds: [category.id],
  summary:
    '<p>Hello <strong>world</strong><script>alert(1)</script><img src="x" onerror="alert(1)"></p>',
  sku: "SKU",
  mpn: "MPN",
  minimumQuantity: 1,
  subtractStock: true,
  requiresShipping: true,
  lengthClass: "inch",
  weightClass: "pound",
  sortOrder: 1,
  isActive: true,
  wholesaleMinimumQuantity: 1,
  wholesaleRequiresShipping: true,
  wholesaleLength: 4,
  wholesaleWidth: 3,
  wholesaleHeight: 2,
  wholesaleWeight: 1,
  wholesaleLengthClass: "inch",
  wholesaleWeightClass: "pound",
  attributes: [{ attributeId: attribute.id, name: "Material", text: "<p>Steel</p>", sortOrder: 0 }],
  options: [],
  discounts: [],
  imageDetails: [
    { url: "https://example.com/main.jpg", isMain: true, sortOrder: 0 },
    { url: "/catalog/second.jpg", isMain: false, sortOrder: 2 },
  ],
  ...overrides,
});
const call = (method, path, cookie = adminCookie) => {
  const req = api[method](path);
  if (cookie) req.set("Cookie", cookie);
  return req;
};
const create = async (overrides = {}) => {
  const response = await call("post", "/api/products").send(payload(overrides));
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body;
};
before(async () => {
  await db.initialize();
  // Database is explicitly dedicated to this suite; retain no application data.
  await db.dropDatabase();
  await db.synchronize();
  const runner = db.createQueryRunner();
  const migration = new ExpandProductForm1790035200000();
  // The entity no longer has this column, but the migration's down drops it.
  await db.query('ALTER TABLE "products" ADD COLUMN "outOfStockStatus" varchar(30)');
  await runner.startTransaction();
  try {
    await migration.down(runner);
    await runner.commitTransaction();
  } catch (error) {
    await runner.rollbackTransaction();
    throw error;
  }
  const [outOfStock] = await db.getRepository(StockStatus).save([{ name: "Out Of Stock" }, { name: "In Stock" }, { name: "2-3 Days" }]);
  await db.getRepository(SystemLanguage).save({ languageName: "English", code: "en", locale: "en-US", isDefault: true });
  await db.getRepository(LengthClass).save({ lengthTitle: "Inch", lengthUnit: "in" });
  await db.getRepository(WeightClass).save({ weightTitle: "Pound", weightUnit: "lb" });
  legacyId = randomUUID();
  await db.query(
    'INSERT INTO products (id,title,price,summary,quantity,images,"wholesaleOrderQuantity","stockStatusId") VALUES ($1,$2,10,$3,$4,$5,$6,$7)',
    [
      legacyId,
      "Legacy product",
      "Legacy",
      "5",
      ["https://example.com/old.jpg"],
      "12",
      outOfStock.id,
    ],
  );
  await runner.startTransaction();
  try {
    await migration.up(runner);
    await runner.commitTransaction();
  } catch (error) {
    await runner.rollbackTransaction();
    throw error;
  }
  await runner.release();
  await db.query('ALTER TABLE "products" DROP COLUMN "outOfStockStatus"');
  await db.query('ALTER TABLE "product_attributes" ADD COLUMN "attributeId" uuid REFERENCES "attributes"("id") ON DELETE RESTRICT');
  await db.query('CREATE UNIQUE INDEX "UQ_product_attributes_product_attribute" ON "product_attributes" ("productId", "attributeId") WHERE "attributeId" IS NOT NULL');
  await db.query('ALTER TABLE "product_options" ADD COLUMN IF NOT EXISTS "optionId" uuid REFERENCES "options"("id") ON DELETE RESTRICT');
  await db.query('CREATE UNIQUE INDEX IF NOT EXISTS "UQ_product_options_product_option" ON "product_options" ("productId", "optionId") WHERE "optionId" IS NOT NULL');
  // ExpandProductForm recreates discounts with a group name; discounts now reference a group.
  await db.query('ALTER TABLE "product_discounts" DROP COLUMN "customerGroup"');
  await db.query('ALTER TABLE "product_discounts" ADD COLUMN "customerGroupId" uuid NOT NULL REFERENCES "customer_groups"("id") ON DELETE RESTRICT');
  customerGroup = await db.getRepository(CustomerGroup).save({ name: "Customer", sortOrder: 0 });
  wholesalerGroup = await db.getRepository(CustomerGroup).save({ name: "Wholesaler", sortOrder: 1 });
  brand = await db.getRepository(Brand).save({ name: "Test Brand", keyword: "test-brand" });
  category = await db
    .getRepository(Category)
    .save({ name: "Test Category", slug: "test-category" });
  const attributeGroup = await db.getRepository(AttributeGroup).save({
    name: "Specifications",
    sortOrder: 0,
  });
  attribute = await db.getRepository(Attribute).save({
    name: "Material",
    attributeGroupId: attributeGroup.id,
    sortOrder: 0,
  });
  finishOption = await db.getRepository(CatalogOption).save({
    name: "Finish",
    type: "checkbox",
    sortOrder: 0,
    values: [
      { id: randomUUID(), name: "Premium", image: null, sortOrder: 0 },
      { id: randomUUID(), name: "Basic", image: null, sortOrder: 1 },
    ],
  });
  deliveryDateOption = await db.getRepository(CatalogOption).save({
    name: "Delivery date", type: "date", sortOrder: 1, values: [],
  });
  async function user(role, i) {
    const u = new User();
    Object.assign(u, {
      firstname: "Test",
      lastname: "Buyer",
      username: "test" + i,
      email: "test" + i + "@example.com",
      phone: "+1415555200" + i,
      userRole: role,
      customerGroupId: role === "wholesaler" ? wholesalerGroup.id : customerGroup.id,
    });
    u.setPassword("test-password");
    await db.getRepository(User).save(u);
    return { entity: u, cookie: await storeCookie(u) };
  }
  const superAdmin = await user("su", 1);
  adminCookie = superAdmin.cookie;
  adminPanelLogin = await adminPanelCookie(superAdmin.entity);
  const shopper = await user("user", 2);
  customerCookie = shopper.cookie;
  const shopperRole = await db.getRepository(Role).save({ name: "customer" });
  const shopperRead = await db.getRepository(Permission).save({ name: "read-product", resource: "product", action: "read" });
  await db.getRepository(UserRole).save({ userId: shopper.entity.id, roleId: shopperRole.id });
  await db.getRepository(RolePermission).save({ roleId: shopperRole.id, permissionId: shopperRead.id });
  customer2Cookie = (await user("user", 4)).cookie;
  const wholesale = await user("wholesaler", 3);
  wholesaleCookie = wholesale.cookie;
  const role = await db.getRepository(Role).save({ name: "wholesaler" });
  await db
    .getRepository(UserRole)
    .save({ userId: wholesale.entity.id, roleId: role.id });
  for (const action of ["create", "read"]) {
    const permission = await db
      .getRepository(Permission)
      .save({
        name: action + "-wholesale",
        resource: "wholesale-order-request",
        action,
      });
    await db
      .getRepository(RolePermission)
      .save({ roleId: role.id, permissionId: permission.id });
  }
  api = request(app);
});
after(async () => {
  if (db.isInitialized) await db.destroy();
});
test("migration preserves legacy images and packaging without treating box size as stock", async () => {
  const response = await call("get", "/api/products/" + legacyId + "/edit");
  assert.equal(response.status, 200);
  assert.equal(response.body.boxQuantity, 12);
  assert.equal(response.body.wholesaleQuantity, 0);
  assert.equal(response.body.mainImage, "https://example.com/old.jpg");
  assert.equal(response.body.imageDetails.length, 1);
});
test("product writes and edit metadata require authentication and permission", async () => {
  assert.equal(
    (await call("post", "/api/products", null).send(payload())).status,
    401,
  );
  assert.equal(
    (await call("post", "/api/products", customerCookie).send(payload()))
      .status,
    403,
  );
  assert.equal(
    (await call("get", "/api/products/form-options", customerCookie)).status,
    403,
  );
  assert.equal((await call("get", "/api/products/form-options")).status, 200);
});
test("products can be filtered by one or multiple category IDs", async () => {
  const secondCategory = await db.getRepository(Category).save({
    name: "Second Test Category",
    slug: "second-test-category-" + randomUUID(),
  });
  const productInBoth = await create({
    categoryIds: [category.id, secondCategory.id],
  });
  const productOnlyInSecond = await create({
    categoryIds: [secondCategory.id],
  });

  const multiCategoryResponse = await call(
    "get",
    `/api/products/categories?category=${category.id},${secondCategory.id}&page=1&limit=50`,
    null,
  );
  assert.equal(multiCategoryResponse.status, 200);
  const multiCategoryIds = multiCategoryResponse.body.data.map(
    (product) => product.id,
  );
  assert.ok(multiCategoryIds.includes(productInBoth.id));
  assert.ok(multiCategoryIds.includes(productOnlyInSecond.id));
  assert.equal(
    multiCategoryIds.filter((id) => id === productInBoth.id).length,
    1,
  );

  const singleCategoryResponse = await call(
    "get",
    `/api/products/categories?category=${category.id}`,
    null,
  );
  assert.equal(singleCategoryResponse.status, 200);
  const singleCategoryIds = singleCategoryResponse.body.data.map(
    (product) => product.id,
  );
  assert.ok(singleCategoryIds.includes(productInBoth.id));
  assert.ok(!singleCategoryIds.includes(productOnlyInSecond.id));

  const invalidCategoryResponse = await call(
    "get",
    "/api/products/categories?category=invalid-id",
    null,
  );
  assert.equal(invalidCategoryResponse.status, 400);

  const missingCategoryResponse = await call(
    "get",
    `/api/products/categories?category=${randomUUID()}`,
    null,
  );
  assert.equal(missingCategoryResponse.status, 404);
});
test("all form tabs round-trip; rich text is sanitized and related products are explicit", async () => {
  const related = await create();
  const download = await call("post", "/api/downloads").send({
    name: "Manual",
    url: "https://example.com/manual.pdf",
  });
  assert.equal(download.status, 201);
  const product = await create({
    relatedProductIds: [related.id],
    downloadIds: [download.body.id],
    options: [
      {
        optionId: finishOption.id,
        name: "Finish",
        type: "checkbox",
        required: true,
        values: [
          {
            optionValueId: finishOption.values.find(value => value.name === "Premium").id,
            value: "Premium",
            quantity: 10,
            subtractStock: true,
            pricePrefix: "+",
            price: 3,
            weight: 1,
          },
        ],
      },
    ],
    discounts: [
      {
        customerGroupId: customerGroup.id,
        quantity: 3,
        priority: 0,
        price: 15,
        dateStart: "2020-01-01",
        dateEnd: "2099-12-31",
      },
    ],
  });
  assert.equal(product.boxQuantity, 6);
  assert.equal(product.wholesaleOrderQuantity, "6");
  assert.equal(product.wholesaleQuantity, 10);
  assert.ok(
    !product.summary.includes("<script") &&
      !product.summary.includes("onerror"),
  );
  assert.ok(product.summary.includes("<strong>"));
  assert.equal(product.attributes[0].attributeId, attribute.id);
  assert.equal(product.attributes[0].name, "Material");
  assert.equal(product.attributes[0].attribute.attributeGroup.name, "Specifications");
  assert.equal(product.options[0].values[0].price, 3);
  assert.equal(product.discounts.length, 1);
  const edit = await call("get", "/api/products/" + product.id + "/edit");
  assert.equal(edit.body.downloads[0].url, "https://example.com/manual.pdf");
  const publicResult = await call("get", "/api/products/" + product.id, null);
  assert.equal(publicResult.body.downloads[0].url, undefined);
  const relatedResult = await call(
    "get",
    "/api/products/" + product.id + "/related",
    null,
  );
  assert.deepEqual(
    relatedResult.body.map((p) => p.id),
    [related.id],
  );
});
test("partial updates preserve omitted data, switch main image, and clear nested collections", async () => {
  const product = await create();
  const images = product.imageDetails.map((i) => ({
    id: i.id,
    url: i.url,
    isMain: !i.isMain,
    sortOrder: i.sortOrder,
  }));
  const updated = await call("patch", "/api/products/" + product.id).send({
    model: "Changed",
    imageDetails: images,
  });
  assert.equal(updated.status, 200, JSON.stringify(updated.body));
  assert.equal(updated.body.mainImage, "/catalog/second.jpg");
  assert.equal(updated.body.attributes.length, 1);
  assert.equal(updated.body.wholesaleQuantity, 10);
  const cleared = await call("patch", "/api/products/" + product.id).send({
    attributes: [],
    options: [],
    discounts: [],
    imageDetails: [],
    categoryIds: [],
    brandId: null,
    downloadIds: [],
    relatedProductIds: [],
  });
  assert.equal(cleared.status, 200);
  assert.deepEqual(cleared.body.images, []);
  assert.deepEqual(cleared.body.attributes, []);
  assert.equal(cleared.body.brandId, null);
});
test("local image paths may contain spaces, other unsafe image URLs are rejected", () => {
  const { validateAssetUrl } = require("../src/services/product.service");
  for (const url of [
    "/catalog/Fish Curry Masala.jpg",
    "/uploads/my image.png",
    "https://example.com/image.jpg",
  ])
    assert.doesNotThrow(() => validateAssetUrl(url), url);
  for (const url of [
    "https://example.com/my image.jpg",
    "/catalog/tab\there.jpg",
    "/catalog/line\nbreak.jpg",
    "/catalog/back\\slash.jpg",
    "/catalog/../secret file.jpg",
    "/catalog/%2e%2e/secret file.jpg",
    " /catalog/image.jpg",
    "/other/my image.jpg",
    "NULL",
    null,
  ])
    assert.throws(() => validateAssetUrl(url), { status: 400 }, String(url));
});
test("optional wholesale and brand fields preserve defaults and partial update behavior", async () => {
  for (const field of ["wholesalePrice", "wholesaleQuantity", "brandId"]) {
    const product = await create({ [field]: undefined });
    assert.equal(product[field], field === "wholesaleQuantity" ? 0 : null);
  }
  const response = await call("post", "/api/products").send({
    title: "Retail only", model: "RETAIL-ONLY", metaTitle: "Retail only",
    price: 20, quantity: 10, categoryIds: [category.id],
  });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  const retail = response.body;
  assert.equal(retail.wholesalePrice, null);
  assert.equal(retail.wholesaleQuantity, 0);
  assert.equal(retail.brandId, null);
  const full = await create();
  for (const product of [retail, full]) {
    const disabled = await call("patch", "/api/products/" + product.id)
      .send({ isActive: false });
    assert.equal(disabled.status, 200, JSON.stringify(disabled.body));
    const saved = await db.getRepository(Product).findOneOrFail({
      where: { id: product.id }, relations: ["brand"],
    });
    assert.equal(saved.isActive, false);
    assert.equal(saved.wholesalePrice, product.wholesalePrice);
    assert.equal(saved.wholesaleQuantity, product.wholesaleQuantity);
    assert.equal(saved.brand?.id ?? null, product.brandId);
  }
  const cleared = await call("patch", "/api/products/" + full.id)
    .send({ wholesalePrice: null, discounts: [] });
  assert.equal(cleared.status, 200, JSON.stringify(cleared.body));
  assert.equal(cleared.body.wholesalePrice, null);
});
test("validation rejects malformed fields, missing required fields, aliases and invalid dates", async () => {
  const invalid = [
    { title: "" },
    { model: undefined },
    { metaTitle: undefined },
    { quantity: -1 },
    { quantity: 1.5 },
    { wholesaleQuantity: -1 },
    { price: -1 },
    { wholesalePrice: -1 },
    ...["title", "model", "metaTitle", "price", "quantity", "categoryIds"]
      .map((field) => ({ [field]: undefined })),
    { categoryIds: [] },
    { boxQuantity: 0 },
    { manufacturerId: randomUUID() },
    { brandId: randomUUID() },
    { categoryIds: [randomUUID()] },
    { minimumQuantity: 0 },
    { weightClass: "invalid" },
    { dateAvailable: "2026-02-30" },
    { arbitraryField: true },
    { attributes: [{ attributeId: attribute.id, name: "X", text: 123 }] },
    { attributes: [{ attributeId: randomUUID(), name: "X", text: "Value" }] },
    {
      attributes: [
        { attributeId: attribute.id, name: "Material", text: "One" },
        { attributeId: attribute.id, name: "Material", text: "Two" },
      ],
    },
    { options: [{ name: "X", type: "checkbox", required: true, values: [] }] },
    {
      discounts: [
        {
          customerGroupId: customerGroup.id,
          quantity: 1,
          priority: 0,
          price: 1,
          dateStart: "2027-01-01",
          dateEnd: "2026-01-01",
        },
      ],
    },
    { discounts: [{ customerGroupId: randomUUID(), quantity: 1, priority: 0, price: 1 }] },
    { discounts: [{ customerGroup: "default", quantity: 1, priority: 0, price: 1 }] },
    { outOfStockStatus: "no_such_status" },
    {
      imageDetails: [
        { url: "javascript:alert(1)", isMain: true, sortOrder: 0 },
      ],
    },
    {
      imageDetails: [
        { url: "https://example.com/a", isMain: false, sortOrder: 0 },
      ],
    },
    { imageDetails: null },
    { options: null },
    { isActive: null },
  ];
  for (const data of invalid) {
    const result = await call("post", "/api/products").send(payload(data));
    assert.equal(
      result.status,
      400,
      JSON.stringify({ data, body: result.body }),
    );
  }
});
test("discount limits are enforced and prices are compared per customer group", async () => {
  const rule = (group, price, extra = {}) => ({
    customerGroupId: group.id, quantity: 1, priority: 0, price, ...extra,
  });
  const post = (overrides) =>
    call("post", "/api/products").send(payload(overrides));
  // Unit price 20, per-box wholesale price 100.
  for (const discount of [
    rule(customerGroup, 0),
    rule(customerGroup, 5, { quantity: 100000 }),
    rule(customerGroup, 5, { priority: 1000 }),
    rule(customerGroup, 20),
    rule(wholesalerGroup, 100),
  ]) {
    const result = await post({ discounts: [discount] });
    assert.equal(result.status, 400, JSON.stringify({ discount, body: result.body }));
  }
  const noBoxPrice = await post({
    wholesalePrice: undefined,
    discounts: [rule(wholesalerGroup, 1)],
  });
  assert.equal(noBoxPrice.body.message, "Discount price must be lower than the product price");

  const product = await create({
    discounts: [
      rule(customerGroup, 0.01, { quantity: 99999, priority: 999 }),
      rule(customerGroup, 15),
      rule(wholesalerGroup, 90),
    ],
  });
  const patch = (body) => call("patch", "/api/products/" + product.id).send(body);
  for (const body of [{ price: 15 }, { wholesalePrice: 90 }]) {
    const result = await patch({ title: "Must rollback", ...body });
    assert.equal(result.status, 400, JSON.stringify(result.body));
    assert.equal(result.body.message, "Discount price must be lower than the product price");
  }
  const unchanged = await call("get", "/api/products/" + product.id + "/edit");
  assert.equal(unchanged.body.title, product.title);
  assert.equal(Number(unchanged.body.price), 20);
  assert.equal(unchanged.body.discounts.length, 3);

  // The new price in the same request is the one compared.
  const raised = await patch({ price: 30, discounts: [rule(customerGroup, 25)] });
  assert.equal(raised.status, 200, JSON.stringify(raised.body));
  const lowered = await patch({ price: 24, discounts: [rule(customerGroup, 25)] });
  assert.equal(lowered.status, 400);
});
test("invalid nested ID rolls back scalar edits and related row deletion", async () => {
  const product = await create();
  const result = await call("patch", "/api/products/" + product.id).send({
    title: "Must rollback",
    attributes: [{ id: randomUUID(), attributeId: attribute.id, name: "Bad", text: "Bad" }],
  });
  assert.equal(result.status, 400);
  const fetched = await call("get", "/api/products/" + product.id + "/edit");
  assert.equal(fetched.body.title, product.title);
  assert.equal(fetched.body.attributes.length, 1);
});
test("cart enforces required options, combined stock, tier prices and checkout snapshots", async () => {
  await call("delete", "/api/cart", customerCookie);
  const product = await create({
    quantity: 6,
    requiresShipping: false,
    options: [
      {
        optionId: finishOption.id,
        name: "Finish",
        type: "checkbox",
        required: true,
        values: [{ optionValueId: finishOption.values.find(value => value.name === "Premium").id, value: "Premium", quantity: 6, price: 3 }],
      },
    ],
    discounts: [
      { customerGroupId: customerGroup.id, quantity: 3, priority: 0, price: 15 },
    ],
  });
  const selection = [
    {
      optionId: product.options[0].id,
      valueIds: [product.options[0].values[0].id],
    },
  ];
  const missing = await call("post", "/api/cart/items", customerCookie).send({
    productId: product.id,
    quantity: 3,
  });
  assert.equal(missing.status, 400);
  const added = await call("post", "/api/cart/items", customerCookie).send({
    productId: product.id,
    quantity: 3,
    selectedOptions: selection,
  });
  assert.equal(added.status, 200, JSON.stringify(added.body));
  assert.equal(Number(added.body.items[0].price), 18);
  const tooMany = await call("post", "/api/cart/items", customerCookie).send({
    productId: product.id,
    quantity: 4,
    selectedOptions: selection,
  });
  assert.equal(tooMany.status, 400);
  const order = await call("post", "/api/orders", customerCookie).send({
    shippingAddress: address,
    paymentMethod: "credit_card",
  });
  assert.equal(order.status, 201, JSON.stringify(order.body));
  assert.equal(Number(order.body.subtotal), 54);
  assert.equal(Number(order.body.shipping), 0);
  assert.equal(order.body.items[0].selectedOptions[0].values[0], "Premium");
  assert.equal(
    (await db.getRepository(Product).findOneBy({ id: product.id })).quantity,
    "3",
  );
  const cancelled = await call(
    "post",
    "/api/orders/" + order.body.id + "/cancel",
    customerCookie,
  ).send({});
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
  assert.equal(
    (await db.getRepository(Product).findOneBy({ id: product.id })).quantity,
    "6",
  );
  await call(
    "post",
    "/api/orders/" + order.body.id + "/cancel",
    customerCookie,
  ).send({});
  assert.equal(
    (await db.getRepository(Product).findOneBy({ id: product.id })).quantity,
    "6",
  );
});
test("minimum quantities, availability, unlimited stock and Buy Now", async () => {
  const product = await create({
    minimumQuantity: 2,
    quantity: 0,
    subtractStock: false,
  });
  assert.equal(
    (
      await call("post", "/api/cart/buy-now", customerCookie).send({
        productId: product.id,
        quantity: 1,
      })
    ).status,
    400,
  );
  const added = await call("post", "/api/cart/buy-now", customerCookie).send({
    productId: product.id,
    quantity: 2,
  });
  assert.equal(added.status, 200);
  const future = await create({ dateAvailable: "2099-01-01" });
  assert.equal(
    (
      await call("post", "/api/cart/buy-now", customerCookie).send({
        productId: future.id,
        quantity: 1,
      })
    ).status,
    400,
  );
  const order = await call("post", "/api/orders", customerCookie).send({
    shippingAddress: address,
    paymentMethod: "credit_card",
    cartId: added.body.id,
  });
  assert.equal(order.status, 201);
  assert.equal(
    (await db.getRepository(Product).findOneBy({ id: product.id })).quantity,
    "0",
  );
});
const stockOf = async (id) =>
  (await db.getRepository(Product).findOneBy({ id })).wholesaleQuantity;
const addWholesale = (body, cookie = wholesaleCookie) =>
  call("post", "/api/cart/items", cookie).send(body);
const placeWholesale = async (...lines) => {
  await call("delete", "/api/cart", wholesaleCookie);
  for (const line of lines) {
    const added = await addWholesale(line);
    assert.equal(added.status, 200, JSON.stringify(added.body));
  }
  const order = await call("post", "/api/wholesale-orders", wholesaleCookie).send({
    shippingAddress: address,
  });
  assert.equal(order.status, 201, JSON.stringify(order.body));
  return order.body;
};
const setWholesale = (id, body, cookie = adminCookie) =>
  call("patch", "/api/wholesale-orders/" + id + "/status", cookie).send(body);
test("wholesale requests ignore stock until approval, and rejection returns it", async () => {
  const product = await create({
    quantity: 0,
    wholesaleQuantity: 4,
    wholesaleRequiresShipping: false,
    wholesaleMinimumQuantity: 2,
  });
  const tooFew = await addWholesale({ productId: product.id, quantity: 1 });
  assert.equal(tooFew.status, 400);
  const order = await placeWholesale({ productId: product.id, quantity: 10 });
  assert.equal(order.items[0].totalUnits, 60);
  assert.equal(Number(order.total), 980);
  assert.equal(await stockOf(product.id), 4);

  const path = "/api/wholesale-orders/" + order.id;
  const [line] = (await call("get", path)).body.stock;
  assert.deepEqual([line.needed, line.available, line.short], [10, 4, 6]);
  assert.ok(!("stock" in (await call("get", path, wholesaleCookie)).body));

  const short = await setWholesale(order.id, { status: "approved" });
  assert.equal(short.status, 409, JSON.stringify(short.body));
  assert.equal(short.body.errors.code, "INSUFFICIENT_STOCK");
  assert.equal(short.body.errors.stock[0].short, 6);
  assert.equal(await stockOf(product.id), 4);
  assert.equal((await call("get", path)).body.status, "pending");

  const approved = await setWholesale(order.id, { status: "approved", incrementStock: true });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(await stockOf(product.id), 0);
  assert.equal((await call("get", path)).body.stock, null);

  assert.equal((await setWholesale(order.id, { status: "processing" })).status, 200);
  assert.equal((await setWholesale(order.id, { status: "approved" })).status, 400);
  assert.equal((await setWholesale(order.id, { status: "rejected" })).status, 400);
  assert.equal((await setWholesale(order.id, { status: "rejected", adminNotes: " " })).status, 400);
  assert.equal(await stockOf(product.id), 0);
  const rejected = await setWholesale(order.id, { status: "rejected", adminNotes: "Not enough quantity" });
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  assert.equal(await stockOf(product.id), 10);
  assert.equal((await call("get", path, wholesaleCookie)).body.adminNotes, "Not enough quantity");
  assert.equal((await setWholesale(order.id, { status: "approved" })).status, 400);
});
test("wholesale approval adds up lines and option stock, and deducts once", async () => {
  const [premium, basic] = ["Premium", "Basic"].map((name) =>
    finishOption.values.find((value) => value.name === name),
  );
  const product = await create({
    wholesaleQuantity: 5,
    options: [{
      optionId: finishOption.id, name: "Finish", type: "checkbox", required: true,
      values: [
        { optionValueId: premium.id, value: "Premium", quantity: 1, subtractStock: true, price: 0 },
        { optionValueId: basic.id, value: "Basic", quantity: 50, subtractStock: true, price: 0 },
      ],
    }],
  });
  const option = product.options[0];
  const pick = (name) => ({
    productId: product.id,
    quantity: 3,
    selectedOptions: [{ optionId: option.id, valueIds: [option.values.find((v) => v.value === name).id] }],
  });
  const order = await placeWholesale(pick("Premium"), pick("Basic"));
  const { stock } = (await call("get", "/api/wholesale-orders/" + order.id)).body;
  assert.deepEqual(
    stock.map((l) => [l.option?.value ?? null, l.needed, l.available, l.short]).sort(),
    [[null, 6, 5, 1], ["Premium", 3, 1, 2], ["Basic", 3, 50, 0]].sort(),
  );
  const both = await Promise.all([1, 2].map(() =>
    setWholesale(order.id, { status: "approved", incrementStock: true })));
  assert.deepEqual(both.map((r) => r.status), [200, 200]);
  assert.equal(await stockOf(product.id), 0);
  const left = async () => Object.fromEntries(
    (await call("get", "/api/products/" + product.id + "/edit")).body.options[0].values.map((v) => [v.value, v.quantity]));
  assert.deepEqual(await left(), { Premium: 0, Basic: 47 });
  await setWholesale(order.id, { status: "rejected", adminNotes: "No" });
  assert.equal(await stockOf(product.id), 6);
  assert.deepEqual(await left(), { Premium: 3, Basic: 50 });
});
test("requests that already hold stock are not deducted again; deleted products cannot be approved", async () => {
  const product = await create({ wholesaleQuantity: 8 });
  const held = await placeWholesale({ productId: product.id, quantity: 2 });
  await db.query('UPDATE wholesale_order_requests SET "inventoryReservations" = $1 WHERE id = $2', [
    JSON.stringify([{ productId: product.id, quantity: 2, wholesale: true, productDeducted: true, optionValueIds: [] }]),
    held.id,
  ]);
  assert.equal((await setWholesale(held.id, { status: "approved" })).status, 200);
  assert.equal(await stockOf(product.id), 8);
  assert.equal((await setWholesale(held.id, { status: "delivered" })).status, 200);

  const gone = await placeWholesale({ productId: product.id, quantity: 2 });
  assert.equal((await call("delete", "/api/products/" + product.id)).status, 200);
  const refused = await setWholesale(gone.id, { status: "approved", incrementStock: true });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.errors.code, "PRODUCT_DELETED");
  assert.equal((await setWholesale(gone.id, { status: "rejected", adminNotes: "Discontinued" })).status, 200);
});
test("wholesale and retail ordering are separate, and only staff manage requests", async () => {
  // Even with these permissions a wholesaler is not staff.
  const role = await db.getRepository(Role).findOneBy({ name: "wholesaler" });
  for (const action of ["read-all", "update-status"]) {
    const permission = await db.getRepository(Permission).save({
      name: action + "-wholesale", resource: "wholesale-order-request", action,
    });
    await db.getRepository(RolePermission).save({ roleId: role.id, permissionId: permission.id });
  }
  const product = await create();
  const order = await placeWholesale({ productId: product.id, quantity: 1 });
  assert.equal((await call("get", "/api/wholesale-orders", wholesaleCookie)).status, 403);
  assert.equal((await setWholesale(order.id, { status: "approved" }, wholesaleCookie)).status, 403);
  assert.equal((await call("get", "/api/wholesale-orders")).status, 200);

  await addWholesale({ productId: product.id, quantity: 1 });
  const checkout = { shippingAddress: address, paymentMethod: "credit_card" };
  for (const [path, body] of [
    ["/api/orders", checkout],
    ["/api/payments/process", { ...checkout, cardNumber: "4111111111111111", expirationDate: "1230", cardCode: "123" }],
    ["/api/coupons/apply", { code: "ANY" }],
  ]) {
    const denied = await call("post", path, wholesaleCookie).send(body);
    assert.equal(denied.status, 403, path + " " + JSON.stringify(denied.body));
  }
  // A super admin has the permission but is not a wholesaler.
  assert.equal((await call("post", "/api/wholesale-orders").send({ shippingAddress: address })).status, 403);
});
test("one bad cart item does not block the others, but blocks checkout", async () => {
  await call("delete", "/api/cart", wholesaleCookie);
  const bad = await create();
  const good = await create();
  await addWholesale({ productId: bad.id, quantity: 1 });
  await call("patch", "/api/products/" + bad.id).send({ isActive: false });
  const added = await addWholesale({ productId: good.id, quantity: 1 });
  assert.equal(added.status, 200, JSON.stringify(added.body));
  const item = added.body.items.find((i) => i.productId === good.id);
  assert.equal((await call("put", "/api/cart/items/" + item.id, wholesaleCookie).send({ quantity: 2 })).status, 200);
  const cart = await call("get", "/api/cart", wholesaleCookie);
  assert.deepEqual(cart.body.validationErrors, [bad.title + ": Product is unavailable"]);
  const blocked = await call("post", "/api/wholesale-orders", wholesaleCookie).send({ shippingAddress: address });
  assert.equal(blocked.status, 400);
  assert.match(blocked.body.message, new RegExp(bad.title));
  await call("delete", "/api/cart", wholesaleCookie);
});
test("wholesalers see only wholesale products, wholesale prices and no stock", async () => {
  const tag = "Trade" + randomUUID().slice(0, 8);
  const cheap = await create({ title: tag + " A", price: 90, wholesalePrice: 100, wholesaleQuantity: 0, quantity: 0,
    discounts: [{ customerGroupId: wholesalerGroup.id, quantity: 2, priority: 0, price: 80 }] });
  const dear = await create({ title: tag + " B", price: 10, wholesalePrice: 900 });
  const none = await create({ title: tag + " C", wholesalePrice: undefined });
  const zero = await create({ title: tag + " D", wholesalePrice: 0 });
  const list = async (query, cookie = wholesaleCookie) => {
    const response = await call("get", "/api/products?search=" + tag + query, cookie);
    assert.equal(response.status, 200, JSON.stringify(response.body));
    return response.body;
  };
  const listed = await list("&sort=price_asc&inStock=false");
  assert.deepEqual(listed.data.map((p) => p.id), [cheap.id, dear.id]);
  assert.equal(listed.data[0].discounts.length, 1);
  for (const product of listed.data) {
    assert.equal(product.inStock, true);
    for (const key of ["quantity", "wholesaleQuantity", "stockStatus", "stockStatusId"])
      assert.ok(!(key in product), key);
  }
  assert.deepEqual((await list("&minPrice=500")).data.map((p) => p.id), [dear.id]);
  assert.ok(listed.meta.maximumPrice >= 900);
  assert.equal((await list("", customerCookie)).meta.total, 4);
  for (const hidden of [none, zero]) {
    assert.equal((await call("get", "/api/products/" + hidden.id, wholesaleCookie)).status, 404);
    assert.equal((await addWholesale({ productId: hidden.id, quantity: 1 })).status, 400);
  }
  for (const path of ["search?search=" + tag, "categories/id/" + category.id + "?limit=500", "categories/test-category/products?limit=500"]) {
    const { status, body } = await call("get", "/api/products/" + path, wholesaleCookie);
    assert.equal(status, 200, path);
    const ids = body.data.map((p) => p.id);
    assert.ok(ids.includes(cheap.id) && !ids.includes(none.id) && !ids.includes(zero.id), path);
  }
  assert.equal((await call("get", "/api/products/" + cheap.id + "/related", wholesaleCookie)).status, 200);
});
test("the legacy box quantity is ignored when the box size is sent", async () => {
  const product = await create({ boxQuantity: 12, wholesaleOrderQuantity: "1" });
  assert.equal(product.unitsPerCarton, 12);
});
test("concurrent checkouts cannot oversell", async () => {
  await call("delete", "/api/cart", customerCookie);
  const product = await create({ quantity: 1, requiresShipping: false });
  for (const cookie of [customerCookie, customer2Cookie]) {
    const cart = await call("post", "/api/cart/items", cookie).send({
      productId: product.id,
      quantity: 1,
    });
    assert.equal(cart.status, 200);
  }
  const results = await Promise.all(
    [customerCookie, customer2Cookie].map((cookie) =>
      call("post", "/api/orders", cookie).send({
        shippingAddress: address,
        paymentMethod: "credit_card",
      }),
    ),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 400]);
  assert.equal(
    (await db.getRepository(Product).findOneBy({ id: product.id })).quantity,
    "0",
  );
});
test("product deletion hides the product but keeps its nested data", async () => {
  const product = await create();
  assert.equal(
    (await call("delete", "/api/products/" + product.id)).status,
    200,
  );
  assert.equal(
    (await call("get", "/api/products/" + product.id + "/edit")).status,
    404,
  );
  const rows = await db.query(
    'SELECT count(*)::int AS count FROM product_attributes WHERE "productId" = $1',
    [product.id],
  );
  assert.equal(rows[0].count, 1);
  assert.equal(
    (await call("delete", "/api/products/" + product.id)).status,
    404,
  );
});

test("a deleted product is hidden everywhere and restores with its links", async () => {
  const download = await call("post", "/api/downloads").send({
    name: "Restore manual",
    url: "https://example.com/restore.pdf",
  });
  const related = await create();
  const product = await create({
    relatedProductIds: [related.id],
    downloadIds: [download.body.id],
  });
  const parent = await create({ relatedProductIds: [product.id] });
  const path = "/api/products/" + product.id;
  assert.equal((await call("delete", path)).status, 200);

  // Kept links must not expose the deleted product.
  assert.equal((await call("get", path, null)).status, 404);
  const parentEdit = await call("get", `/api/products/${parent.id}/edit`);
  assert.deepEqual(parentEdit.body.relatedProductIds, []);
  const inCategory = await call(
    "get",
    `/api/products/categories/id/${category.id}?limit=500`,
    null,
  );
  assert.equal(inCategory.status, 200);
  assert.ok(!inCategory.body.data.some((p) => p.id === product.id));
  const categoryDetail = await call("get", "/api/categories/" + category.id, null);
  assert.equal(categoryDetail.body.products, undefined);

  const deleted = await call(
    "get",
    "/api/products/deleted?search=" + encodeURIComponent(product.title),
  );
  assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
  assert.equal(deleted.body.meta.total, 1);
  assert.equal(deleted.body.data[0].id, product.id);
  assert.ok(deleted.body.data[0].deletedAt);
  assert.deepEqual(deleted.body.data[0].categories, [
    { id: category.id, name: category.name },
  ]);

  const restored = await call("patch", path + "/restore");
  assert.equal(restored.status, 200, JSON.stringify(restored.body));
  assert.equal(restored.body.isActive, false);
  assert.ok(restored.body.seoKeyword);
  assert.deepEqual(restored.body.categoryIds, [category.id]);
  assert.deepEqual(restored.body.relatedProductIds, [related.id]);
  assert.deepEqual(restored.body.downloadIds, [download.body.id]);
  assert.equal(restored.body.attributes.length, 1);
  const parentAfter = await call("get", `/api/products/${parent.id}/edit`);
  assert.deepEqual(parentAfter.body.relatedProductIds, [product.id]);
  assert.equal((await call("patch", path + "/restore")).status, 409);
});

test("the product list filters by active, inactive and delete status", async () => {
  const tag = "Status " + randomUUID();
  const active = await create({ title: tag + " active", price: 11 });
  const inactive = await create({
    title: tag + " inactive",
    isActive: false,
    price: 12,
  });
  const removed = await create({ title: tag + " removed", price: 13 });
  await call("delete", "/api/products/" + removed.id);
  const list = (query, cookie) =>
    call(
      "get",
      `/api/products?search=${encodeURIComponent(tag)}&sort=title_asc${query}`,
      cookie,
    );
  const adminList = (query) =>
    list(query, adminPanelLogin).set("X-Client", "admin");
  const ids = (res) => {
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.meta.total, res.body.data.length);
    return res.body.data.map((p) => p.id);
  };

  assert.deepEqual(ids(await adminList("")), [active.id, inactive.id]);
  assert.deepEqual(ids(await adminList("&status=")), [active.id, inactive.id]);
  assert.deepEqual(ids(await adminList("&active=true")), [active.id]);
  assert.deepEqual(ids(await adminList("&status=active")), [active.id]);
  assert.deepEqual(ids(await adminList("&status=inactive")), [inactive.id]);
  assert.deepEqual(ids(await adminList("&status=inactive&active=true")), [
    inactive.id,
  ]);

  const deleted = await list(`&status=delete&category=${category.id}`);
  assert.deepEqual(ids(deleted), [removed.id]);
  assert.ok(deleted.body.data[0].deletedAt);
  assert.deepEqual(deleted.body.data[0].categoryIds, [category.id]);
  assert.deepEqual(ids(await list("&status=delete&maxPrice=12")), []);

  assert.equal((await list("&status=delete", null)).status, 401);
  assert.equal((await list("&status=delete", customerCookie)).status, 403);
  assert.equal((await list("&status=unknown", null)).status, 400);
  assert.equal(
    (await list("&status=delete&status=delete", null)).status,
    400,
  );

  // Restored products move from the deleted list to the inactive list.
  await call("patch", `/api/products/${removed.id}/restore`);
  assert.deepEqual(ids(await list("&status=delete")), []);
  assert.deepEqual(ids(await adminList("&status=inactive")), [
    inactive.id,
    removed.id,
  ]);
});

test("restore rejects unknown products and titles already in use", async () => {
  assert.equal(
    (await call("patch", `/api/products/${randomUUID()}/restore`)).status,
    404,
  );
  const product = await create();
  await call("delete", "/api/products/" + product.id);
  await create({ title: product.title });
  assert.equal(
    (await call("patch", `/api/products/${product.id}/restore`)).status,
    409,
  );
});

test("only the super admin can list or restore deleted products", async () => {
  const product = await create();
  await call("delete", "/api/products/" + product.id);
  const staff = new User();
  Object.assign(staff, {
    firstname: "Test",
    lastname: "Staff",
    username: "staff",
    email: "staff@example.com",
    phone: "+14155552099",
    userRole: "manager",
  });
  staff.setPassword("test-password");
  await db.getRepository(User).save(staff);
  const staffRole = await db.getRepository(Role).save({ name: "manager" });
  await db.getRepository(UserRole).save({ userId: staff.id, roleId: staffRole.id });
  for (const action of ["read", "update"]) {
    const permission =
      (await db.getRepository(Permission).findOneBy({ resource: "product", action })) ??
      (await db.getRepository(Permission).save({
        name: action + "-product",
        resource: "product",
        action,
      }));
    await db.getRepository(RolePermission).save({
      roleId: staffRole.id,
      permissionId: permission.id,
    });
  }
  const staffCookie = await storeCookie(staff);
  // Proves the staff account works and does hold product permissions.
  assert.equal(
    (await call("get", "/api/products/form-options", staffCookie)).status,
    200,
  );
  for (const [cookie, status] of [
    [null, 401],
    [customerCookie, 403],
    [staffCookie, 403],
  ]) {
    assert.equal(
      (await call("get", "/api/products/deleted", cookie)).status,
      status,
    );
    assert.equal(
      (await call("patch", `/api/products/${product.id}/restore`, cookie))
        .status,
      status,
    );
  }
});

test("imports preserve new fields, sync images, support new columns and report row errors", async () => {
  const XLSX = require("xlsx");
  const product = await create({
    wholesaleQuantity: 27,
    wholesalePrice: 123,
    sku: "KEEP-SKU",
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      {
        title: product.title,
        price: 30,
        images: "https://example.com/import.jpg",
      },
      { title: "Invalid row", price: -5 },
      {
        title: "New imported product",
        price: 10,
        quantity: 7,
        wholesaleQuantity: 4,
        wholesalePrice: 70,
        boxQuantity: 12,
      },
    ]),
    "Products",
  );
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  const result = await call("post", "/api/products/imports").attach(
    "file",
    buffer,
    "products.xlsx",
  );
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.updated, 1);
  assert.equal(result.body.created, 1);
  assert.equal(result.body.errors.length, 1);
  const edit = await call("get", "/api/products/" + product.id + "/edit");
  assert.equal(edit.body.wholesaleQuantity, 27);
  assert.equal(Number(edit.body.wholesalePrice), 123);
  assert.equal(edit.body.sku, "KEEP-SKU");
  assert.equal(edit.body.attributes.length, 1);
  assert.equal(edit.body.mainImage, "https://example.com/import.jpg");
  assert.equal(edit.body.imageDetails.length, 1);
});
test("product listing sorts globally before pagination", async () => {
  const uniqueCategory = await db
    .getRepository(Category)
    .save({ name: "Sort Category", slug: "sort-category" });
  const products = [];
  for (const price of [90, 10, 50])
    products.push(await create({ price, categoryIds: [uniqueCategory.id] }));
  const first = await call(
    "get",
    "/api/products?category=" +
      uniqueCategory.id +
      "&sort=price_asc&limit=1&page=1",
    null,
  );
  const second = await call(
    "get",
    "/api/products?category=" +
      uniqueCategory.id +
      "&sort=price_asc&limit=1&page=2",
    null,
  );
  assert.equal(first.body.data[0].id, products[1].id);
  assert.equal(second.body.data[0].id, products[2].id);
});
test("uploads use unique filenames and reject unsupported files and excessive counts", async () => {
  const image = Buffer.from("89504e470d0a1a0a", "hex");
  const first = await call("post", "/api/uploads/image", customerCookie).attach(
    "file",
    image,
    { filename: "image.png", contentType: "image/png" },
  );
  const second = await call(
    "post",
    "/api/uploads/image",
    customerCookie,
  ).attach("file", image, { filename: "image.png", contentType: "image/png" });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.notEqual(first.body.filename, second.body.filename);
  assert.equal(
    (
      await call("post", "/api/uploads/image", customerCookie).attach(
        "file",
        Buffer.from("bad"),
        "bad.txt",
      )
    ).status,
    400,
  );
  let excessive = call("post", "/api/uploads/images", customerCookie);
  for (let i = 0; i < 11; i++)
    excessive = excessive.attach("images", image, {
      filename: i + ".png",
      contentType: "image/png",
    });
  assert.equal((await excessive).status, 400);
});
test("downloads can be uploaded, linked, listed and accessed only by admin or paid buyer", async () => {
  const uploaded = await call("post", "/api/downloads/upload")
    .field("name", "Manual.pdf")
    .attach("file", Buffer.from("%PDF-1.4\nTest manual\n%%EOF"), {
      filename: "manual.pdf",
      contentType: "application/pdf",
    });
  assert.equal(uploaded.status, 201, JSON.stringify(uploaded.body));
  assert.equal(uploaded.body.storagePath, undefined);
  assert.equal((await call("get", uploaded.body.url)).status, 200);
  assert.equal((await call("get", uploaded.body.url, null)).status, 401);
  assert.equal(
    (await call("get", uploaded.body.url, customerCookie)).status,
    403,
  );
  const product = await create({
    downloadIds: [uploaded.body.id],
    requiresShipping: false,
  });
  await call("delete", "/api/cart", customerCookie);
  await call("post", "/api/cart/items", customerCookie).send({
    productId: product.id,
    quantity: 1,
  });
  const order = await call("post", "/api/orders", customerCookie).send({
    shippingAddress: address,
    paymentMethod: "credit_card",
  });
  assert.equal(order.status, 201);
  const { Order } = require("../src/entities/order.entity");
  await db
    .getRepository(Order)
    .update(order.body.id, { paymentStatus: "completed" });
  const buyer = await call("get", uploaded.body.url, customerCookie);
  assert.equal(buyer.status, 200, JSON.stringify(buyer.body));
  assert.equal(
    (await call("get", uploaded.body.url, customer2Cookie)).status,
    403,
  );
});
test("payment checkout charges server prices, keeps the cart when declined and prevents duplicate charges", async () => {
  const SDK = require("authorizenet");
  const original = SDK.APIControllers.CreateTransactionController;
  let responseCode = "2",
    charges = 0,
    chargedAmount;
  SDK.APIControllers.CreateTransactionController = class {
    constructor(json) {
      chargedAmount = json.createTransactionRequest.transactionRequest.amount;
    }
    setEnvironment() {}
    execute(cb) {
      charges++;
      cb();
    }
    getResponse() {
      return {
        transactionResponse: {
          responseCode,
          authCode: "TEST",
          transId: "TEST-" + charges,
          accountNumber: "XXXX1111",
          accountType: "Visa",
          errors:
            responseCode === "2"
              ? [{ errorCode: "2", errorText: "Declined" }]
              : undefined,
        },
        messages: {
          resultCode: "Ok",
          message: [{ code: "I00001", text: "Successful." }],
        },
      };
    }
  };
  try {
    await call("delete", "/api/cart", customerCookie);
    const product = await create({ price: 30, requiresShipping: false });
    await call("post", "/api/cart/items", customerCookie).send({
      productId: product.id,
      quantity: 2,
    });
    const paymentData = {
      cardNumber: "4111111111111111",
      expirationDate: "12/29",
      cardCode: "123",
      amount: 1,
    };
    const declined = await call(
      "post",
      "/api/payments/process",
      customerCookie,
    ).send({
      ...paymentData,
      shippingAddress: address,
      paymentMethod: "credit_card",
    });
    assert.equal(declined.status, 400, JSON.stringify(declined.body));
    assert.equal(declined.body.orderId, undefined);
    assert.equal(Number(chargedAmount), 60);
    assert.equal(
      (await db.getRepository(Product).findOneBy({ id: product.id })).quantity,
      "20",
    );
    responseCode = "1";
    const paid = await call(
      "post",
      "/api/payments/process",
      customerCookie,
    ).send({
      ...paymentData,
      shippingAddress: address,
      paymentMethod: "credit_card",
    });
    assert.equal(paid.status, 200, JSON.stringify(paid.body));
    assert.equal(paid.body.payment.status, "completed");
    assert.equal(paid.body.order.paymentStatus, "completed");
    const again = await call(
      "post",
      "/api/payments/process",
      customerCookie,
    ).send({ ...paymentData, orderId: paid.body.orderId });
    assert.equal(again.status, 409);
    assert.equal(charges, 2);
    assert.equal(
      (
        await call(
          "post",
          "/api/orders/" + paid.body.orderId + "/cancel",
          customerCookie,
        ).send({})
      ).status,
      400,
    );
    assert.equal(
      (
        await call(
          "put",
          "/api/orders/" + paid.body.orderId + "/payment-status",
          customer2Cookie,
        ).send({ paymentStatus: "completed" })
      ).status,
      403,
    );
  } finally {
    SDK.APIControllers.CreateTransactionController = original;
  }
});
test("unknown payment outcomes remain processing and cannot be charged or cancelled again", async () => {
  const SDK = require("authorizenet");
  const original = SDK.APIControllers.CreateTransactionController;
  SDK.APIControllers.CreateTransactionController = class {
    setEnvironment() {}
    execute() {
      throw new Error("Simulated transport interruption");
    }
  };
  try {
    await call("delete", "/api/cart", customerCookie);
    const product = await create();
    await call("post", "/api/cart/items", customerCookie).send({
      productId: product.id,
      quantity: 1,
    });
    const data = {
      cardNumber: "4111111111111111",
      expirationDate: "12/29",
      cardCode: "123",
    };
    const result = await call(
      "post",
      "/api/payments/process",
      customerCookie,
    ).send({ ...data, shippingAddress: address, paymentMethod: "credit_card" });
    assert.equal(result.status, 502);
    assert.ok(result.body.orderId);
    const retry = await call(
      "post",
      "/api/payments/process",
      customerCookie,
    ).send({ ...data, amount: 1, orderId: result.body.orderId });
    assert.equal(retry.status, 409);
    assert.equal(
      (
        await call(
          "post",
          "/api/orders/" + result.body.orderId + "/cancel",
          customerCookie,
        ).send({})
      ).status,
      400,
    );
  } finally {
    SDK.APIControllers.CreateTransactionController = original;
  }
});


test("editor/download metadata is blocked for seeded shoppers with product read permission", async () => {
 const product = await create();
 assert.equal((await call("get", "/api/products/" + product.id + "/edit", customerCookie)).status, 403);
 assert.equal((await call("get", "/api/downloads", customerCookie)).status, 403);
 assert.equal((await call("get", "/api/products/not-a-uuid", null)).status, 400);
});

test("option edits preserve IDs; date and signed adjustments are validated at checkout", async () => {
 await call("delete", "/api/cart", customerCookie);
 const product = await create({
  options: [
   { optionId: finishOption.id, name: "Finish", type: "checkbox", required: true, values: [{ optionValueId: finishOption.values.find(value => value.name === "Basic").id, value: "Basic", quantity: 10, pricePrefix: "-", price: 2, pointsPrefix: "-", points: 1, weightPrefix: "+", weight: 0.5 }] },
   { optionId: deliveryDateOption.id, name: "Delivery date", type: "date", required: true, values: [] }
  ],
  discounts: [{ customerGroupId: customerGroup.id, quantity: 2, priority: 1, price: 16, dateStart: "2020-01-01", dateEnd: "2099-01-01" },
   { customerGroupId: customerGroup.id, quantity: 2, priority: 0, price: 15 },
   { customerGroupId: customerGroup.id, quantity: 2, priority: 0, price: 1, dateEnd: "2020-01-01" }]
 });
 const choice = product.options.find(o => o.type === "checkbox"), date = product.options.find(o => o.type === "date");
 assert.equal(Object.hasOwn(choice.values[0], "points"), false);
 assert.equal(Object.hasOwn(choice.values[0], "pointsPrefix"), false);
 const options = product.options.map(o => ({ id: o.id, optionId: o.optionId, name: o.name, type: o.type, required: o.required, sortOrder: o.sortOrder, values: o.values }));
 const edit = await call("patch", "/api/products/" + product.id).send({ options });
 assert.equal(edit.status, 200, JSON.stringify(edit.body));
 assert.equal(edit.body.options.find(o => o.type === "checkbox").values[0].id, choice.values[0].id);
 const selectedOptions = [{ optionId: choice.id, valueIds: [choice.values[0].id] }, { optionId: date.id, text: "2026-02-30" }];
 assert.equal((await call("post", "/api/cart/items", customerCookie).send({ productId: product.id, quantity: 2, selectedOptions })).status, 400);
 selectedOptions[1].text = "2026-12-25";
 const added = await call("post", "/api/cart/items", customerCookie).send({ productId: product.id, quantity: 2, selectedOptions });
 assert.equal(added.status, 200, JSON.stringify(added.body));
 assert.equal(Number(added.body.items[0].price), 13);
 const selectedChoice = added.body.items[0].selectedOptions.find(o => o.optionId === choice.id);
 assert.equal(selectedChoice.priceAdjustment, -2);
 assert.equal(selectedChoice.weightAdjustment, 0.5);
 assert.equal(Object.hasOwn(selectedChoice, "pointsAdjustment"), false);
});

test("cart fetch refreshes current prices and reports unavailable items without blocking removal", async () => {
 await call("delete", "/api/cart", customerCookie);
 const product = await create();
 await call("post", "/api/cart/items", customerCookie).send({ productId: product.id, quantity: 1 });
 await call("patch", "/api/products/" + product.id).send({ price: 25 });
 let cart = await call("get", "/api/cart", customerCookie);
 assert.equal(Number(cart.body.items[0].price), 25);
 await call("patch", "/api/products/" + product.id).send({ isActive: false });
 cart = await call("get", "/api/cart", customerCookie);
 assert.equal(cart.status, 200);
 assert.equal(cart.body.validationErrors.length, 1);
 assert.equal((await call("delete", "/api/cart/items/" + cart.body.items[0].id, customerCookie)).status, 200);
});
