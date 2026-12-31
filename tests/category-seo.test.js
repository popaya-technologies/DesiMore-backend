const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { AppDataSource: db } = require("../src/data-source");
const { Category } = require("../src/entities/category.entity");
const { ParentCategory } = require("../src/entities/parent-category.entity");
const { Page } = require("../src/entities/page.entity");
const { SeoUrl } = require("../src/entities/seo-url.entity");
const { SystemLanguage } = require("../src/entities/system-language.entity");
const { validate } = require("class-validator");
const { plainToInstance } = require("class-transformer");
const { CreateProductDto } = require("../src/dto/product.dto");

// In-memory tables, so no database is needed. Repositories are replaced before
// the controller is loaded, because it keeps references to them.
const tables = new Map();
const matches = (row, where) =>
  Object.entries(where).every(([key, value]) => row[key] === value);
db.getRepository = db.manager.getRepository = (entity) => ({
  create: (row) => ({ ...row }),
  find: async ({ where = {} } = {}) =>
    tables.get(entity).filter((row) => matches(row, where)),
  findOne: async ({ where = {} } = {}) => {
    const row = tables.get(entity).find((item) => matches(item, where));
    return row ? { ...row } : null;
  },
  delete: async (where) => {
    tables.set(entity, tables.get(entity).filter((row) => !matches(row, where)));
  },
  remove: async ({ id }) => {
    if (id === "in-use") throw Object.assign(new Error("in use"), { code: "23503" });
    tables.set(entity, tables.get(entity).filter((row) => row.id !== id));
  },
  save: async (row) => {
    const rows = tables.get(entity);
    row.id ??= `${entity.name}-${rows.length + 1}`;
    const index = rows.findIndex((item) => item.id === row.id);
    if (index < 0) rows.push({ ...row });
    else rows[index] = { ...row };
    return row;
  },
});
// Like a database transaction: a failure puts every table back.
db.transaction = async (work) => {
  const before = [...tables].map(([entity, rows]) => [entity, rows.map((row) => ({ ...row }))]);
  try {
    return await work(db.manager);
  } catch (error) {
    for (const [entity, rows] of before) tables.set(entity, rows);
    throw error;
  }
};
const { CategoryController } = require("../src/controllers/category.controller");

const call = async (handler, body, id) => {
  const res = { status(code) { this.code = code; return this; }, json(data) { this.body = data; }, send() {} };
  await handler({ body, params: { id } }, res);
  return res;
};
const create = (body) => call(CategoryController.createCategory, body);
const update = (id, body) => call(CategoryController.updateCategory, body, id);

beforeEach(() => {
  for (const entity of [Category, ParentCategory, Page, SeoUrl]) tables.set(entity, []);
  tables.set(SystemLanguage, [
    { id: "en", languageName: "English", languageCode: "en", isDefault: true, status: true, isActive: true },
  ]);
});

test("a category can be created with only a name", async () => {
  for (const [name, seo] of [
    ["Rice & Flour", {}],
    ["Dal", { keyword: "", metaTitle: " " }],
    ["Tea", { keyword: null, metaTitle: null }],
  ]) {
    const result = await create({ name, ...seo });
    assert.equal(result.code, 201, JSON.stringify(result.body));
    assert.equal(result.body.metaTitle, name);
  }
  assert.deepEqual(
    tables.get(SeoUrl).map((row) => row.keyword),
    ["rice-flour", "dal", "tea"],
  );
});

test("generated keywords skip used and reserved ones", async () => {
  tables.get(SeoUrl).push({ id: "s", query: "product_id=1", keyword: "rice", store: "Default", language: "English", languageId: "en" });
  tables.get(Page).push({ id: "p", slug: "rice-2" });
  tables.get(Category).push({ id: "c", name: "Other", keyword: "rice-3" });
  assert.equal((await create({ name: "Rice" })).body.keyword, "rice-4");
  assert.equal((await create({ name: "Store" })).body.keyword, "store-2");
});

