
// Business configuration: articles, dimensions, supplier prices, colors,
// pack/luxe handling, TV models, assistant gain, role-based sanitization.

export type ArticleConfig = {
  label: string;
  dimensions: { label: string; supplierPrice: number; promoOnly?: boolean }[];
  /** Offre réservée à la promo tant qu'aucun tarif normal n'est confirmé. */
  promoOnly?: boolean;
  noColor?: boolean;
  /** Article vendu à l'unité (quantité obligatoire, pas de dimension) */
  unit?: { label: string; minPrice: number; maxPrice?: number; buyPrice: number };
  /** Liste de couleurs spécifique à cet article (sinon COLORS par défaut) */
  colors?: string[];
};


// Order matters: this is the dropdown order in Sales form.
export const ARTICLES: Record<string, ArticleConfig> = {
  pose_tv: {
    label: "Pose TV",
    dimensions: [
      { label: "1m20", supplierPrice: 14000 },
      { label: "1m60", supplierPrice: 19000 },
    ],
  },
  armoire: {
    label: "Armoire",
    dimensions: [
      { label: "2 battants", supplierPrice: 55000 },
      { label: "2 battants avec miroir", supplierPrice: 58000 },
      { label: "3 battants", supplierPrice: 85000 },
    ],
  },
  gueridon: {
    label: "Guéridon",
    dimensions: [
      { label: "70/55", supplierPrice: 14000 },
      { label: "90/60", supplierPrice: 19000 },
      { label: "1m10/60", supplierPrice: 25000 },
      { label: "Rond", supplierPrice: 5000 },
      { label: "Rond 2 en 1", supplierPrice: 20000 },
    ],
  },
  porte_verre: {
    label: "Porte verre",
    dimensions: [
      { label: "1m20", supplierPrice: 19000 },
      { label: "1m60", supplierPrice: 25000 },
    ],
  },
  television: {
    label: "Télévision",
    noColor: true,
    // supplier price resolved server-side from getTvSupplierPrice(dim, model)
    dimensions: [
      { label: '32"', supplierPrice: 0 },
      { label: '45"', supplierPrice: 0 },
      { label: '50"', supplierPrice: 0 },
      { label: '70"', supplierPrice: 0 },
    ],
  },
  duo_luxe: {
    label: "Duo luxe (pack)",
    promoOnly: true,
    dimensions: [
      { label: "Pose TV 1m20 + Guéridon 70/55", supplierPrice: 36000 },
      { label: "Pose TV 1m60 + Guéridon 90/60", supplierPrice: 45000 },
    ],
  },
  complet: {
    label: "Complet (pack)",
    dimensions: [
      { label: "Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m20", supplierPrice: 47000 },
      { label: "Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m20", supplierPrice: 55000 },
      { label: "Pose TV 1m60 + Guéridon 90/60 + Porte verre 1m60", supplierPrice: 65000 },
      { label: "Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m60", supplierPrice: 58000, promoOnly: true },
      { label: "Pose TV 1m60 + Guéridon 70/55 + Porte verre 1m20", supplierPrice: 52000, promoOnly: true },
      { label: "Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m60", supplierPrice: 53000, promoOnly: true },
      { label: "Pose TV 1m60 + Guéridon 90/60 + Porte verre 1m20", supplierPrice: 57000, promoOnly: true },
      { label: "Pose TV 1m60 + Guéridon 70/55 + Porte verre 1m60", supplierPrice: 58000, promoOnly: true },
    ],
  },
  pose_tv_luxueux: {
    label: "Pose TV Modèle luxueux",
    dimensions: [
      { label: "1m20", supplierPrice: 18000 },
      { label: "1m60", supplierPrice: 22500 },
    ],
  },
  gueridon_luxueux: {
    label: "Guéridon Modèle luxueux",
    dimensions: [
      { label: "70/55", supplierPrice: 18000 },
      { label: "90/60", supplierPrice: 22000 },
    ],
  },
  rideaux: {
    label: "Rideaux",
    dimensions: [],
    unit: { label: "sachet", minPrice: 6000, buyPrice: 5000 },
  },
  barre_fer: {
    label: "Barre de fer",
    dimensions: [],
    unit: { label: "mètre", minPrice: 1000, buyPrice: 700 },
  },
  bouchons: {
    label: "Bouchons (barre de fer)",
    dimensions: [],
    unit: { label: "paire", minPrice: 1000, buyPrice: 800 },
  },
  fixeurs: {
    label: "Fixeurs de rideaux",
    dimensions: [],
    unit: { label: "paire", minPrice: 1500, buyPrice: 1000 },
  },
  ventilateur: {
    label: "Ventilateur",
    noColor: true,
    dimensions: [{ label: 'Neon 16"', supplierPrice: 20000 }],
  },
  woofer: {
    label: "Woofer",
    noColor: true,
    dimensions: [
      { label: "DJACK 3.1", supplierPrice: 20000 },
      { label: "AILIPU 3.1 AC/DC", supplierPrice: 0 },
    ],
  },
  canape: {
    label: "Canapé",
    dimensions: [],
    unit: { label: "canapé", minPrice: 140000, maxPrice: 160000, buyPrice: 120000 },
    colors: [
      "Noir", "Blanc", "Gris", "Gris clair", "Gris foncé", "Beige", "Marron",
      "Chocolat", "Crème", "Ivoire", "Rouge", "Bordeaux", "Rose", "Bleu",
      "Bleu nuit", "Bleu roi", "Vert", "Vert olive", "Vert bouteille", "Jaune",
      "Orange", "Violet", "Terracotta", "Camel", "Taupe", "Multicolore", "Autre",
    ],
  },
  autre: {
    label: "Article Autre (catalogue personnalisé)",
    dimensions: [],
  },
};

