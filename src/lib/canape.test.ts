import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getPriceLimits, computeProfit, getSupplierPrice, ARTICLES, isAmountWithinLimits } from "./config";

describe("Canapé", () => {
  it("bornes 140000 et 160000 incluses", () => {
    const limits = getPriceLimits("canape", "", null, 1);
    assert.deepEqual(limits, { min: 140000, max: 160000 });
    for (const [amount, valid] of [[139999, false], [140000, true], [160000, true], [160001, false]] as const) {
      assert.equal(Boolean(limits && amount >= limits.min && amount <= limits.max), valid);
    }
  });
  it("achat 120000", () => assert.equal(getSupplierPrice("canape", "", null, 1), 120000));
  it("bénéfice 30000 pour une vente à 150000", () => assert.equal(computeProfit("canape", "", 150000, null, 1), 30000));
  it("sans dimension", () => assert.deepEqual(ARTICLES.canape?.dimensions, []));
});
describe("Promotion fêtes", () => {
  const cases = [
    ["ventilateur", 'Neon 16"', "", 23900], ["woofer", "DJACK 3.1", "", 23900],
    ["woofer", "AILIPU 3.1 AC/DC", "", 42900], ["television", '32"', "LED", 53900],
    ["television", '32"', "SMART", 68900], ["television", '45"', "LED", 79900],
    ["television", '45"', "SMART", 89900], ["television", '50"', "SMART", 102900],
    ["television", '70"', "SMART", 149900],
  ] as const;
  for (const [article, dimension, model, price] of cases) {
    it(`${article} ${dimension} ${model}: ${price}`, () => {
      const limits = getPriceLimits(article, dimension, model, 1, "on");
      assert.deepEqual(limits, { min: price, max: price });
      assert.equal(isAmountWithinLimits(price, limits), true);
      assert.equal(isAmountWithinLimits(price - 1, limits), false);
      assert.equal(isAmountWithinLimits(price + 1, limits), false);
    });
  }
  it("le prix habituel est refusé pendant la promo du ventilateur", () => {
    const limits = getPriceLimits("ventilateur", 'Neon 16"', null, 1, "on");
    assert.equal(isAmountWithinLimits(25000, limits), false);
  });
  it("la modification existante accepte le prix normal ou promo", () => {
    const limits = getPriceLimits("ventilateur", 'Neon 16"', null, 1, "any");
    assert.equal(isAmountWithinLimits(25000, limits), true);
    assert.equal(isAmountWithinLimits(23900, limits), true);
  });
  it("désactivation rétablit le prix TV original", () => assert.deepEqual(getPriceLimits("television", '32"', "LED", 1, "off"), { min: 55000, max: 55000 }));
  it("ventilateur achat 20000 et vente hors promo 25000", () => { assert.equal(getSupplierPrice("ventilateur", 'Neon 16"'), 20000); assert.deepEqual(getPriceLimits("ventilateur", 'Neon 16"'), { min: 25000, max: 25000 }); });
  it("bénéfice ventilateur promo 3900", () => assert.equal(computeProfit("ventilateur", 'Neon 16"', 23900), 3900));
  it("DJACK achat 20000 et vente normale 25000", () => { assert.equal(getSupplierPrice("woofer", "DJACK 3.1"), 20000); assert.deepEqual(getPriceLimits("woofer", "DJACK 3.1"), { min: 25000, max: 25000 }); });
  it("les autres articles ne changent pas", () => assert.deepEqual(getPriceLimits("canape", "", null, 1, "on"), { min: 140000, max: 160000 }));
});
