import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ARTICLES,
  HOLIDAY_PROMO_PRICES,
  getPriceLimits,
  getPromoGift,
  getPromoGiftPricing,
  getPromoPrice,
  getSupplierPrice,
  computeProfit,
  computeAssistantGain,
  isArticleAmountAllowed,
  isPromoOnly,
} from "./config";

const promoCases = [
  ["ventilateur", 'Neon 16"', "", 23900, null],
  ["woofer", "DJACK 3.1", "", 23900, null],
  ["woofer", "AILIPU 3.1 AC/DC", "", 42900, null],
  ["television", '32"', "LED", 53900, null],
  ["television", '32"', "SMART", 68900, null],
  ["television", '45"', "LED", 79900, null],
  ["television", '45"', "SMART", 89900, null],
  ["television", '50"', "SMART", 102900, null],
  ["television", '70"', "SMART", 149900, null],
  ["pose_tv", "1m20", "", 18900, "Fleur décorative"],
  ["pose_tv", "1m60", "", 24900, "Fleur décorative"],
  ["pose_tv_luxueux", "1m20", "", 23900, "Fleur décorative"],
  ["pose_tv_luxueux", "1m60", "", 28900, "Fleur décorative"],
  ["gueridon", "70/55", "", 18900, "Fleur décorative"],
  ["gueridon", "90/60", "", 24900, "Fleur décorative"],
  ["gueridon", "1m10/60", "", 33900, "Diffuseur de senteur"],
  ["gueridon", "Rond 2 en 1", "", 23900, "Fleur décorative"],
  ["gueridon", "Rond", "", 8900, "Fleur décorative"],
  ["gueridon_luxueux", "70/55", "", 23900, "Fleur décorative"],
  ["gueridon_luxueux", "90/60", "", 28900, "Fleur décorative"],
  ["porte_verre", "1m20", "", 24900, "Diffuseur de senteur"],
  ["porte_verre", "1m60", "", 29900, "Diffuseur de senteur"],
  ["armoire", "2 battants", "", 73900, "Diffuseur de senteur"],
  ["armoire", "3 battants", "", 114900, "Sapin de Noël"],
  ["duo_luxe", "Pose TV 1m20 + Guéridon 70/55", "", 44900, "Diffuseur de senteur"],
  ["duo_luxe", "Pose TV 1m60 + Guéridon 90/60", "", 54900, "Diffuseur de senteur"],
  ["complet", "Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m20", "", 59900, "Sapin de Noël"],
  ["complet", "Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m20", "", 69900, "Sapin de Noël"],
  ["complet", "Pose TV 1m60 + Guéridon 90/60 + Porte verre 1m60", "", 78900, "Sapin de Noël"],
  ["complet", "Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m60", "", 72900, "Sapin de Noël"],
  ["complet", "Pose TV 1m60 + Guéridon 70/55 + Porte verre 1m20", "", 61900, "Sapin de Noël"],
  ["complet", "Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m60", "", 64900, "Sapin de Noël"],
  ["complet", "Pose TV 1m60 + Guéridon 90/60 + Porte verre 1m20", "", 71900, "Sapin de Noël"],
  ["complet", "Pose TV 1m60 + Guéridon 70/55 + Porte verre 1m60", "", 72900, "Sapin de Noël"],
] as const;

describe("Promotion des fêtes — liste complète confirmée le 8 décembre 2026", () => {
  it("contient exactement les 34 tarifs communiqués", () => {
    assert.equal(Object.keys(HOLIDAY_PROMO_PRICES).length, 34);
  });

  for (const [article, dimension, model, price, gift] of promoCases) {
    it(`${article} ${dimension} ${model} : ${price} FCFA et cadeau ${gift ?? "aucun"}`, () => {
      const limits = getPriceLimits(article, dimension, model, 1, "on");
      const giftPricing = getPromoGiftPricing(article, dimension, model);
      assert.equal(getPromoPrice(article, dimension, model), price);
      assert.deepEqual(limits, { min: giftPricing?.withoutGift ?? price, max: price });
      assert.ok(isArticleAmountAllowed(price, article, dimension, model, 1, "on"));
      if (giftPricing) {
        assert.ok(isArticleAmountAllowed(giftPricing.withoutGift, article, dimension, model, 1, "on"));
      }
      assert.ok(!isArticleAmountAllowed((giftPricing?.withoutGift ?? price) - 1, article, dimension, model, 1, "on"));
      assert.ok(isArticleAmountAllowed(price + 1, article, dimension, model, 1, "on"));
      assert.equal(getPromoGift(article, dimension, model), gift);
    });
  }
});

describe("Nouveaux packs promo", () => {
  const confirmedPurchases = [
    ["duo_luxe", "Pose TV 1m20 + Guéridon 70/55", 28000, 44900, 16900, 6760],
    ["duo_luxe", "Pose TV 1m60 + Guéridon 90/60", 38000, 54900, 16900, 6760],
    ["complet", "Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m60", 58000, 72900, 14900, 5960],
    ["complet", "Pose TV 1m60 + Guéridon 70/55 + Porte verre 1m20", 52000, 61900, 9900, 3960],
    ["complet", "Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m60", 53000, 64900, 11900, 4760],
    ["complet", "Pose TV 1m60 + Guéridon 90/60 + Porte verre 1m20", 57000, 71900, 14900, 5960],
    ["complet", "Pose TV 1m60 + Guéridon 70/55 + Porte verre 1m60", 58000, 72900, 14900, 5960],
  ] as const;

  for (const [article, dimension, purchase, salePrice, profit, gain] of confirmedPurchases) {
    it(`${article} ${dimension} : achat confirmé et calculs promo`, () => {
      assert.equal(getSupplierPrice(article, dimension), purchase);
      assert.equal(computeProfit(article, dimension, salePrice), profit);
      assert.equal(computeAssistantGain(article, dimension, salePrice), gain);
      const giftPricing = getPromoGiftPricing(article, dimension);
      assert.ok(giftPricing);
      assert.deepEqual(getPriceLimits(article, dimension, null, 1, "on"), { min: giftPricing.withoutGift, max: salePrice });
      assert.ok(isArticleAmountAllowed(salePrice, article, dimension, null, 1, "on"));
      assert.ok(isArticleAmountAllowed(giftPricing.withoutGift, article, dimension, null, 1, "on"));
      assert.equal(isPromoOnly(article, dimension), true);
      assert.equal(getPriceLimits(article, dimension, null, 1, "off"), null);
      assert.deepEqual(getPriceLimits(article, dimension, null, 1, "any"), { min: giftPricing.withoutGift, max: salePrice });
    });
  }

  it("les trois Complets historiques conservent leurs prix normaux", () => {
    const dimension = "Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m20";
    assert.equal(isPromoOnly("complet", dimension), false);
    assert.deepEqual(getPriceLimits("complet", dimension, null, 1, "off"), { min: 60000, max: 66000 });
  });

  it("les Duos luxe sont bien identifiés comme offres promo sans tarif normal", () => {
    assert.equal(ARTICLES.duo_luxe?.promoOnly, true);
    assert.equal(ARTICLES.duo_luxe?.dimensions.length, 2);
  });
});