export const COLORS = [
  "Suze",
  "Blanc",
  "Militaire",
  "Blanc sale",
  "Jaune pure",
  "Jaune claire",
  "Noire traits blancs",
] as const;

// TV model options per dimension
export function getTvModelOptions(dimension: string): string[] {
  if (dimension === '50"') return ["SMART"];
  if (dimension === '32"' || dimension === '45"') return ["LED", "SMART"];
  if (dimension === '70"') return ["SMART"];
  return [];
}

// Public TV supplier prices (used both client-side preview and server-side compute).
// Keep in sync with src/lib/config.server.ts (server side strips this for non-admin).
export function getTvSupplierPrice(dimension: string, model: string): number {
  if (dimension === '32"' && model === "LED") return 50000;
  if (dimension === '32"' && model === "SMART") return 55000;
  if (dimension === '45"' && model === "LED") return 75000;
  if (dimension === '45"' && model === "SMART") return 80000;
  if (dimension === '50"' && model === "SMART") return 90000;
  return 0;
}

// Articles vendus à l'unité (quantité obligatoire)
export function getUnitConfig(articleKey: string) {
  return ARTICLES[articleKey]?.unit ?? null;
}
export function isUnitArticle(articleKey: string): boolean {
  return !!ARTICLES[articleKey]?.unit;
}

export function getSupplierPrice(
  articleKey: string,
  dimension: string,
  tvModel?: string | null,
  quantity?: number | null,
): number {
  if (articleKey === "television") return getTvSupplierPrice(dimension, tvModel || "");
  const a = ARTICLES[articleKey];
  if (!a) return 0;
  if (a.unit) return a.unit.buyPrice * Math.max(1, Number(quantity ?? 1));
  const d = a.dimensions.find((x) => x.label === dimension);
  return d?.supplierPrice ?? 0;
}


export function getArticleLabel(key: string): string {
  return ARTICLES[key]?.label ?? key;
}

/** Couleurs proposées pour un article (liste dédiée si définie). */
export function getColorOptions(articleKey: string): string[] | null {
  return ARTICLES[articleKey]?.colors ?? null;
}

// ============================================================
// PRICE LIMITS (V5) — borne min/max obligatoire par article/dimension
// ============================================================
type PriceRange = { min: number; max: number };

