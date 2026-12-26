import { Checkbox } from "@/components/ui/checkbox";
import { type PromoGiftPricing } from "@/lib/config";

export function PromoGiftChoice({ pricing, amount, offered, onChange }: {
  pricing: PromoGiftPricing; amount: number; offered?: boolean;
  onChange: (offered: boolean) => void;
}) {
  const eligible = amount >= pricing.withGift;
  const checked = eligible && offered !== false;
  return (
    <div className="space-y-1.5 rounded-lg border p-2">
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={checked} disabled={!eligible}
          onCheckedChange={(value) => onChange(value === true)} />
        <span>Cadeau réellement offert : {pricing.gift}</span>
      </label>
      <p className="text-[11px] text-muted-foreground">
        {checked
          ? "Le coût de ce cadeau sera soustrait dans le détail du bénéfice, hors facture."
          : "Aucun cadeau déduit du bénéfice pour cet article."}
        {!eligible && " Le montant est inférieur au tarif avec cadeau."}
      </p>
    </div>
  );
}