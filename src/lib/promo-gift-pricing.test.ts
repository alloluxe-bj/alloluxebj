import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getPriceLimits,
  getPromoGift,
  getPromoGiftPricing,
  getPromoGiftOutcome,
  isArticleAmountAllowed,
  PROMO_GIFT_PURCHASE_PRICES,
  getSaleGainBreakdown,
} from "./config";

const cases = [
  ["pose_tv", "1m20", 18900, 18500, "Fleur décorative", 400],
  ["pose_tv", "1m60", 24900, 24500, "Fleur décorative", 400],
  ["pose_tv_luxueux", "1m20", 23900, 23500, "Fleur décorative", 400],
  ["pose_tv_luxueux", "1m60", 28900, 28500, "Fleur décorative", 400],
  ["gueridon", "70/55", 18900, 18500, "Fleur décorative", 400],
  ["gueridon", "90/60", 24900, 24500, "Fleur décorative", 400],
  ["gueridon", "1m10/60", 33900, 33000, "Diffuseur de senteur", 900],
  ["gueridon", "Rond 2 en 1", 23900, 23500, "Fleur décorative", 400],
  ["gueridon", "Rond", 8900, 8500, "Fleur décorative", 400],
  ["gueridon_luxueux", "70/55", 23900, 23500, "Fleur décorative", 400],
  ["gueridon_luxueux", "90/60", 28900, 28500, "Fleur décorative", 400],
  ["porte_verre", "1m20", 24900, 24000, "Diffuseur de senteur", 900],
  ["porte_verre", "1m60", 29900, 29000, "Diffuseur de senteur", 900],
  ["armoire", "2 battants", 73900, 73000, "Diffuseur de senteur", 900],
  ["armoire", "3 battants", 114900, 113900, "Sapin de Noël", 1000],
  ["duo_luxe", "Pose TV 1m20 + Guéridon 70/55", 44900, 44000, "Diffuseur de senteur", 900],
  ["duo_luxe", "Pose TV 1m60 + Guéridon 90/60", 54900, 54000, "Diffuseur de senteur", 900],
  ["complet", "Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m20", 59900, 58900, "Sapin de Noël", 1000],
  ["complet", "Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m20", 69900, 68900, "Sapin de Noël", 1000],
  ["complet", "Pose TV 1m60 + Guéridon 90/60 + Porte verre 1m60", 78900, 77900, "Sapin de Noël", 1000],
  ["complet", "Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m60", 72900, 71900, "Sapin de Noël", 1000],
  ["complet", "Pose TV 1m60 + Guéridon 70/55 + Porte verre 1m20", 61900, 60900, "Sapin de Noël", 1000],
  ["complet", "Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m60", 64900, 63900, "Sapin de Noël", 1000],
  ["complet", "Pose TV 1m60 + Guéridon 90/60 + Porte verre 1m20", 71900, 70900, "Sapin de Noël", 1000],
  ["complet", "Pose TV 1m60 + Guéridon 70/55 + Porte verre 1m60", 72900, 71900, "Sapin de Noël", 1000],
] as const;

describe("Prix promo avec ou sans cadeau", () => {
  for (const [article, dimension, withGift, withoutGift, gift, discount] of cases) {
    it(`${article} ${dimension} : ${withoutGift} sans cadeau ou ${withGift} avec cadeau et montants supérieurs`, () => {
      assert.equal(getPromoGift(article, dimension), gift);
      assert.deepEqual(getPromoGiftPricing(article, dimension), { gift, discount, withGift, withoutGift });
      assert.deepEqual(getPromoGiftOutcome(withGift, article, dimension, null, 1, "on"), { gift, offered: true, purchase_price: PROMO_GIFT_PURCHASE_PRICES[gift] });
      assert.deepEqual(getPromoGiftOutcome(withoutGift, article, dimension, null, 1, "on"), { gift, offered: false, purchase_price: PROMO_GIFT_PURCHASE_PRICES[gift] });
      assert.equal(getPromoGiftOutcome(withoutGift + 1, article, dimension, null, 1, "on")?.offered, false);
      assert.equal(getPromoGiftOutcome(withGift + 5000, article, dimension, null, 1, "on")?.offered, true);
      assert.deepEqual(getPriceLimits(article, dimension, null, 1, "on"), { min: withoutGift, max: withGift });
      assert.equal(isArticleAmountAllowed(withGift, article, dimension, null, 1, "on"), true);
      assert.equal(isArticleAmountAllowed(withoutGift, article, dimension, null, 1, "on"), true);
      assert.equal(isArticleAmountAllowed(withGift + 1, article, dimension, null, 1, "on"), true);
      assert.equal(isArticleAmountAllowed(withoutGift - 1, article, dimension, null, 1, "on"), false);
      assert.equal(isArticleAmountAllowed(withoutGift + 1, article, dimension, null, 1, "on"), true);
    });
  }

  it("la promo désactivée refuse le tarif sans cadeau et conserve le prix normal", () => {
    assert.equal(isArticleAmountAllowed(18500, "pose_tv", "1m20", null, 1, "off"), false);
    assert.equal(isArticleAmountAllowed(19000, "pose_tv", "1m20", null, 1, "off"), true);
    assert.equal(getPromoGiftOutcome(18900, "pose_tv", "1m20", null, 1, "off"), null);
  });

  it("la modification accepte les deux promos et le tarif normal, et les montants supérieurs au minimum", () => {
    assert.equal(isArticleAmountAllowed(18500, "pose_tv", "1m20", null, 1, "any"), true);
    assert.equal(isArticleAmountAllowed(18900, "pose_tv", "1m20", null, 1, "any"), true);
    assert.equal(isArticleAmountAllowed(19000, "pose_tv", "1m20", null, 1, "any"), true);
    assert.equal(isArticleAmountAllowed(18800, "pose_tv", "1m20", null, 1, "any"), true);
  });

  it("un pack promo uniquement accepte les montants supérieurs aussi en modification", () => {
    const dimension = "Pose TV 1m20 + Guéridon 70/55";
    assert.equal(isArticleAmountAllowed(44800, "duo_luxe", dimension, null, 1, "any"), true);
    assert.equal(isArticleAmountAllowed(44000, "duo_luxe", dimension, null, 1, "any"), true);
    assert.equal(isArticleAmountAllowed(44900, "duo_luxe", dimension, null, 1, "any"), true);
  });

  it("les articles sans cadeau gardent leur prix promo comme minimum", () => {
    assert.equal(getPromoGiftPricing("television", '32"', "LED"), null);
    assert.equal(isArticleAmountAllowed(53900, "television", '32"', "LED", 1, "on"), true);
    assert.equal(isArticleAmountAllowed(53500, "television", '32"', "LED", 1, "on"), false);
  });
});