export const PRICE_LIMITS: Record<string, Record<string, PriceRange>> = {
  ventilateur: { 'Neon 16"': { min: 25000, max: 25000 } },
  woofer: { "DJACK 3.1": { min: 25000, max: 25000 } },
  pose_tv: {
    "1m20": { min: 19000, max: 19000 },
    "1m60": { min: 25000, max: 30000 },
  },
  pose_tv_luxueux: {
    "1m20": { min: 25000, max: 25000 },
    "1m60": { min: 30000, max: 35000 },
  },
  armoire: {
    "2 battants": { min: 70000, max: 90000 },
    "2 battants avec miroir": { min: 75000, max: 80000 },
    "3 battants": { min: 110000, max: 125000 },
  },
  gueridon: {
    "70/55": { min: 20000, max: 20000 },
    "90/60": { min: 25000, max: 27000 },
    "1m10/60": { min: 35000, max: 40000 },
    "Rond":  { min: 10000, max: 12000 },
    "Rond 2 en 1": { min: 25000, max: 30000 },
  },
  gueridon_luxueux: {
    "70/55": { min: 25000, max: 25000 },
    "90/60": { min: 30000, max: 35000 },
  },
  porte_verre: {
    "1m20": { min: 25000, max: 27000 },
    "1m60": { min: 30000, max: 33000 },
  },
  complet: {
    "Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m20": { min: 60000, max: 66000 },
    "Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m20": { min: 70000, max: 73000 },
    "Pose TV 1m60 + Guéridon 90/60 + Porte verre 1m60": { min: 85000, max: 90000 },
  },
};

// TV price limits resolved by (dimension, model)
const TV_PRICES: Record<string, Record<string, number>> = {
  '32"': { LED: 55000, SMART: 65000 },
  '45"': { LED: 75000, SMART: 85000 },
  '50"': { SMART: 95000 },
};

// ============================================================
// PROMO DES FÊTES — prix promo fixes, actifs uniquement quand
// l'admin active la promo depuis le dashboard.
// Clé : "article|dimension|modèleTV"
// ============================================================
export const HOLIDAY_PROMO_PRICES: Record<string, number> = {
  'ventilateur|Neon 16"|': 23900,
  "woofer|DJACK 3.1|": 23900,
  "woofer|AILIPU 3.1 AC/DC|": 42900,
  'television|32"|LED': 53900,
  'television|32"|SMART': 68900,
  'television|45"|LED': 79900,
  'television|45"|SMART': 89900,
  'television|50"|SMART': 102900,
  'television|70"|SMART': 149900,
  "pose_tv|1m20|": 18900,
  "pose_tv|1m60|": 24900,
  "pose_tv_luxueux|1m20|": 23900,
  "pose_tv_luxueux|1m60|": 28900,
  "gueridon|70/55|": 18900,
  "gueridon|90/60|": 24900,
  "gueridon|1m10/60|": 33900,
  "gueridon|Rond 2 en 1|": 23900,
  "gueridon|Rond|": 8900,
  "gueridon_luxueux|70/55|": 23900,
  "gueridon_luxueux|90/60|": 28900,
  "porte_verre|1m20|": 24900,
  "porte_verre|1m60|": 29900,
  "armoire|2 battants|": 73900,
  "armoire|3 battants|": 114900,
  "duo_luxe|Pose TV 1m20 + Guéridon 70/55|": 44900,
  "duo_luxe|Pose TV 1m60 + Guéridon 90/60|": 54900,
  "complet|Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m20|": 59900,
  "complet|Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m20|": 69900,
  "complet|Pose TV 1m60 + Guéridon 90/60 + Porte verre 1m60|": 78900,
  "complet|Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m60|": 72900,
  "complet|Pose TV 1m60 + Guéridon 70/55 + Porte verre 1m20|": 61900,
  "complet|Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m60|": 64900,
  "complet|Pose TV 1m60 + Guéridon 90/60 + Porte verre 1m20|": 71900,
  "complet|Pose TV 1m60 + Guéridon 70/55 + Porte verre 1m60|": 72900,
};

