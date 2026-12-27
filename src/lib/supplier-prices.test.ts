import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ARTICLES, computeAssistantGain, computeProfit, getPriceLimits, getPromoGiftPricing, getPromoPrice, getSupplierPrice, isArticleAmountAllowed } from "./config";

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
      const promoPrice = getPromoPrice(article, dimension);
      const giftPricing = getPromoGiftPricing(article, dimension);
      assert.deepEqual(
        getPriceLimits(article, dimension, null, 1, "on"),
        promoPrice == null ? { min, max } : { min: giftPricing?.withoutGift ?? promoPrice, max: promoPrice },
      );
    });
  }
});

describe("Guéridon 1m10/60 ajouté le 8 décembre 2026", () => {
  const article = "gueridon";
  const dimension = "1m10/60";

  it("achat 25 000, vente autorisée de 35 000 à 40 000", () => {
    assert.equal(getSupplierPrice(article, dimension), 25000);
    assert.deepEqual(getPriceLimits(article, dimension), { min: 35000, max: 40000 });
    assert.equal(computeProfit(article, dimension, 35000), 10000);
    assert.equal(computeProfit(article, dimension, 40000), 15000);
    assert.equal(computeAssistantGain(article, dimension, 35000), 4000);
  });

  it("promo des fêtes : 33 900 avec cadeau quand la promo est active", () => {
    assert.deepEqual(getPriceLimits(article, dimension, null, 1, "on"), { min: 33000, max: 33900 });
    assert.equal(computeProfit(article, dimension, 33900), 8900);
    assert.equal(computeAssistantGain(article, dimension, 33900), Math.round(8900 * 0.4));
  });

  it("mode « any » accepte le prix promo et le prix normal", () => {
    assert.deepEqual(getPriceLimits(article, dimension, null, 1, "any"), { min: 33000, max: 40000 });
    assert.ok(isArticleAmountAllowed(33000, article, dimension, null, 1, "any"));
    assert.ok(isArticleAmountAllowed(33900, article, dimension, null, 1, "any"));
    assert.ok(isArticleAmountAllowed(35000, article, dimension, null, 1, "any"));
    assert.ok(isArticleAmountAllowed(34000, article, dimension, null, 1, "any"));
  });
});
describe("Pose TV 1m20 — promo des fêtes", () => {
  it("promo active : 18 500 minimum, 19 000 accepté", () => {
    const on = getPriceLimits("pose_tv", "1m20", null, 1, "on");
    assert.deepEqual(on, { min: 18500, max: 18900 });
    assert.ok(isArticleAmountAllowed(18500, "pose_tv", "1m20", null, 1, "on"));
    assert.ok(isArticleAmountAllowed(18900, "pose_tv", "1m20", null, 1, "on"));
    assert.ok(isArticleAmountAllowed(19000, "pose_tv", "1m20", null, 1, "on"));
    assert.equal(computeProfit("pose_tv", "1m20", 18900), 4900);
  });
  it("promo désactivée : retour à 19 000", () => {
    assert.deepEqual(getPriceLimits("pose_tv", "1m20", null, 1, "off"), { min: 19000, max: 19000 });
  });
});

describe("Armoire 2 battants — achats confirmés et miroir", () => {
  it("guéridon rond : achat 5 000, gains sur le montant réel sans changer la vente", () => {
    assert.equal(getSupplierPrice("gueridon", "Rond"), 5000);
    assert.equal(computeProfit("gueridon", "Rond", 8900), 3900);
    assert.equal(computeAssistantGain("gueridon", "Rond", 8900), 1560);
    assert.deepEqual(getPriceLimits("gueridon", "Rond"), { min: 10000, max: 12000 });
  });
  it("sans miroir : achat corrigé à 55 000 sans changer les tarifs de vente", () => {
    assert.equal(getSupplierPrice("armoire", "2 battants"), 55000);
    assert.equal(computeProfit("armoire", "2 battants", 73900), 18900);
    assert.equal(computeAssistantGain("armoire", "2 battants", 73900), 7560);
    assert.deepEqual(getPriceLimits("armoire", "2 battants"), { min: 70000, max: 90000 });
  });
  it("avec miroir : option disponible, achat 58 000 et références 75 000–80 000", () => {
    assert.ok(ARTICLES["armoire"]?.dimensions.some((dimension) => dimension.label === "2 battants avec miroir"));
    assert.equal(getSupplierPrice("armoire", "2 battants avec miroir"), 58000);
    assert.deepEqual(getPriceLimits("armoire", "2 battants avec miroir"), { min: 75000, max: 80000 });
    assert.equal(computeProfit("armoire", "2 battants avec miroir", 75000), 17000);
    assert.equal(computeAssistantGain("armoire", "2 battants avec miroir", 80000), 8800);
    for (const mode of ["off", "on", "any"] as const) {
      assert.equal(isArticleAmountAllowed(74999, "armoire", "2 battants avec miroir", null, 1, mode), false);
      for (const amount of [75000, 80000, 80100]) assert.ok(isArticleAmountAllowed(amount, "armoire", "2 battants avec miroir", null, 1, mode));
    }
  });
});

describe("Complet 1 — achat corrigé le 27 décembre 2026", () => {
  const article = "complet";
  const dimension = "Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m20";

  it("achat 47 000 au lieu de 50 000, sans changer les tarifs de vente", () => {
    assert.equal(getSupplierPrice(article, dimension), 47000);
    assert.equal(computeProfit(article, dimension, 60000), 13000);
    assert.equal(computeAssistantGain(article, dimension, 60000), 5200);
    assert.equal(computeProfit(article, dimension, 59900), 12900);
    assert.equal(computeAssistantGain(article, dimension, 59900), 5160);
    assert.deepEqual(getPriceLimits(article, dimension, null, 1, "off"), { min: 60000, max: 66000 });
    assert.deepEqual(getPriceLimits(article, dimension, null, 1, "on"), { min: 58900, max: 59900 });
  });
});
