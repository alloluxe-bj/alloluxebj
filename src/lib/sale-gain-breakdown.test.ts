import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeProfit, getPromoGiftOutcome, getSaleGainBreakdown, isArticleAmountAllowed } from "./config";
import { normalizeSaleItems } from "../components/SaleItems";

describe("Répartition privée des gains", () => {
  it("prix avec cadeau ou supérieur, mais case décochée : aucune déduction", () => {
    for (const amount of [18900, 19000, 25000]) {
      const outcome = getPromoGiftOutcome(amount, "pose_tv", "1m20", null, 1, "on", false);
      assert.equal(outcome?.offered, false);
      const result = getSaleGainBreakdown(5000, [{ promo_gift: outcome }]);
      assert.equal(result.giftCost, 0);
      assert.equal(result.netProfit, 5000);
    }
  });
  it("case cochée : coût du cadeau ; sous le seuil, aucun cadeau même avec un drapeau vrai", () => {
    const offered = getPromoGiftOutcome(19000, "pose_tv", "1m20", null, 1, "on", true);
    assert.equal(getSaleGainBreakdown(5000, [{ promo_gift: offered }]).giftCost, 600);
    assert.equal(getPromoGiftOutcome(18500, "pose_tv", "1m20", null, 1, "on", true)?.offered, false);
  });
  it("choix indépendant par article, conservé dans le JSON de vente", () => {
    const flower = getPromoGiftOutcome(19000, "pose_tv", "1m20", null, 1, "any", false);
    const diffuser = getPromoGiftOutcome(30000, "porte_verre", "1m60", null, 1, "any", true);
    const items = JSON.parse(JSON.stringify([{ promo_gift: flower }, { promo_gift: diffuser }]));
    const result = getSaleGainBreakdown(10000, items);
    assert.equal(result.gifts.length, 1);
    assert.equal(result.giftCost, 900);
    assert.equal(result.netProfit, 9100);
  });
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

describe("Chaque article contribue son propre cadeau", () => {
  const pose = { article: "pose_tv", dimension: "1m20", amount: 18900 };
  const gueridon = { article: "gueridon", dimension: "70/55", amount: 18900 };
  const porte = { article: "porte_verre", dimension: "1m20", amount: 24900 };
  const complet = { article: "complet", dimension: "Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m20", amount: 59900 };
  const armoire = { article: "armoire", dimension: "3 battants", amount: 114900 };
  const armoireDeux = { article: "armoire", dimension: "2 battants", amount: 73900 };
  const cases = [
    ["Pose TV + Porte verre", [pose, porte], ["Fleur décorative", "Diffuseur de senteur"], 1500],
    ["Pose TV + Guéridon", [pose, gueridon], ["Fleur décorative", "Fleur décorative"], 1200],
    ["Porte verre + Guéridon", [porte, gueridon], ["Diffuseur de senteur", "Fleur décorative"], 1500],
    ["Complet + Pose TV", [complet, pose], ["Sapin de Noël", "Fleur décorative"], 2600],
    ["Complet + Guéridon", [complet, gueridon], ["Sapin de Noël", "Fleur décorative"], 2600],
    ["Complet + Porte verre", [complet, porte], ["Sapin de Noël", "Diffuseur de senteur"], 2900],
    ["Armoire + Pose TV", [armoire, pose], ["Sapin de Noël", "Fleur décorative"], 2600],
    ["Armoire + Guéridon", [armoire, gueridon], ["Sapin de Noël", "Fleur décorative"], 2600],
    ["Armoire + Porte verre", [armoire, porte], ["Sapin de Noël", "Diffuseur de senteur"], 2900],
    ["Armoire 2 battants + Pose TV", [armoireDeux, pose], ["Diffuseur de senteur", "Fleur décorative"], 1500],
  ] as const;
  for (const [label, lines, gifts, cost] of cases) {
    it(label, () => {
      const items = lines.map((line) => ({ ...line, promo_gift: getPromoGiftOutcome(line.amount, line.article, line.dimension, null, 1, "on") }));
      const result = getSaleGainBreakdown(10000, items);
      assert.deepEqual(result.gifts.map((gift) => gift.gift), gifts);
      assert.equal(result.gifts.reduce((sum, gift) => sum + gift.quantity, 0), 2);
      assert.equal(result.giftCost, cost);
      assert.equal(result.netProfit, 10000 - cost);
      assert.equal(result.totalGain, 10000);
      assert.ok(result.gifts.every((gift) => gift.articleLabel));
    });
  }
  it("le montant de chaque article décide du cadeau, indépendamment du total de vente", () => {
    const result = getSaleGainBreakdown(10000, [
      { ...pose, promo_gift: getPromoGiftOutcome(18500, pose.article, pose.dimension, null, 1, "on") },
      { ...porte, promo_gift: getPromoGiftOutcome(30000, porte.article, porte.dimension, null, 1, "on") },
    ]);
    assert.equal(result.gifts.length, 1);
    assert.equal(result.giftCost, 900);
    assert.equal(result.netProfit, 9100);
  });
  it("inclut principal, deuxième, troisième et articles supplémentaires enregistrés", () => {
    const withGift = (line: typeof pose) => ({ ...line, promo_gift: getPromoGiftOutcome(line.amount, line.article, line.dimension, null, 1, "on") });
    const main = withGift(pose);
    const sale = { ...main, items: { promo_gift: main.promo_gift }, second_item: withGift(gueridon), third_item: withGift(porte), extra_items: [withGift(complet)] };
    const result = getSaleGainBreakdown(10000, normalizeSaleItems(sale));
    assert.equal(result.gifts.length, 4);
    assert.equal(result.giftCost, 4100);
    assert.equal(result.netProfit, 5900);
  });
  it("monnaie laissée : 48 800 devient 49 000, gains calculés sur les montants réels", () => {
    const lines = [{ article: "pose_tv", dimension: "1m20", amount: 19000 }, { article: "porte_verre", dimension: "1m60", amount: 30000 }];
    assert.equal(lines.reduce((sum, line) => sum + line.amount, 0), 49000);
    for (const line of lines) assert.ok(isArticleAmountAllowed(line.amount, line.article, line.dimension, null, 1, "on"));
    const totalGain = lines.reduce((sum, line) => sum + computeProfit(line.article, line.dimension, line.amount), 0);
    assert.equal(totalGain, 10000);
    const result = getSaleGainBreakdown(totalGain, lines.map((line) => ({ ...line, promo_gift: getPromoGiftOutcome(line.amount, line.article, line.dimension, null, 1, "on") })));
    assert.equal(result.giftCost, 1500);
    assert.equal(result.netProfit, 8500);
  });
});