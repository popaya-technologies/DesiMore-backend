const test = require("node:test");
const assert = require("node:assert/strict");
const { quoteProduct, retailPrice } = require("../src/services/product-pricing.service");
const { productResponse } = require("../src/services/product.service");

const product = (extra) => ({
  title: "Rice", isActive: true, price: "12.00", discountPrice: null,
  subtractStock: true, quantity: "5", options: [], discounts: [], images: [], ...extra,
});

test("an empty discounted price means no discount", () => {
  for (const discountPrice of [null, undefined]) {
    const item = product({ discountPrice });
    assert.equal(quoteProduct(item, 1).price, 12);
    assert.equal(Number(retailPrice(item)), 12);
    assert.equal(productResponse(item).discountPrice, "12.00");
  }
});
test("a discounted price of 0 makes the product free", () => {
  for (const discountPrice of ["0.00", 0]) {
    const item = product({ discountPrice });
    assert.equal(quoteProduct(item, 1).price, 0);
    assert.equal(Number(productResponse(item).discountPrice), 0);
  }
});
test("weights keep 3 decimals", () => {
  const options = [{ id: "o", name: "Size", type: "select", required: true, values: [
    { id: "v", value: "S", quantity: 5, subtractStock: false, pricePrefix: "+", price: 0, weightPrefix: "+", weight: 0.125 },
  ] }];
  const quote = quoteProduct(product({ weight: "1.001", options }), 1, [{ optionId: "o", valueIds: ["v"] }]);
  assert.equal(quote.weight, 1.126);
  assert.equal(quote.selectedOptions[0].weightAdjustment, 0.125);
});
test("a real discount is charged and shown", () => {
  const item = product({ discountPrice: "10.00" });
  assert.equal(quoteProduct(item, 1).price, 10);
  assert.equal(productResponse(item).discountPrice, "10.00");
});
test("a regular price of 0 stays free, and group discounts still apply", () => {
  assert.equal(quoteProduct(product({ price: "0.00" }), 1).price, 0);
  const discounts = [{ customerGroupId: "g", quantity: 1, priority: 1, price: "9.00" }];
  assert.equal(quoteProduct(product({ discountPrice: "0.00", discounts }), 1, [], false, "g").price, 9);
});
