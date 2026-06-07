// Business configuration: articles, dimensions, supplier prices, colors,
// pack/luxe handling, TV models, assistant gain, role-based sanitization.

export type ArticleConfig = {
  label: string;
  dimensions: { label: string; supplierPrice: number }[];
  noColor?: boolean;
};

// Order matters: this is the dropdown order in Sales form.
export const ARTICLES: Record<string, ArticleConfig> = {
  pose_tv: {
    label: "Pose TV",
    dimensions: [
      { label: "1m20", supplierPrice: 15000 },
      { label: "1m60", supplierPrice: 20000 },
    ],
  },
  armoire: {
    label: "Armoire",
    dimensions: [
      { label: "2 battants", supplierPrice: 60000 },
      { label: "3 battants", supplierPrice: 85000 },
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
  television: {
    label: "Télévision",
    noColor: true,
    // supplier price resolved server-side from getTvSupplierPrice(dim, model)
    dimensions: [
      { label: '32"', supplierPrice: 0 },
      { label: '45"', supplierPrice: 0 },
      { label: '50"', supplierPrice: 0 },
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
  pose_tv_luxueux: {
    label: "Pose TV Modèle luxueux",
    dimensions: [
      { label: "1m20", supplierPrice: 17500 },
      { label: "1m60", supplierPrice: 22500 },
    ],
  },
  gueridon_luxueux: {
    label: "Guéridon Modèle luxueux",
    dimensions: [
      { label: "70/55", supplierPrice: 17500 },
      { label: "90/60", supplierPrice: 22500 },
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

export function getSupplierPrice(articleKey: string, dimension: string, tvModel?: string | null): number {
  if (articleKey === "television") return getTvSupplierPrice(dimension, tvModel || "");
  const a = ARTICLES[articleKey];
  if (!a) return 0;
  const d = a.dimensions.find((x) => x.label === dimension);
  return d?.supplierPrice ?? 0;
}

export function getArticleLabel(key: string): string {
  return ARTICLES[key]?.label ?? key;
}

// Assistant gain calculation per item.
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
      if (dimension === "2 battants" && amount >= 70000 && amount <= 90000) return 5000;
      if (dimension === "3 battants" && amount >= 100000 && amount <= 125000) return 10000;
      return 0;
    case "complet":
      if (dimension.includes("90/60 + Porte verre 1m60")) return 7500;
      if (dimension.includes("90/60 + Porte verre 1m20")) return 6000;
      return 5000;
    case "television":
      return 0;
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
