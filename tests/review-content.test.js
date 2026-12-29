// Bad words, HTML and length limits in shopper reviews. Needs no database: the
// repositories are stubbed.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { AppDataSource: db } = require("../src/data-source");
const { Review } = require("../src/entities/review.entity");
const { Product } = require("../src/entities/product.entity");
const { hasBadWords, stripHtml } = require("../src/utils/review-content");
// Declares req.user, which ts-node needs to compile the controller.
require("../src/middlewares/auth.middleware");
const { ReviewController } = require("../src/controllers/review.controller");

const reviews = db.getRepository(Review);
let saved;
db.getRepository(Product).exists = async () => true;
reviews.create = (data) => data;
reviews.save = async (review) => (saved = review);
reviews.findOne = async () => ({ id: "r1", title: "Old", text: "Old text", rating: 3 });

const call = async (handler, body) => {
  saved = undefined;
  const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { this.body = b; } };
  await handler({ params: { productId: "p1", id: "r1" }, user: { id: "u1", firstname: "Asha" }, body }, res);
  return res;
};
const submit = (body) => call(ReviewController.submitProductReview, { title: "Nice", text: "Good", rating: 5, ...body });
const edit = (body) => call(ReviewController.updateMyReview, body);

test("bad words are found in English, Hinglish and Hindi", () => {
  for (const text of ["fuck", "FUUUCK", "sh1t", "cumin is shit", "chutiya", "chuuutiya", "Madarchod",
    "bhen chod", "gaandu", "gaand", "laude", "haramzada", "चूतिया", "मादरचोद"])
    assert.equal(hasBadWords(text), true, text);
});

test("ordinary food and name words are allowed", () => {
  for (const text of ["cumin seeds", "Assorted sweets", "shiitake", "rapeseed oil", "mint chutney", "cocktail samosa",
    "Gandhi", "Randi", "Lund", "jhat pat masala", "I wish it was bigger", "Assam tea", "Nigerian rice", "halal"])
    assert.equal(hasBadWords(text), false, text);
});

test("HTML is removed, also when encoded, and plain text is unchanged", () => {
  assert.equal(stripHtml("<b>Good</b><script>alert(1)</script>"), "Good");
  assert.equal(stripHtml("&lt;script&gt;x&lt;/script&gt;hi"), "hi");
  assert.equal(stripHtml("&amp;lt;img src=x onerror=1&amp;gt;y"), "y");
  assert.equal(stripHtml("Salt & pepper, I <3 this"), "Salt & pepper, I <3 this");
});

for (const [name, send] of [["submit", submit], ["edit", edit]])
  test(name + " rejects bad content and saves clean content", async () => {
    for (const body of [{ title: "Bullshit" }, { text: "total chutiya" }, { text: "f<b>uc</b>k" },
      { text: "<p></p>" }, { text: "a".repeat(2001) }]) {
      const res = await send(body);
      assert.equal(res.code, 400, JSON.stringify(body).slice(0, 60));
      assert.equal(saved, undefined);
    }
    const res = await send({ title: "<i>Great</i>", text: "Fresh & <b>tasty</b> cumin" });
    assert.ok(res.code < 300);
    assert.equal(saved.title, "Great");
    assert.equal(saved.text, "Fresh & tasty cumin");
  });

test("editing only the rating works", async () => {
  assert.equal((await edit({ rating: 4 })).code, 200);
  assert.equal(saved.rating, 4);
  assert.equal(saved.text, "Old text");
});
