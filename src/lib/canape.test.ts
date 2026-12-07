import { describe, it, expect } from "vitest";
import { getPriceLimits, computeProfit, getSupplierPrice, ARTICLES } from "./config";

describe("Canapé", () => {
  it("prix autorisé entre 140 000 et 160 000 FCFA", () => {
    expect(getPriceLimits("canape", "", null, 1)).toEqual({ min: 140000, max: 160000 });
  });
  it("prix d'achat 120 000 FCFA", () => {
    expect(getSupplierPrice("canape", "", null, 1)).toBe(120000);
  });
  it("bénéfice à 150 000 = 30 000", () => {
    expect(computeProfit("canape", "", 150000, null, 1)).toBe(30000);
  });
  it("aucune dimension", () => {
    expect(ARTICLES.canape.dimensions).toHaveLength(0);
  });
});
