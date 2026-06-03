import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { listDeliveries, confirmDelivery } from "@/lib/sales.functions";
import { STATUS_META, fmtMoney, getArticleLabel, type SaleStatus } from "@/lib/config";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Check } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/deliveries")({
  component: DeliveriesPage,
});

function DeliveriesPage() {
  const fn = useServerFn(listDeliveries);
  const confirm = useServerFn(confirmDelivery);
  const qc = useQueryClient();
  const { data: items = [] } = useQuery({ queryKey: ["deliveries"], queryFn: () => fn() });
  const [tab, setTab] = useState<"en_cours" | "livre">("en_cours");

  const filtered = useMemo(() => items.filter((s: any) => s.status === tab), [items, tab]);

  const m = useMutation({
    mutationFn: (id: string) => confirm({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Livraison confirmée"); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold">Livraisons</h2>
        <p className="text-sm text-muted-foreground">{items.length} au total</p>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList className="grid grid-cols-2 w-full">
          <TabsTrigger value="en_cours">🚚 En cours</TabsTrigger>
          <TabsTrigger value="livre">✅ Livrées</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="space-y-3">
        {filtered.map((s: any) => {
          const meta = STATUS_META[s.status as SaleStatus];
          return (
            <Card key={s.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${meta.className}`}>
                    {meta.emoji} {meta.label}
                  </span>
                  <div className="mt-2 font-semibold">{getArticleLabel(s.article)} · {s.dimension}</div>
                  <div className="text-sm text-muted-foreground">Couleur: {s.color}</div>
                  <div className="text-sm">
                    📞 <a href={`tel:${s.client_phone}`} className="text-primary font-medium">{s.client_phone}</a>
                  </div>
                </div>
                <div className="text-right font-bold">{fmtMoney(Number(s.amount))}</div>
              </div>
              {s.status === "en_cours" && (
                <Button className="mt-3 w-full bg-status-delivered hover:bg-status-delivered/90"
                  onClick={() => m.mutate(s.id)} disabled={m.isPending}>
                  <Check className="w-4 h-4 mr-1" /> Confirmer la livraison
                </Button>
              )}
              {s.delivered_at && (
                <div className="text-[11px] text-muted-foreground mt-2">
                  Livré le {new Date(s.delivered_at).toLocaleString("fr-FR")}
                </div>
              )}
            </Card>
          );
        })}
        {filtered.length === 0 && <p className="text-center text-muted-foreground py-12 text-sm">Aucune livraison.</p>}
      </div>
    </div>
  );
}
