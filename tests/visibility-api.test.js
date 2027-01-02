// What shoppers may see and change compared with the admin panel.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const request = require("supertest");

// Never use the application's configured database for integration tests.
const url = process.env.VISIBILITY_TEST_DATABASE_URL;
if (!url || !/^postgres(?:ql)?:\/\/[^/]+\/desimore_visibility_test(?:\?.*)?$/.test(url))
  throw new Error("Set VISIBILITY_TEST_DATABASE_URL to an isolated desimore_visibility_test database");
process.env.DATABASE_URL = url;
process.env.DB_SSL = "false";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "visibility-integration-test-only";
process.env.JWT_REFRESH_SECRET = "visibility-integration-refresh-only";
process.env.UPLOAD_DIR = ".test-visibility-uploads";
process.env.DOWNLOAD_DIR = ".test-visibility-downloads";
const { AppDataSource: db } = require("../src/data-source");
const { User } = require("../src/entities/user.entity");
const { Role } = require("../src/entities/role.entity");
const { UserRole } = require("../src/entities/user-role.entity");
const { Product } = require("../src/entities/product.entity");
const { ProductDiscount } = require("../src/entities/product-discount.entity");
const { Category } = require("../src/entities/category.entity");
const { ParentCategory } = require("../src/entities/parent-category.entity");
const { CustomerGroup } = require("../src/entities/customer-group.entity");
const { StockStatus } = require("../src/entities/stock-status.entity");
const { FAQ } = require("../src/entities/faq.entity");
const { Review } = require("../src/entities/review.entity");
const { Country } = require("../src/entities/country.entity");
const { Zone } = require("../src/entities/zone.entity");
const { Store } = require("../src/entities/store.entity");
const { SeoUrl } = require("../src/entities/seo-url.entity");
const { SystemLanguage } = require("../src/entities/system-language.entity");
const { storeCookie, adminPanelCookie } = require("./helpers/session");
const app = require("../src/app").default;

let guest, shopper, wholesaler, adminInStore, admin;
let retailGroup, wholesaleGroup, otherGroup, parent, category, hiddenCategory;
let active, inactive, stockStatus, language, counter = 0;

const repo = (entity) => db.getRepository(entity);
const client = (cookie, headers = {}) => (method, path) => {
  const req = request(app)[method](path).set(headers);
  return cookie ? req.set("Cookie", cookie) : req;
};
const addUser = (userRole) => {
  const n = ++counter;
  const user = Object.assign(new User(), {
    firstname: "Test", lastname: "User", username: "user" + n,
    email: `user${n}@example.test`, phone: "+1415555" + (1000 + n), userRole,
  });
  user.setPassword("correct-password");
  return repo(User).save(user);
};
const addProduct = async (data = {}) =>
  repo(Product).save(repo(Product).create({
    title: "Product " + randomUUID(), summary: "Summary", price: 20, quantity: "50",
    wholesalePrice: 9, wholesaleQuantity: 40, inStock: true, isActive: true, images: [],
    package: {}, categories: [category], stockStatusId: stockStatus.id, ...data,
  }));
const ok = async (req) => {
  const res = await req;
  assert.ok(res.status < 300, res.status + " " + JSON.stringify(res.body));
  return res.body;
};
const ids = (rows) => rows.map((row) => row.id).sort();
const wholesaleKeys = (value) => Object.keys(value).filter((key) => key.startsWith("wholesale"));

before(async () => {
  await db.initialize();
  await db.dropDatabase();
  await db.synchronize();
  [retailGroup, wholesaleGroup, otherGroup] = await repo(CustomerGroup).save([
    { name: "Customer", sortOrder: 0 }, { name: "Wholesaler", sortOrder: 1 }, { name: "VIP", sortOrder: 2 },
  ]);
  const role = await repo(Role).save({ name: "wholesaler" });
  language = await repo(SystemLanguage).save({ languageName: "English", code: "en", locale: "en", status: true, isDefault: true });
  stockStatus = await repo(StockStatus).save({ name: "In Stock" });
  parent = await repo(ParentCategory).save({ name: "Parent", description: "Old", image: "old.png" });
  [category, hiddenCategory] = await repo(Category).save([
    { name: "Shown", slug: "shown", isActive: true, parentCategory: parent },
    { name: "Hidden", slug: "hidden", isActive: false, parentCategory: parent },
  ]);
  active = await addProduct({ categories: [category, hiddenCategory] });
  inactive = await addProduct({ isActive: false });
  await repo(ProductDiscount).save([[retailGroup, 15], [wholesaleGroup, 8], [otherGroup, 12]].map(
    ([group, price]) => ({ productId: active.id, customerGroupId: group.id, quantity: 2, price })));

  const wholesaleUser = await addUser("wholesaler");
  await repo(UserRole).save({ userId: wholesaleUser.id, roleId: role.id });
  const su = await addUser("su");
  guest = client();
  shopper = client(await storeCookie(await addUser("customer")));
  wholesaler = client(await storeCookie(wholesaleUser));
  adminInStore = client(await storeCookie(su));
  admin = client(await adminPanelCookie(su), { "X-Client": "admin" });
});
after(async () => {
  if (db.isInitialized) await db.destroy();
  for (const dir of [process.env.UPLOAD_DIR, process.env.DOWNLOAD_DIR])
    fs.rmSync(dir, { recursive: true, force: true });
});