test("sent keywords are still checked", async () => {
  assert.equal((await create({ name: "A", keyword: "Not Valid" })).code, 400);
  assert.equal((await create({ name: "A", keyword: 5 })).code, 400);
  assert.equal((await create({ name: "A", keyword: "same" })).code, 201);
  assert.equal((await create({ name: "B", keyword: "same" })).code, 409);
});

test("editing fills empty SEO fields and keeps a saved keyword", async () => {
  tables.get(Category).push(
    { id: "empty", name: "Whole Spices", keyword: null, metaTitle: null },
    { id: "saved", name: "Snacks", keyword: "my-snacks", metaTitle: "Buy snacks" },
  );
  const untouched = await update("empty", { displayOrder: 2 });
  assert.equal(untouched.code, 200, JSON.stringify(untouched.body));
  assert.equal(untouched.body.keyword, null);
  const filled = await update("empty", { name: "Whole Spices", keyword: "", metaTitle: "" });
  assert.equal(filled.code, 200, JSON.stringify(filled.body));
  assert.equal(filled.body.keyword, "whole-spices");
  assert.equal(filled.body.metaTitle, "Whole Spices");
  const again = await update("empty", { keyword: "whole-spices" });
  assert.equal(again.code, 200, JSON.stringify(again.body));
  const kept = await update("saved", { name: "New name", keyword: "", metaTitle: "Buy snacks" });
  assert.equal(kept.body.keyword, "my-snacks");
  assert.equal(kept.body.metaTitle, "Buy snacks");
});

test("nothing is saved when the SEO URL cannot be saved", async () => {
  tables.get(Category).push({ id: "old", name: "Old", keyword: null });
  tables.set(SystemLanguage, []);
  const created = await create({ name: "New", keyword: "new" });
  assert.equal(created.code, 400, JSON.stringify(created.body));
  assert.equal(created.body.message, "Create an enabled default language first");
  assert.deepEqual(tables.get(Category).map((row) => row.name), ["Old"]);
  const updated = await update("old", { name: "Changed", keyword: "changed" });
  assert.equal(updated.code, 400);
  assert.equal(tables.get(Category)[0].name, "Old");
});

test("deleting a category removes its SEO URL, or keeps both when it fails", async () => {
  for (const id of ["free", "in-use"]) {
    tables.get(Category).push({ id, name: id, keyword: id });
    tables.get(SeoUrl).push({ id, query: `category_id=${id}`, keyword: id, store: "Default", language: "English" });
  }
  assert.equal((await call(CategoryController.deleteCategory, {}, "free")).code, 204);
  const refused = await call(CategoryController.deleteCategory, {}, "in-use");
  assert.equal(refused.code, 409);
  assert.match(refused.body.message, /deleted products still use it/);
  assert.deepEqual(tables.get(Category).map((row) => row.id), ["in-use"]);
  assert.deepEqual(tables.get(SeoUrl).map((row) => row.id), ["in-use"]);
});

test("a keyword used by a page is rejected before saving", async () => {
  tables.get(Page).push({ id: "p", slug: "about-us" });
  tables.get(Category).push({ id: "c", name: "Old", keyword: "old" });
  for (const result of [
    await create({ name: "New", keyword: "about-us" }),
    await update("c", { keyword: "about-us" }),
  ]) {
    assert.equal(result.code, 409);
    assert.equal(result.body.message, "This SEO keyword is already used by a page");
  }
  assert.deepEqual(tables.get(Category).map((row) => row.keyword), ["old"]);
});

test("a product's wholesale price may be null but not negative or text", async () => {
  const errors = async (wholesalePrice) =>
    (await validate(plainToInstance(CreateProductDto, { wholesalePrice }))).length;
  assert.equal(await errors(null), 0);
  assert.equal(await errors(12.5), 0);
  assert.equal(await errors(-1), 1);
  assert.equal(await errors("12"), 1);
});
