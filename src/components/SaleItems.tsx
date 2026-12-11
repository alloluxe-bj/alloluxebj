import { getArticleLabel, getUnitConfig, type PromoGiftOutcome } from "@/lib/config";
import { ArticleImage } from "@/components/ColorImageInput";

export type SaleItemView = {
  article: string;
  dimension?: string | null;
  color?: string | null;
  color_image?: string | null;
  tv_model?: string | null;
  quantity?: number | null;
  promo_gift?: PromoGiftOutcome | null;
};

/** Normalise une vente en liste complète d'articles (principal + 2e + 3e + illimités). */
export function normalizeSaleItems(sale: any): SaleItemView[] {
  if (!sale) return [];
  // La photo + la quantité de l'article principal sont stockées dans `items`.
  const mainMeta = sale.items && typeof sale.items === "object" && !Array.isArray(sale.items)
    ? sale.items : {};
  const main: SaleItemView = {
    article: sale.article,
    dimension: sale.dimension,
    color: sale.color && sale.color !== "—" ? sale.color : null,
    color_image: sale.color_image ?? mainMeta.color_image ?? null,
    tv_model: sale.tv_model,
    quantity: sale.quantity ?? mainMeta.quantity ?? null,
    promo_gift: mainMeta.promo_gift ?? null,
  };
  const extras = [
    sale.second_item,
    sale.third_item,
    ...(Array.isArray(sale.extra_items) ? sale.extra_items : []),
  ].filter(Boolean) as SaleItemView[];
  return [main, ...extras];
}

/** Affiche TOUS les articles d'une vente, sans limite, avec photos et quantités. */
export function SaleItems({ sale }: { sale: any }) {
  const items = normalizeSaleItems(sale);
  return (
    <div className="mt-2 space-y-1.5">
      {items.map((it, i) => {
        const unit = getUnitConfig(it.article);
        const qty = Math.max(1, Number(it.quantity) || 1);
        return (
          <div key={i} className={i === 0 ? "flex items-start gap-2" : "flex items-start gap-2 pl-2 border-l-2 border-primary/40"}>
            {it.color_image && <ArticleImage path={it.color_image} className="w-12 h-12 rounded-lg object-cover shrink-0" />}
            <div className="min-w-0">
              <div className={i === 0 ? "font-semibold" : "text-xs font-medium"}>
                {i > 0 && "+ "}
                {getArticleLabel(it.article)}
                {unit ? ` · ${qty} ${unit.label ?? ""}`.trimEnd() : it.dimension ? ` · ${it.dimension}` : ""}
                {it.tv_model ? ` (${it.tv_model})` : ""}
              </div>
              {it.color && <div className="text-xs text-muted-foreground">Couleur: {it.color}</div>}
              {it.promo_gift && (
                <div className="text-xs text-primary">
                  {it.promo_gift.offered
                    ? `🎁 Cadeau offert : ${it.promo_gift.gift}`
                    : `Sans ${it.promo_gift.gift.toLowerCase()}`}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
