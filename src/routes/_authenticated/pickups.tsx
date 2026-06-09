import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listPickups, confirmPickup } from "@/lib/sales.functions";
import { fmtMoney, getArticleLabel, STATUS_META, type SaleStatus, waLink } from "@/lib/config";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Check, MessageCircle, Store } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/pickups")({
  component: PickupsPage,
});

function PickupsPage() {
  const fn = useServerFn(listPickups);
  const confirm = useServerFn(confirmPickup);
  const qc = useQueryClient();
  const { data: items = [] } = useQuery({
    queryKey: ["pickups"], queryFn: () => fn(), staleTime: 30_000,
  });
  const m = useMutation({
    mutationFn: (id: string) => confirm({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Retrait confirmé"); },
    onError: (e: any) => toast.error(e.message),
  });

  const pending = items.filter((s: any) => s.status === "ready_for_pickup");
  const done = items.filter((s: any) => s.status === "picked_up");

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <Store className="w-5 h-5" /> Retraits boutique
        </h2>
        <p className="text-sm text-muted-foreground">
          {pending.length} en attente · {done.length} retirés
        </p>
      </div>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold uppercase text-muted-foreground">En attente</h3>
        {pending.map((s: any) => {
          const meta = STATUS_META[s.status as SaleStatus];
          return (
            <Card key={s.id} className="p-4 rounded-2xl shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${meta.className}`}>
                    {meta.emoji} {meta.label}
                  </span>
                  <div className="mt-2 font-semibold">{getArticleLabel(s.article)} · {s.dimension}</div>
                  {s.color && s.color !== "—" && <div className="text-sm text-muted-foreground">Couleur: {s.color}</div>}
                  <div className="text-sm mt-1">
                    <a href={waLink(s.client_phone)} target="_blank" rel="noreferrer"
                      className="text-primary font-medium inline-flex items-center gap-1">
                      <MessageCircle className="w-3.5 h-3.5" /> {s.client_phone}
                    </a>
                  </div>
                </div>
                <div className="text-right font-bold text-lg">{fmtMoney(Number(s.amount))}</div>
              </div>
              <Button className="mt-3 w-full bg-status-delivered hover:bg-status-delivered/90 rounded-xl"
                onClick={() => m.mutate(s.id)} disabled={m.isPending}>
                <Check className="w-4 h-4 mr-1" /> Confirmer retrait client
              </Button>
            </Card>
          );
        })}
        {pending.length === 0 && <p className="text-sm text-muted-foreground py-6 text-center">Aucun retrait en attente.</p>}
      </section>

      {done.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold uppercase text-muted-foreground">Récents retirés</h3>
          {done.slice(0, 20).map((s: any) => (
            <Card key={s.id} className="p-3 rounded-2xl flex justify-between items-center">
              <div className="text-sm">
                <div className="font-medium">{getArticleLabel(s.article)} · {s.dimension}</div>
                <div className="text-xs text-muted-foreground">{s.client_phone}</div>
              </div>
              <div className="text-right">
                <div className="font-semibold">{fmtMoney(Number(s.amount))}</div>
                {s.delivered_at && (
                  <div className="text-[10px] text-muted-foreground">
                    {new Date(s.delivered_at).toLocaleString("fr-FR")}
                  </div>
                )}
              </div>
            </Card>
          ))}
        </section>
      )}
    </div>
  );
}