const HOLIDAY_PROMO_GIFTS: Record<string, string> = {
  "pose_tv|1m20|": "Fleur décorative",
  "pose_tv|1m60|": "Fleur décorative",
  "pose_tv_luxueux|1m20|": "Fleur décorative",
  "pose_tv_luxueux|1m60|": "Fleur décorative",
  "gueridon|70/55|": "Fleur décorative",
  "gueridon|90/60|": "Fleur décorative",
  "gueridon|1m10/60|": "Diffuseur de senteur",
  "gueridon|Rond 2 en 1|": "Fleur décorative",
  "gueridon|Rond|": "Fleur décorative",
  "gueridon_luxueux|70/55|": "Fleur décorative",
  "gueridon_luxueux|90/60|": "Fleur décorative",
  "porte_verre|1m20|": "Diffuseur de senteur",
  "porte_verre|1m60|": "Diffuseur de senteur",
  "armoire|1m20|": "Diffuseur de senteur",
  "armoire|3 battants|": "Sapin de Noël",
  "duo_luxe|Pose TV 1m20 + Guéridon 70/55|": "Diffuseur de senteur",
  "duo_luxe|Pose TV 1m60 + Guéridon 90/60|": "Diffuseur de senteur",
  "complet|Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m20|": "Sapin de Noël",
  "complet|Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m20|": "Sapin de Noël",
  "complet|Pose TV 1m60 + Guéridon 90/60 + Porte verre 1m60|": "Sapin de Noël",
  "complet|Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m60|": "Sapin de Noël",
  "complet|Pose TV 1m60 + Guéridon 70/55 + Porte verre 1m20|": "Sapin de Noël",
  "complet|Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m60|": "Sapin de Noël",
  "complet|Pose TV 1m60 + Guéridon 90/60 + Porte verre 1m20|": "Sapin de Noël",
  "complet|Pose TV 1m60 + Guéridon 70/55 + Porte verre 1m60|": "Sapin de Noël",
};

function promoKey(article: string, dimension: string, tvModel?: string | null): string {
  return `${article}|${dimension}|${article === "television" ? (tvModel || "") : ""}`;
}

export function getPromoPrice(article: string, dimension: string, tvModel?: string | null): number | null {
  return HOLIDAY_PROMO_PRICES[promoKey(article, dimension, tvModel)] ?? null;
}

export function getPromoGift(article: string, dimension: string, tvModel?: string | null): string | null {
  return HOLIDAY_PROMO_GIFTS[promoKey(article, dimension, tvModel)] ?? null;
}

const PROMO_GIFT_DISCOUNTS: Record<string, number> = {
  "Fleur décorative": 400,
  "Diffuseur de senteur": 900,
  "Sapin de Noël": 1000,
};

export type PromoGiftPricing = {
  gift: string;
  /** Réduction par article, en FCFA. */
  discount: number;
  withGift: number;
  withoutGift: number;
};

/** Deux prix promo possibles : le cadeau est déduit du montant total saisi. */
export function getPromoGiftPricing(
  article: string,
  dimension: string,
  tvModel?: string | null,
  quantity: number = 1,
): PromoGiftPricing | null {
  const gift = getPromoGift(article, dimension, tvModel);
  const unitPrice = getPromoPrice(article, dimension, tvModel);
  const discount = gift ? PROMO_GIFT_DISCOUNTS[gift] : undefined;
  if (!gift || unitPrice == null || discount == null) return null;
  const q = Math.max(1, Number(quantity) || 1);
  return {
    gift,
    discount,
    withGift: unitPrice * q,
    withoutGift: (unitPrice - discount) * q,
  };
}

export const PROMO_GIFT_PURCHASE_PRICES: Record<string, number> = {
  "Fleur décorative": 600,
  "Diffuseur de senteur": 900,
  "Sapin de Noël": 2000,
};

export type PromoGiftOutcome = { gift: string; offered: boolean; purchase_price?: number };

export type SaleGainItem = {
  article?: string;
  dimension?: string | null;
  quantity?: number | null;
  promo_gift?: PromoGiftOutcome | null;
};

