// Business configuration: articles, dimensions, supplier prices, colors.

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
  gueridon: {
    label: "Guéridon",
    dimensions: [
      { label: "70/55", supplierPrice: 15000 },
      { label: "90/60", supplierPrice: 20000 },
      { label: "Rond", supplierPrice: 6000 },
    ],
  },
  porte_verre: {
    label: "Porte verre",
    dimensions: [
      { label: "1m20", supplierPrice: 20000 },
      { label: "1m60", supplierPrice: 25000 },
    ],
  },
};

export const COLORS = ["Noir", "Blanc", "Marron", "Beige", "Gris"] as const;

export function getSupplierPrice(articleKey: string, dimension: string): number {
  const a = ARTICLES[articleKey];
  if (!a) return 0;
  const d = a.dimensions.find((x) => x.label === dimension);
  return d?.supplierPrice ?? 0;
}

export function getArticleLabel(key: string): string {
  return ARTICLES[key]?.label ?? key;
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
