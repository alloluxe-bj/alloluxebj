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
  const [issueFor, setIssueFor] = useState<string | null>(null);
  const reportFn = useServerFn(reportDeliveryIssue);

  const isDelivery = !!me?.isDelivery;
  const myId = me?.userId;

  // "En cours" = active delivery flow ; "Livré" = finalized
  const inProgressStatuses = ["en_cours", "discussion_delivery", "in_delivery", "issue_reported"];

  // Compute proximity score: deliveries with delivery_time today come first
  // (urgent / late first), then deliveries without time, then by creation date.
  function proximityKey(s: any): number {
    const t: string | null = s.delivery_time;
    if (!t) return Number.MAX_SAFE_INTEGER - 1;
    const today = new Date();
    const [hh, mm] = t.split(":").map((n: string) => parseInt(n, 10));
    const target = new Date(today);
    if (s.scheduled_delivery_date) {
      const [y, mo, d] = s.scheduled_delivery_date.split("-").map((n: string) => parseInt(n, 10));
      target.setFullYear(y, mo - 1, d);
    }
    target.setHours(hh || 0, mm || 0, 0, 0);
    // Distance in minutes; late deliveries (negative diff) become very small (urgent)
    const diffMin = (target.getTime() - Date.now()) / 60000;
    return diffMin < 0 ? diffMin - 1_000_000 : diffMin; // late first
  }

  const filtered = useMemo(() => {
    const base = items.filter((s: any) => {
      if (tab === "en_cours") return inProgressStatuses.includes(s.status);
      if (tab === "livre") {
        if (s.status !== "livre") return false;
        if (isDelivery) return s.assigned_to === myId;
        return true;
      }
      return false;
    });
    if (tab !== "en_cours") return base;
    return [...base].sort((a, b) => proximityKey(a) - proximityKey(b));
  }, [items, tab, isDelivery, myId]);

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
  const report = useMutation({
    mutationFn: (vars: { id: string; reason: any; prices?: any }) =>
      reportFn({ data: {
        id: vars.id, reason: vars.reason,
        price_announced: vars.prices?.price_announced,
        price_client: vars.prices?.price_client,
        price_final: vars.prices?.price_final,
      } }),
    onSuccess: () => {
      qc.invalidateQueries(); setIssueFor(null);
      toast.success("Problème signalé à l'équipe");
    },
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
          const canAct = inProgressStatuses.includes(s.status) && s.status !== "issue_reported";
          return (
            <Card key={s.id} className="p-4 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${meta?.className ?? ""}`}>
                      {meta?.emoji} {meta?.label}
                    </span>
                    {s.is_unassigned && canAct && (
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
                  {s.delivery_time && inProgressStatuses.includes(s.status) && (
                    <div className="text-xs mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 font-medium">
                      🕒 {String(s.delivery_time).slice(0, 5)}
                      {s.scheduled_delivery_date && ` · ${s.scheduled_delivery_date}`}
                    </div>
                  )}
                  {s.status === "issue_reported" && s.issue_reason && (
                    <div className="mt-2 text-xs bg-status-cancelled/10 text-status-cancelled rounded-lg p-2">
                      <div className="font-semibold flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> {ISSUE_REASON_LABELS[s.issue_reason as keyof typeof ISSUE_REASON_LABELS] ?? s.issue_reason}
                      </div>
                      {s.issue_reason === "price_disagreement" && (
                        <div className="mt-1 space-y-0.5">
                          {s.issue_price_announced != null && <div>Prix annoncé: <b>{fmtMoney(Number(s.issue_price_announced))}</b></div>}
                          {s.issue_price_client != null && <div>Prix client: <b>{fmtMoney(Number(s.issue_price_client))}</b></div>}
                          {s.issue_price_final != null && <div>Prix final souhaité: <b>{fmtMoney(Number(s.issue_price_final))}</b></div>}
                        </div>
                      )}
                      <div className="mt-1 italic">En attente de relance par l'équipe.</div>
                    </div>
                  )}
                </div>
                <div className="text-right font-bold text-lg">{fmtMoney(Number(s.amount))}</div>
              </div>

              {canAct && s.is_unassigned && (
                <Button className="mt-3 w-full bg-primary hover:bg-primary/90 rounded-xl"
                  onClick={() => c.mutate(s.id)} disabled={c.isPending}>
                  <HandHeart className="w-4 h-4 mr-1" /> Je gère cette livraison
                </Button>
              )}
              {canAct && !s.is_unassigned && isMine && (
                <div className="space-y-2 mt-3">
                  <div className="flex gap-2">
                    <Button className="flex-1 bg-status-delivered hover:bg-status-delivered/90 rounded-xl"
                      onClick={() => m.mutate(s.id)} disabled={m.isPending}>
                      <Check className="w-4 h-4 mr-1" /> Confirmer
                    </Button>
                    <Button variant="outline" className="rounded-xl"
                      onClick={() => w.mutate(s.id)} disabled={w.isPending}>
                      <Undo2 className="w-4 h-4 mr-1" /> Je passe
                    </Button>
                  </div>
                  <Button variant="outline" className="w-full rounded-xl border-status-cancelled/40 text-status-cancelled hover:bg-status-cancelled/10"
                    onClick={() => setIssueFor(s.id)}>
                    <AlertTriangle className="w-4 h-4 mr-1" /> Signaler un problème
                  </Button>
                </div>
              )}
              {canAct && !s.is_unassigned && !isMine && !isDelivery && (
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

      <IssueReportDialog
        open={!!issueFor}
        onOpenChange={(v) => !v && setIssueFor(null)}
        submitting={report.isPending}
        onSubmit={(payload) => {
          if (!issueFor) return;
          report.mutate({
            id: issueFor,
            reason: payload.reason,
            prices: payload.reason === "price_disagreement" ? {
              price_announced: payload.price_announced,
              price_client: payload.price_client,
              price_final: payload.price_final,
            } : undefined,
          });
        }}
      />
    </div>
  );
}

