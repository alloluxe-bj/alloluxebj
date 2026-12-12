import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getPromoGiftOutcome, getSaleGainBreakdown, isArticleAmountAllowed } from "./config";

describe("Répartition privée des gains", () => {
  for (const [gift, price] of [["Fleur décorative", 600], ["Diffuseur de senteur", 900], ["Sapin de Noël", 2000]] as const) {
    it(`${gift} : coût d’achat ${price}, distinct de la remise`, () => {
      const result = getSaleGainBreakdown(5000, [{ promo_gift: { gift, offered: true } }]);
      assert.equal(result.totalGain, 5000);
      assert.equal(result.giftCost, price);
      assert.equal(result.netProfit, 5000 - price);
    });
  }
  it("somme tous les cadeaux et leurs quantités, sans déduction pour les cadeaux refusés", () => {
    const result = getSaleGainBreakdown(10000, [
      { quantity: 2, promo_gift: { gift: "Fleur décorative", offered: true } },
      { promo_gift: { gift: "Diffuseur de senteur", offered: true } },
      { promo_gift: { gift: "Sapin de Noël", offered: true } },
      { promo_gift: { gift: "Sapin de Noël", offered: false } },
    ]);
    assert.equal(result.giftCost, 4100);
    assert.equal(result.netProfit, 5900);
    assert.equal(result.totalGain, 10000);
  });
  it("conserve le coût enregistré, même si le coût courant change", () => {
    assert.equal(getSaleGainBreakdown(5000, [{ promo_gift: { gift: "Fleur décorative", offered: true, purchase_price: 700 } }]).giftCost, 700);
  });
  it("sans cadeau, bénéfice sur vente = gain total", () => {
    assert.deepEqual(getSaleGainBreakdown(1500, [{}]), { totalGain: 1500, gifts: [], giftCost: 0, netProfit: 1500 });
  });
  it("ne masque pas un bénéfice négatif", () => {
    assert.equal(getSaleGainBreakdown(1000, [{ promo_gift: { gift: "Sapin de Noël", offered: true } }]).netProfit, -1000);
  });
  it("seuil confirmé : sans fleur de 18 500 à 18 899, avec fleur dès 18 900", () => {
    for (const amount of [18500, 18899, 18900, 25000]) {
      assert.equal(isArticleAmountAllowed(amount, "pose_tv", "1m20", null, 1, "on"), true);
      assert.equal(getPromoGiftOutcome(amount, "pose_tv", "1m20", null, 1, "on")?.offered, amount >= 18900);
    }
    assert.equal(isArticleAmountAllowed(18499, "pose_tv", "1m20", null, 1, "on"), false);
  });
  it("prix normaux : aucun plafond et minimum conservé", () => {
    assert.equal(isArticleAmountAllowed(40000, "pose_tv", "1m60", null, 1, "off"), true);
    assert.equal(isArticleAmountAllowed(24999, "pose_tv", "1m60", null, 1, "off"), false);
    assert.equal(isArticleAmountAllowed(200000, "canape", "", null, 1, "off"), true);
    assert.equal(isArticleAmountAllowed(279999, "canape", "", null, 2, "off"), false);
  });
  it("refuse les nombres invalides", () => {
    for (const amount of [NaN, Infinity, -1, 0]) {
      assert.equal(isArticleAmountAllowed(amount, "pose_tv", "1m20", null, 1, "on"), false);
    }
  });
});