import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeAssistantGain, computeProfit, getPriceLimits, getSupplierPrice } from "./config";

describe("Prix d’achat confirmés le 8 décembre 2026", () => {
  const cases = [
    ["pose_tv", "1m20", 14000, 19000, 19000],
    ["pose_tv", "1m60", 19000, 25000, 30000],
    ["gueridon", "70/55", 14000, 20000, 20000],
    ["gueridon", "90/60", 19000, 25000, 27000],
    ["porte_verre", "1m20", 19000, 25000, 27000],
    ["porte_verre", "1m60", 25000, 30000, 33000],
    ["gueridon_luxueux", "90/60", 22000, 30000, 35000],
  ] as const;

  for (const [article, dimension, purchase, min, max] of cases) {
    it(`${article} ${dimension} : achat ${purchase}, calculs actualisés et vente inchangée`, () => {
      assert.equal(getSupplierPrice(article, dimension), purchase);
      assert.equal(computeProfit(article, dimension, min), min - purchase);
      assert.equal(computeAssistantGain(article, dimension, min), Math.round((min - purchase) * 0.4));
      assert.deepEqual(getPriceLimits(article, dimension), { min, max });
      assert.deepEqual(getPriceLimits(article, dimension, null, 1, "on"), { min, max });
    });
  }
});