test("inactive products are hidden in the store, whatever filter is sent", async () => {
  for (const visitor of [guest, shopper, wholesaler, adminInStore]) {
    for (const query of ["", "?status=inactive", "?active=false", "?status="])
      assert.deepEqual(ids((await ok(visitor("get", "/api/products" + query))).data), [active.id]);
    for (const path of ["", "/related"])
      assert.equal((await visitor("get", `/api/products/${inactive.id}${path}`)).status, 404);
    await ok(visitor("get", "/api/products/" + active.id));
  }
  assert.equal((await shopper("post", "/api/wishlist/" + inactive.id)).status, 404);
});

test("the admin panel still gets inactive products", async () => {
  assert.deepEqual(ids((await ok(admin("get", "/api/products"))).data), ids([active, inactive]));
  assert.deepEqual(ids((await ok(admin("get", "/api/products?status=inactive"))).data), [inactive.id]);
  assert.deepEqual(ids((await ok(admin("get", "/api/products?active=true"))).data), [active.id]);
  assert.equal((await ok(admin("get", "/api/products/" + inactive.id))).isActive, false);
});

test("the admin header alone gives no access", async () => {
  const fake = client(undefined, { "X-Client": "admin" });
  const storeLogin = client(await storeCookie(await addUser("su")), { "X-Client": "admin" });
  for (const path of ["products", "products/" + inactive.id, "categories/names",
    "categories/" + hiddenCategory.id, "parent-categories/" + parent.id, "faqs"])
    for (const visitor of [fake, storeLogin])
      assert.equal((await visitor("get", "/api/" + path)).status, 401, path);
});

test("a broken or expired store login browses as a guest", async () => {
  const user = await addUser("wholesaler");
  const ended = await storeCookie(user);
  await db.query('DELETE FROM user_sessions WHERE "userId" = $1', [user.id]);
  for (const cookie of ["accessToken=broken", "refreshToken=broken", ended]) {
    const product = await ok(client(cookie)("get", "/api/products/" + active.id));
    assert.deepEqual(wholesaleKeys(product), []);
  }
});

test("wholesale fields go only to wholesalers and the admin panel", async () => {
  const paths = ["products", "products/search?search=Product", `products/categories/id/${category.id}`,
    "products/categories/shown/products"];
  const read = async (visitor) => [
    await ok(visitor("get", "/api/products/" + active.id)),
    ...(await Promise.all(paths.map(async (path) =>
      (await ok(visitor("get", "/api/" + path))).data.find((p) => p.id === active.id)))),
  ];
  for (const visitor of [guest, shopper, adminInStore])
    for (const product of await read(visitor)) {
      assert.deepEqual(wholesaleKeys(product), []);
      assert.equal(Number(product.price), 20);
    }
  for (const visitor of [wholesaler, admin])
    for (const product of await read(visitor)) {
      assert.equal(Number(product.wholesalePrice), 9);
      // Only the admin panel gets stock amounts.
      assert.equal(product.wholesaleQuantity, visitor === admin ? 40 : undefined);
    }
});

test("product details list only the viewer's own group discounts", async () => {
  const vip = await addUser("customer");
  await repo(User).update(vip.id, { customerGroupId: otherGroup.id });
  const groups = async (visitor) =>
    (await ok(visitor("get", "/api/products/" + active.id))).discounts.map((d) => d.customerGroupId).sort();
  assert.deepEqual(await groups(guest), [retailGroup.id]);
  assert.deepEqual(await groups(shopper), [retailGroup.id]);
  assert.deepEqual(await groups(wholesaler), [wholesaleGroup.id]);
  assert.deepEqual(await groups(client(await storeCookie(vip))), [otherGroup.id]);
  assert.equal((await groups(admin)).length, 3);
});