/** Private breakdown; never replace the total gain used by reports. */
export function getSaleGainBreakdown(totalGain: number, items: SaleGainItem[]) {
  const gifts = items.filter((item) => item.promo_gift?.offered).map((item) => {
    const gift = item.promo_gift!;
    const quantity = Math.max(1, Number(item.quantity) || 1);
    const unitCost = gift.purchase_price ?? PROMO_GIFT_PURCHASE_PRICES[gift.gift] ?? 0;
    const articleLabel = item.article
      ? [getArticleLabel(item.article), item.dimension].filter(Boolean).join(" · ")
      : null;
    return { gift: gift.gift, quantity, unitCost, cost: unitCost * quantity, articleLabel };
  });
  const giftCost = gifts.reduce((sum, gift) => sum + gift.cost, 0);
  return { totalGain, gifts, giftCost, netProfit: totalGain - giftCost };
}

/** Validated gift snapshot: an explicit refusal overrides the eligible amount. */
export function getPromoGiftOutcome(
  amount: number, article: string, dimension: string,
  tvModel?: string | null, quantity = 1, promo: PromoMode = "off",
  giftOffered?: boolean,
): PromoGiftOutcome | null {
  if (promo === "off") return null;
  const pricing = getPromoGiftPricing(article, dimension, tvModel, quantity);
  if (!pricing || !Number.isFinite(amount) || amount < pricing.withoutGift) return null;
  return {
    gift: pricing.gift,
    offered: amount >= pricing.withGift && giftOffered !== false,
    purchase_price: PROMO_GIFT_PURCHASE_PRICES[pricing.gift] ?? 0,
  };
}

/** Offre sans tarif normal confirmé : vente possible seulement pendant la promo. */
export function isPromoOnly(article: string, dimension?: string): boolean {
  const config = ARTICLES[article];
  return !!config && (config.promoOnly === true || config.dimensions.some((d) => d.label === dimension && d.promoOnly));
}

/** "on" = promo active, "off" = prix normaux, "any" = l'un ou l'autre (modification d'une vente existante). */
export type PromoMode = "on" | "off" | "any";

export function getPriceLimits(
  article: string,
  dimension: string,
  tvModel?: string | null,
  quantity?: number | null,
  promo: PromoMode = "off",
): PriceRange | null {
  if (promo !== "off") {
    const p = getPromoPrice(article, dimension, tvModel);
    if (p != null) {
      const giftPricing = getPromoGiftPricing(article, dimension, tvModel, quantity ?? 1);
      const promoMin = giftPricing?.withoutGift ?? p;
      const promoMax = giftPricing?.withGift ?? p;
      if (promo === "on") return { min: promoMin, max: promoMax };
      const normal = getPriceLimits(article, dimension, tvModel, quantity, "off");
      if (!normal) return { min: promoMin, max: promoMax };
      return { min: Math.min(promoMin, normal.min), max: Math.max(promoMax, normal.max) };
    }
  }
  if (article === "television") {
    const p = TV_PRICES[dimension]?.[tvModel || ""];
    return p ? { min: p, max: p } : null;
  }
  const unit = getUnitConfig(article);
  if (unit) {
    const q = Math.max(1, Number(quantity ?? 1));
    return {
      min: unit.minPrice * q,
      max: unit.maxPrice ? unit.maxPrice * q : Number.MAX_SAFE_INTEGER,
    };
  }
  return PRICE_LIMITS[article]?.[dimension] ?? null;
}


