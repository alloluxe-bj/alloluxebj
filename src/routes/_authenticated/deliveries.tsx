import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import {
  listDeliveries, confirmDelivery, claimDelivery, withdrawDelivery, reportDeliveryIssue,
} from "@/lib/sales.functions";
import { getMe } from "@/lib/auth.functions";
import {
  STATUS_META, fmtMoney, getArticleLabel, waLink, ISSUE_REASON_LABELS, type SaleStatus,
} from "@/lib/config";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Check, MessageCircle, HandHeart, Undo2, AlertTriangle } from "lucide-react";
import { IssueReportDialog } from "@/components/IssueReportDialog";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/deliveries")({
  component: DeliveriesPage,
});

function DeliveriesPage() {
  const fn = useServerFn(listDeliveries);
  const confirm = useServerFn(confirmDelivery);
  const claim = useServerFn(claimDelivery);
  const withdraw = useServerFn(withdrawDelivery);
  const meFn = useServerFn(getMe);
  const qc = useQueryClient();
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => meFn() });
  const { data: items = [] } = useQuery({
    queryKey: ["deliveries"], queryFn: () => fn(), staleTime: 30_000,
  });
  const [tab, setTab] = useState<"en_cours" | "livre">("en_cours");

  const isDelivery = !!me?.isDelivery;
  const myId = me?.userId;

  const filtered = useMemo(() => items.filter((s: any) => {
    if (s.status !== tab) return false;
    if (isDelivery && tab === "livre") return s.assigned_to === myId; // history scope
    return true;
  }), [items, tab, isDelivery, myId]);

  const m = useMutation({
    mutationFn: (id: string) => confirm({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Livraison confirmée"); },
    onError: (e: any) => toast.error(e.message),
  });
  const c = useMutation({
    mutationFn: (id: string) => claim({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Livraison prise en charge"); },
    onError: (e: any) => toast.error(e.message),
  });
  const w = useMutation({
    mutationFn: (id: string) => withdraw({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Livraison remise dans le pool"); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold">Livraisons</h2>
        <p className="text-sm text-muted-foreground">{items.length} au total</p>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList className="grid grid-cols-2 w-full rounded-xl">
          <TabsTrigger value="en_cours" className="rounded-lg">🚚 En cours</TabsTrigger>
          <TabsTrigger value="livre" className="rounded-lg">✅ Livrées</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="space-y-3">
        {filtered.map((s: any) => {
          const meta = STATUS_META[s.status as SaleStatus];
          const isMine = s.assigned_to === myId;
          return (
            <Card key={s.id} className="p-4 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${meta.className}`}>
                      {meta.emoji} {meta.label}
                    </span>
                    {s.is_unassigned && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-status-progress/20 text-status-progress-foreground">
                        À prendre
                      </span>
                    )}
                    {isMine && !s.is_unassigned && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/15 text-primary">Assigné à moi</span>
                    )}
                  </div>
                  <div className="mt-2 font-semibold">{getArticleLabel(s.article)} · {s.dimension}</div>
                  <div className="text-sm text-muted-foreground">Couleur: {s.color}</div>
                  {s.second_item && (
                    <div className="text-xs mt-1 pl-2 border-l-2 border-primary/40">
                      + {getArticleLabel(s.second_item.article)} · {s.second_item.dimension}
                    </div>
                  )}
                  <div className="text-sm">
                    <a href={waLink(s.client_phone)} target="_blank" rel="noreferrer"
                      className="text-primary font-medium inline-flex items-center gap-1">
                      <MessageCircle className="w-3.5 h-3.5" /> {s.client_phone}
                    </a>
                  </div>
                </div>
                <div className="text-right font-bold text-lg">{fmtMoney(Number(s.amount))}</div>
              </div>

              {s.status === "en_cours" && s.is_unassigned && (
                <Button className="mt-3 w-full bg-primary hover:bg-primary/90 rounded-xl"
                  onClick={() => c.mutate(s.id)} disabled={c.isPending}>
                  <HandHeart className="w-4 h-4 mr-1" /> Je gère cette livraison
                </Button>
              )}
              {s.status === "en_cours" && !s.is_unassigned && isMine && (
                <div className="flex gap-2 mt-3">
                  <Button className="flex-1 bg-status-delivered hover:bg-status-delivered/90 rounded-xl"
                    onClick={() => m.mutate(s.id)} disabled={m.isPending}>
                    <Check className="w-4 h-4 mr-1" /> Confirmer
                  </Button>
                  <Button variant="outline" className="rounded-xl"
                    onClick={() => w.mutate(s.id)} disabled={w.isPending}>
                    <Undo2 className="w-4 h-4 mr-1" /> Je passe
                  </Button>
                </div>
              )}
              {s.status === "en_cours" && !s.is_unassigned && !isMine && !isDelivery && (
                <Button className="mt-3 w-full bg-status-delivered hover:bg-status-delivered/90 rounded-xl"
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