test("cart, wishlist and own reviews do not reveal wholesale prices to shoppers", async () => {
  const cartAdd = { productId: active.id, quantity: 2 };
  const visits = async (visitor) => {
    const wishlist = await ok(visitor("post", "/api/wishlist/" + active.id));
    const moved = await ok(visitor("post", `/api/wishlist/items/${wishlist.items[0].id}/move-to-cart`));
    await ok(visitor("delete", "/api/cart"));
    const added = await ok(visitor("post", "/api/cart/items").send(cartAdd));
    const updated = await ok(visitor("put", "/api/cart/items/" + added.items[0].id).send({ quantity: 3 }));
    const fetched = await ok(visitor("get", "/api/cart"));
    return { wishlists: [wishlist], carts: [moved.cart, added, updated, fetched] };
  };
  const retail = await visits(shopper);
  for (const holder of [...retail.wishlists, ...retail.carts]) {
    assert.deepEqual(wholesaleKeys(holder), []);
    assert.equal(holder.items[0].product.id, active.id);
    assert.deepEqual(wholesaleKeys(holder.items[0].product), []);
  }
  // Hiding fields does not change what is charged or saved.
  assert.equal(Number(retail.carts[1].items[0].price), 15);
  assert.deepEqual(retail.carts[1].items[0].product.discounts.map((d) => d.customerGroupId), [retailGroup.id]);
  const saved = await repo(Product).findOne({ where: { id: active.id }, relations: { discounts: true } });
  assert.equal(Number(saved.wholesalePrice), 9);
  assert.equal(saved.discounts.length, 3);

  await ok(shopper("post", "/api/reviews/product/" + active.id).send({ title: "T", text: "X", rating: 5 }));
  const mine = await ok(shopper("get", "/api/reviews/mine"));
  assert.equal(mine.data[0].product.id, active.id);
  assert.deepEqual(wholesaleKeys(mine.data[0].product), []);

  const trade = await visits(wholesaler);
  for (const cart of trade.carts) {
    assert.ok(cart.wholesaleSummary);
    assert.equal(Number(cart.items[0].product.wholesalePrice), 9);
  }
  assert.equal(Number(trade.wishlists[0].items[0].product.wholesalePrice), 9);
});

test("inactive categories are hidden in the store and category pages list no products", async () => {
  const names = async (visitor) => ids(await ok(visitor("get", "/api/categories/names")));
  const inParent = async (visitor, path = "") =>
    ids((await ok(visitor("get", `/api/parent-categories/${parent.id}${path}`))).categories);
  for (const visitor of [guest, shopper, adminInStore]) {
    assert.equal((await visitor("get", "/api/categories/" + hiddenCategory.id)).status, 404);
    assert.deepEqual(await names(visitor), [category.id]);
    assert.deepEqual(await inParent(visitor), [category.id]);
    assert.deepEqual(await inParent(visitor, "/categories"), [category.id]);
  }
  const both = ids([category, hiddenCategory]);
  assert.deepEqual(await names(admin), both);
  assert.deepEqual(await inParent(admin), both);
  assert.deepEqual(await inParent(admin, "/categories"), both);
  const shown = await ok(guest("get", "/api/categories/" + category.id));
  assert.equal(shown.products, undefined);
  assert.equal(shown.parentCategory.id, parent.id);
  assert.equal((await ok(admin("get", "/api/categories/" + hiddenCategory.id))).isActive, false);
});

test("the store category list has only active categories with products, counted by price", async () => {
  const [full, , offSale] = await repo(Category).save([
    { name: "Listed full", slug: "listed-full", isActive: true },
    { name: "Listed empty", slug: "listed-empty", isActive: true },
    { name: "Listed off sale", slug: "listed-off-sale", isActive: true },
    { name: "Listed hidden", slug: "listed-hidden", isActive: false },
  ]);
  await addProduct({ categories: [full], price: 10, wholesalePrice: 5 });
  await addProduct({ categories: [full], price: 30, wholesalePrice: 0 });
  await addProduct({ categories: [full, offSale], isActive: false });
  const removed = await addProduct({ categories: [full, offSale] });
  await repo(Product).softDelete(removed.id);

  const list = async (visitor, query = "") => {
    const { data, meta } = await ok(visitor("get", "/api/categories?search=Listed" + query));
    assert.equal(meta.total, data.length);
    return data.map((row) => [row.id, row.productCount]);
  };
  for (const visitor of [guest, shopper, adminInStore]) {
    assert.deepEqual(await list(visitor), [[full.id, 2]]);
    assert.deepEqual(await list(visitor, "&minPrice=&maxPrice="), [[full.id, 2]]);
    assert.deepEqual(await list(visitor, "&maxPrice=10"), [[full.id, 1]]);
    assert.deepEqual(await list(visitor, "&minPrice=10&maxPrice=30"), [[full.id, 2]]);
    assert.deepEqual(await list(visitor, "&minPrice=31"), []);
  }
  // Wholesalers are counted and filtered by wholesale price.
  assert.deepEqual(await list(wholesaler), [[full.id, 1]]);
  assert.deepEqual(await list(wholesaler, "&maxPrice=5"), [[full.id, 1]]);
  assert.deepEqual(await list(wholesaler, "&minPrice=10"), []);
  for (const query of ["minPrice=abc", "maxPrice=-1", "minPrice=5&maxPrice=2"])
    assert.equal((await guest("get", "/api/categories?" + query)).status, 400);
});