// ============================================================
// ASSISTANT GAINS (V5) — table linéaire par +1000 F
// ============================================================
// Map "<article>|<dimension>|<amount>" -> gain
const GAIN_TABLE: Record<string, number> = {
  // Pose TV 1m20
  "pose_tv|1m20|19000": 1500,
  // Pose TV 1m60
  "pose_tv|1m60|25000": 1500,
  "pose_tv|1m60|26000": 1500,
  "pose_tv|1m60|27000": 2000,
  "pose_tv|1m60|28000": 2000,
  "pose_tv|1m60|29000": 3000,
  "pose_tv|1m60|30000": 3000,
  // Pose TV luxueux
  "pose_tv_luxueux|1m20|25000": 2000,
  "pose_tv_luxueux|1m60|35000": 2500,
  // Guéridon 70/55
  "gueridon|70/55|20000": 1500,
  "gueridon_luxueux|70/55|25000": 2000,
  // Guéridon 90/60
  "gueridon|90/60|25000": 1500,
  "gueridon|90/60|26000": 1500,
  "gueridon|90/60|27000": 2000,
  "gueridon_luxueux|90/60|35000": 2500,
  // Guéridon rond
  "gueridon|Rond|10000": 1500,
  "gueridon|Rond|11000": 1500,
  "gueridon|Rond|12000": 2000,
  // Guéridon Rond 2 en 1
  "gueridon|Rond 2 en 1|25000": 1500,
  "gueridon|Rond 2 en 1|26000": 2000,
  "gueridon|Rond 2 en 1|27000": 2000,
  "gueridon|Rond 2 en 1|28000": 2500,
  "gueridon|Rond 2 en 1|29000": 2500,
  "gueridon|Rond 2 en 1|30000": 3000,
  // Porte verre 1m20
  "porte_verre|1m20|25000": 1500,
  "porte_verre|1m20|26000": 1500,
  "porte_verre|1m20|27000": 2000,
  // Porte verre 1m60
  "porte_verre|1m60|30000": 2000,
  "porte_verre|1m60|31000": 2000,
  "porte_verre|1m60|32000": 2500,
  "porte_verre|1m60|33000": 3000,
};

// Pack gain = somme automatique des gains des sous-articles (valeur max)
const PACK_GAIN: Record<string, number> = {
  "Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m20": 5000, // 1500+1500+2000
  "Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m20": 5500, // 1500+2000+2000
  "Pose TV 1m60 + Guéridon 90/60 + Porte verre 1m60": 8000, // 3000+2000+3000
};

// V6 — Gain assistant = 40% du bénéfice (amount - supplier_price).
// Prélèvement hebdomadaire (8 000 FCFA pub Facebook) appliqué au niveau semaine.
export const WEEKLY_DEDUCTION = 8000;

export function computeAssistantGain(
  article: string,
  dimension: string,
  amount: number,
  tvModel?: string | null,
  quantity?: number | null,
): number {
  const supplier = getSupplierPrice(article, dimension, tvModel, quantity);
  const profit = Math.max(0, amount - supplier);
  return Math.round(profit * 0.4);
}

// Bénéfice = montant de vente − (prix d'achat × quantité)
export function computeProfit(
  article: string,
  dimension: string,
  amount: number,
  tvModel?: string | null,
  quantity?: number | null,
): number {
  return amount - getSupplierPrice(article, dimension, tvModel, quantity);
}

/** Validation d'une plage continue de prix. */
export function isAmountWithinLimits(amount: number, limits: PriceRange | null): boolean {
  if (!Number.isFinite(amount) || amount <= 0) return false;
  if (!limits) return true;
  return amount >= limits.min;
}

/**
 * Shared minimum-only validation. Catalogue maxima remain reference prices,
 * not ceilings; promotional gift thresholds determine the gift separately.
 *
 * allowHolidayPromoException must be explicitly enabled by the new-sale flow.
 * It never changes the normal price rules or the promotional gift threshold.
 */
export function isArticleAmountAllowed(
  amount: number,
  article: string,
  dimension: string,
  tvModel?: string | null,
  quantity: number = 1,
  promo: PromoMode = "off",
  allowHolidayPromoException: boolean = false,
): boolean {
  const limits = getPriceLimits(article, dimension, tvModel, quantity, promo);

  if (promo === "off" && isPromoOnly(article, dimension)) {
    return false;
  }

  // Exception réservée à l'armoire 3 battants lorsque la promo des fêtes
  // est active et que le flux de nouvelle vente l'autorise explicitement.
  if (
    allowHolidayPromoException &&
    promo === "on" &&
    article === "armoire" &&
    dimension === "3 battants"
  ) {
    return Number.isFinite(amount) && amount >= 100000;
  }

  return isAmountWithinLimits(amount, limits);
}

