// Business configuration: articles, dimensions, supplier prices, colors,
// pack/luxe handling, assistant gain, role-based sanitization.

export type ArticleConfig = {
  label: string;
  dimensions: { label: string; supplierPrice: number }[];
};

export const ARTICLES: Record<string, ArticleConfig> = {
  pose_tv: {
    label: "Pose TV",
    dimensions: [
      { label: "1m20", supplierPrice: 15000 },
      { label: "1m60", supplierPrice: 20000 },
    ],
  },
  pose_tv_luxueux: {
    label: "Pose TV Modèle luxueux",
    dimensions: [
      { label: "1m20", supplierPrice: 17500 },
      { label: "1m60", supplierPrice: 22500 },
    ],
  },
  gueridon: {
    label: "Guéridon",
    dimensions: [
      { label: "70/55", supplierPrice: 15000 },
      { label: "90/60", supplierPrice: 20000 },
      { label: "Rond", supplierPrice: 6000 },
    ],
  },
  gueridon_luxueux: {
    label: "Guéridon Modèle luxueux",
    dimensions: [
      { label: "70/55", supplierPrice: 17500 },
      { label: "90/60", supplierPrice: 22500 },
    ],
  },
  porte_verre: {
    label: "Porte verre",
    dimensions: [
      { label: "1m20", supplierPrice: 20000 },
      { label: "1m60", supplierPrice: 25000 },
    ],
  },
  armoire: {
    label: "Armoire",
    dimensions: [
      { label: "2 battants", supplierPrice: 60000 },
      { label: "3 battants", supplierPrice: 85000 },
    ],
  },
  complet: {
    label: "Complet (pack)",
    dimensions: [
      { label: "Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m20", supplierPrice: 50000 },
      { label: "Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m20", supplierPrice: 55000 },
      { label: "Pose TV 1m60 + Guéridon 90/60 + Porte verre 1m60", supplierPrice: 65000 },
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

export function getSupplierPrice(articleKey: string, dimension: string): number {
  const a = ARTICLES[articleKey];
  if (!a) return 0;
  const d = a.dimensions.find((x) => x.label === dimension);
  return d?.supplierPrice ?? 0;
}

export function getArticleLabel(key: string): string {
  return ARTICLES[key]?.label ?? key;
}

// Assistant gain calculation per item (article + dimension + amount).
export function computeAssistantGain(article: string, dimension: string, amount: number): number {
  switch (article) {
    case "pose_tv":
    case "pose_tv_luxueux":
      if (amount >= 30000) return 3000;
      if (amount >= 28000) return 2500;
      if (amount >= 19000) return 1500;
      return 0;
    case "gueridon":
    case "gueridon_luxueux":
      if (dimension === "Rond") {
        if (amount >= 12000) return 2000;
        if (amount >= 10000) return 1500;
        return 0;
      }
      if (amount >= 27000) return 2500;
      if (amount >= 20000) return 2000;
      return 0;
    case "porte_verre":
      if (amount >= 33000) return 3000;
      if (amount >= 30001) return 2500;
      if (amount >= 30000) return 2000;
      if (amount >= 27000) return 2500;
      if (amount >= 25000) return 2000;
      return 0;
    case "armoire":
      if (dimension === "2 battants") {
        if (amount >= 70000 && amount <= 90000) return 5000;
        return 0;
      }
      if (dimension === "3 battants") {
        if (amount >= 100000 && amount <= 125000) return 10000;
        return 0;
      }
      return 0;
    case "complet":
      // Pack tiers: 50k→5000, 55k→6000, 65k→7500
      if (dimension.includes("90/60 + Porte verre 1m60")) return 7500;
      if (dimension.includes("90/60 + Porte verre 1m20")) return 6000;
      return 5000;
    default:
      return 0;
  }
}

export const STATUS_META = {
  programmee: { label: "Programmée", emoji: "📅", className: "bg-status-scheduled text-white" },
  en_cours: { label: "En cours de livraison", emoji: "🚚", className: "bg-status-progress text-status-progress-foreground" },
  livre: { label: "Livré", emoji: "✅", className: "bg-status-delivered text-white" },
  annule: { label: "Annulé", emoji: "❌", className: "bg-status-cancelled text-white" },
} as const;

export type SaleStatus = keyof typeof STATUS_META;

export function fmtMoney(n: number): string {
  return new Intl.NumberFormat("fr-FR").format(Math.round(n)) + " FCFA";
}

export function isoWeekNumber(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}

// Build a wa.me link from a raw phone number.
export function waLink(phone: string, text?: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  const t = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${digits}${t}`;
}

export const RECEIPT_WHATSAPP_MESSAGE =
  "Voici votre facture d'achat chez AllôLuxe. Merci pour votre confiance et à très bientôt.";
