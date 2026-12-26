import { fmtMoney, getSaleGainBreakdown, type SaleGainItem } from "@/lib/config";

/** Internal sale detail only; intentionally not used by invoice generators. */
export function SaleGainBreakdown({ totalGain, items }: {
  totalGain: number;
  items: SaleGainItem[];
}) {
  const breakdown = getSaleGainBreakdown(totalGain, items);
  return (
    <div className="mt-2 space-y-1 text-xs">
      <div className="font-semibold text-profit">Gain total : {fmtMoney(totalGain)}</div>
      <details className="text-muted-foreground" onClick={(event) => event.stopPropagation()}>
        <summary className="cursor-pointer">Répartition du gain · hors facture</summary>
        <div className="mt-1 space-y-1">
          <div>Nombre de gadgets offerts : {breakdown.gifts.reduce((sum, gift) => sum + gift.quantity, 0)}</div>
          {breakdown.gifts.map((gift, index) => (
            <div key={index}>
              {gift.articleLabel && <span>{gift.articleLabel} — </span>}
              {gift.quantity} × {gift.gift} : {fmtMoney(gift.cost)}
            </div>
          ))}
          {breakdown.gifts.length === 0 && <div>Aucun gadget offert sur cette vente.</div>}
          <div>Gadgets à soustraire : {fmtMoney(breakdown.giftCost)}</div>
          <div className={breakdown.netProfit >= 0 ? "text-profit font-medium" : "text-destructive font-medium"}>
            Bénéfice sur vente : {fmtMoney(breakdown.netProfit)}
          </div>
        </div>
      </details>
    </div>
  );
}