// Range of possible gains for a given article+dimension (UX helper)
export function getGainRange(article: string, dimension: string, tvModel?: string | null, promo: PromoMode = "off"): { min: number; max: number } {
  if (!article || !dimension) return { min: 0, max: 0 };
  const limits = getPriceLimits(article, dimension, tvModel, 1, promo);
  const supplier = getSupplierPrice(article, dimension, tvModel);
  if (!limits || limits.max === Number.MAX_SAFE_INTEGER) return { min: 0, max: 0 };
  return {
    min: Math.round(Math.max(0, limits.min - supplier) * 0.4),
    max: Math.round(Math.max(0, limits.max - supplier) * 0.4),
  };
}




export const STATUS_META = {
  programmee: { label: "Programmée", emoji: "📅", className: "bg-status-scheduled text-white" },
  en_cours: { label: "En cours de livraison", emoji: "🚚", className: "bg-status-progress text-status-progress-foreground" },
  discussion_delivery: { label: "Discussion livraison", emoji: "💬", className: "bg-status-progress text-status-progress-foreground" },
  issue_reported: { label: "Problème signalé", emoji: "⚠️", className: "bg-status-cancelled/80 text-white" },
  in_delivery: { label: "Livraison relancée", emoji: "🚚", className: "bg-status-progress text-status-progress-foreground" },
  ready_for_pickup: { label: "Retrait en attente", emoji: "🏪", className: "bg-status-scheduled text-white" },
  picked_up: { label: "Retiré", emoji: "✅", className: "bg-status-delivered text-white" },
  livre: { label: "Livré", emoji: "✅", className: "bg-status-delivered text-white" },
  annule: { label: "Annulé", emoji: "❌", className: "bg-status-cancelled text-white" },
} as const;

export type SaleStatus = keyof typeof STATUS_META;

// V3 — Issue reasons (livraison terrain)
export const ISSUE_REASONS = [
  "client_not_responding",
  "client_not_seen_message",
  "client_will_reply",
  "waiting_client_signal",
  "price_disagreement",
] as const;
export type IssueReason = typeof ISSUE_REASONS[number];

export const ISSUE_REASON_LABELS: Record<IssueReason, string> = {
  client_not_responding: "Client ne répond pas",
  client_not_seen_message: "Client n'a pas vu le message",
  client_will_reply: "Client dit qu'il répondra plus tard",
  waiting_client_signal: "En attente d'un signal du client",
  price_disagreement: "Désaccord sur le prix",
};

// Status considered "delivered" for gains / dashboard / exports
export const DELIVERED_STATUSES = ["livre", "picked_up"] as const;
export function isDeliveredStatus(s?: string | null): boolean {
  return s === "livre" || s === "picked_up";
}

// Format a number with French thousands separator using regular spaces
// (avoid narrow non-breaking spaces that some fonts render as "/").
export function formatAmount(n: number): string {
  return new Intl.NumberFormat("fr-FR")
    .format(Math.round(n))
    .replace(/\u202f|\u00a0/g, " ");
}

export function fmtMoney(n: number): string {
  return formatAmount(n) + " FCFA";
}


export function isoWeekNumber(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}

// Normalize a Beninese phone to international format (229 prefix), digits only.
export function normalizePhone(phone: string): string {
  let d = (phone || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("229")) return d;
  if (d.startsWith("0")) d = d.slice(1);
  if (d.length <= 10) return "229" + d;
  return d;
}

// Build a wa.me link from a raw phone number.
export function waLink(phone: string, text?: string): string {
  const digits = normalizePhone(phone);
  const t = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${digits}${t}`;
}

export const RECEIPT_WHATSAPP_MESSAGE =
  "Voici votre facture d'achat chez AllôLuxe. Merci pour votre confiance et à très bientôt.";

export const SHOP_PHONE = "+229 59 49 64 76";
export const SHOP_NAME = "AllôLuxe";
export const SHOP_ADDRESS = "Abomey-Calavi · Carrefour Gbègnigan";

export const CUSTOM_CATEGORIES = [
  { value: "moquette", label: "Moquette", needsDimension: true },
  { value: "rideaux", label: "Rideaux", needsDimension: true },
  { value: "woofer", label: "Woofer", needsDimension: false },
  { value: "ventilo", label: "Ventilo", needsDimension: false },
  { value: "autre", label: "Autre", needsDimension: false },
] as const;