test("inactive FAQs are shown only in the admin panel", async () => {
  const [shown, hidden] = await repo(FAQ).save([
    { title: "Shown", description: "A", sortOrder: 0, isActive: true },
    { title: "Hidden", description: "B", sortOrder: 1, isActive: false },
  ]);
  for (const visitor of [guest, adminInStore]) {
    const list = await ok(visitor("get", "/api/faqs"));
    assert.deepEqual(ids(list.data), [shown.id]);
    assert.equal(list.meta.total, 1);
    assert.equal((await visitor("get", "/api/faqs/" + hidden.id)).status, 404);
  }
  assert.equal((await ok(admin("get", "/api/faqs"))).meta.total, 2);
  await ok(admin("get", "/api/faqs/" + hidden.id));
});

test("only an admin can hide or show a review", async () => {
  const mine = (id) => "/api/reviews/mine/" + id;
  const { data: review } = await ok(shopper("post", "/api/reviews/product/" + active.id)
    .send({ title: "T", text: "X", rating: 4, isActive: false }));
  assert.equal(review.isActive, true);
  assert.equal((await ok(shopper("put", mine(review.id)).send({ isActive: false }))).isActive, true);

  await ok(admin("put", "/api/reviews/" + review.id).send({ isActive: false }));
  const edited = await ok(shopper("put", mine(review.id)).send({ text: "Edited", isActive: true }));
  assert.equal(edited.text, "Edited");
  assert.equal(edited.isActive, false);
  assert.equal((await repo(Review).findOneBy({ id: review.id })).isActive, false);
  await ok(admin("put", "/api/reviews/" + review.id).send({ isActive: true }));
  await ok(shopper("delete", mine(review.id)));
});

test("parent category requests cannot overwrite another record", async () => {
  const created = await ok(admin("post", "/api/parent-categories")
    .send({ id: parent.id, name: "New", description: "D", image: "new.png" }));
  assert.notEqual(created.id, parent.id);
  assert.equal(created.image, "new.png");
  const updated = await ok(admin("put", "/api/parent-categories/" + created.id)
    .send({ id: parent.id, name: "Renamed", categories: [], createdAt: "2000-01-01" }));
  assert.equal(updated.id, created.id);
  assert.equal(updated.description, "D");
  assert.ok(!updated.createdAt.startsWith("2000"));
  const untouched = await repo(ParentCategory).findOne({ where: { id: parent.id }, relations: { categories: true } });
  assert.equal(untouched.name, "Parent");
  assert.equal(untouched.categories.length, 2);
  assert.equal(await repo(ParentCategory).count(), 2);
});

test("a zone's country and a store's or SEO URL's language cannot be cleared", async () => {
  const country = await repo(Country).save(repo(Country).create({ name: "India", isoCode2: "IN", isoCode3: "IND", status: true }));
  const zone = await repo(Zone).save({ name: "Goa", code: "GA", status: true, countryId: country.id });
  const store = await repo(Store).save({ name: "S", storeOwner: "O", address: "A", email: "s@example.test",
    telephone: "1", url: "https://s.example", languageId: language.id });
  const seo = await repo(SeoUrl).save({ query: "page=1", keyword: "page-one", store: "S", language: "English", languageId: language.id });
  for (const [entity, id, method, path, field, otherChange] of [
    [Zone, zone.id, "put", "zones", "countryId", { name: "Renamed" }],
    [Store, store.id, "patch", "stores", "languageId", { name: "Renamed" }],
    [SeoUrl, seo.id, "put", "seo-urls", "languageId", { keyword: "renamed" }],
  ]) {
    const before = (await repo(entity).findOneBy({ id }))[field];
    const send = (body) => admin(method, `/api/${path}/${id}`).send(body);
    const res = await send({ [field]: null });
    assert.equal(res.status, 400, path + " " + JSON.stringify(res.body));
    // Leaving the field out still works and keeps the value.
    await ok(send(otherChange));
    assert.equal((await repo(entity).findOneBy({ id }))[field], before);
  }
});

test("shoppers can upload 20 images an hour; staff are not limited", async () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const upload = (visitor) => visitor("post", "/api/uploads/image").attach("file", png, "a.png");
  // A rejected file does not use up the allowance.
  assert.equal((await shopper("post", "/api/uploads/image").attach("file", Buffer.from("x"), "a.txt")).status, 400);
  for (let i = 0; i < 20; i++) await ok(upload(shopper));
  const blocked = await upload(shopper);
  assert.equal(blocked.status, 429);
  assert.match(blocked.body.message, /Too many uploads/);
  await ok(upload(wholesaler));
  for (let i = 0; i < 21; i++) await ok(upload(admin));
});
