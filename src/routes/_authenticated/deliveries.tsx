import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import {
  listDeliveries, confirmDelivery, claimDelivery, withdrawDelivery, reportDeliveryIssue,
} from "@/lib/sales.functions";
import { getMe } from "@/lib/auth.functions";
import {
  STATUS_META, fmtMoney, getArticleLabel, waLink, ISSUE_REASON_LABELS, ARTICLES, type SaleStatus,
} from "@/lib/config";
import { SaleItems } from "@/components/SaleItems";
import { SaleChatDialog } from "@/components/SaleChatDialog";
import { useSaleChatMeta, SaleChatButton, SaleChatAlert, isInteractiveTarget } from "@/components/SaleChatIndicator";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Check, MessageCircle, HandHeart, Undo2, AlertTriangle, Filter, X } from "lucide-react";
import { IssueReportDialog } from "@/components/IssueReportDialog";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/deliveries")({
  head: () => ({ meta: [{"title": "Livraisons · AllôLuxe"}, {"name": "description", "content": "Suivi des livraisons et discussions par vente AllôLuxe."}, {"property": "og:title", "content": "Livraisons · AllôLuxe"}, {"property": "og:description", "content": "Suivi des livraisons et discussions par vente AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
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
  const [chatSale, setChatSale] = useState<{ id: string; number?: string | null } | null>(null);
  const reportFn = useServerFn(reportDeliveryIssue);

  // Filters
  const [showFilters, setShowFilters] = useState(false);
  const [fDate, setFDate] = useState("");
  const [fNumber, setFNumber] = useState("");
  const [fArticle, setFArticle] = useState<string>("");
  const filtersActive = !!(fDate || fNumber || fArticle);
  function resetFilters() { setFDate(""); setFNumber(""); setFArticle(""); }

  const isDelivery = !!me?.isDelivery;
  const myId = me?.userId;

  const inProgressStatuses = ["en_cours", "discussion_delivery", "in_delivery", "issue_reported"];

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
    const diffMin = (target.getTime() - Date.now()) / 60000;
    return diffMin < 0 ? diffMin - 1_000_000 : diffMin;
  }

  function matchesFilters(s: any): boolean {
    if (fArticle && s.article !== fArticle) return false;
    if (fNumber && !String(s.client_phone ?? "").toLowerCase().includes(fNumber.toLowerCase().trim())) return false;
    if (fDate) {
      const refDate = (s.scheduled_delivery_date ?? (s.delivered_at ?? s.created_at)?.slice?.(0, 10) ?? "");
      if (!String(refDate).startsWith(fDate)) return false;
    }
    return true;
  }

  const filtered = useMemo(() => {
    const base = items.filter((s: any) => {
      if (tab === "en_cours" && !inProgressStatuses.includes(s.status)) return false;
      if (tab === "livre") {
        if (s.status !== "livre") return false;
        if (isDelivery && s.assigned_to !== myId) return false;
      }
      return matchesFilters(s);
    });
    if (tab !== "en_cours") return base;
    return [...base].sort((a, b) => proximityKey(a) - proximityKey(b));
  }, [items, tab, isDelivery, myId, fDate, fNumber, fArticle]);
  const chatMeta = useSaleChatMeta(filtered.map((s: any) => s.id));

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
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-2xl font-bold">Livraisons</h2>
          <p className="text-sm text-muted-foreground">{items.length} au total · {filtered.length} affichées</p>
        </div>
        <Button variant={filtersActive ? "default" : "outline"} size="sm"
          onClick={() => setShowFilters((v) => !v)} className="rounded-xl">
          <Filter className="w-4 h-4 mr-1" />
          {filtersActive ? "Filtres actifs" : "Filtres"}
        </Button>
      </div>

      {showFilters && (
        <Card className="p-3 rounded-2xl space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Input type="date" value={fDate} onChange={(e) => setFDate(e.target.value)}
              placeholder="Date" className="h-9" />
            <Input value={fNumber} onChange={(e) => setFNumber(e.target.value)}
              placeholder="📞 Numéro client" className="h-9" inputMode="tel" />
            <Select value={fArticle || "__all__"} onValueChange={(v) => setFArticle(v === "__all__" ? "" : v)}>
              <SelectTrigger className="h-9"><SelectValue placeholder="📦 Article" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Tous les articles</SelectItem>
                {Object.entries(ARTICLES).filter(([k]) => k !== "autre").map(([k, v]) => (
                  <SelectItem key={k} value={k}>{v.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {filtersActive && (
            <Button variant="ghost" size="sm" onClick={resetFilters} className="text-xs">
              <X className="w-3 h-3 mr-1" /> Réinitialiser
            </Button>
          )}
        </Card>
      )}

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
            <Card key={s.id} className="p-4 rounded-2xl shadow-sm hover:shadow-md transition-shadow cursor-pointer"
              onClick={(e) => { if (!isInteractiveTarget(e)) setChatSale({ id: s.id, number: s.sale_number }); }}>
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
                    {!isDelivery && <SaleChatAlert meta={chatMeta.get(s.id)} />}
                    {s.sale_number && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted font-mono">N° {s.sale_number}</span>
                    )}
                  </div>
                  <SaleItems sale={s} />
                  {s.comment && (
                    <div className="text-xs mt-2 rounded-lg bg-muted px-2 py-1">💬 {s.comment}</div>
                  )}
                  <div className="text-[11px] text-muted-foreground mt-1 space-y-0.5">
                    {s.created_at && <div>Ajoutée le {new Date(s.created_at).toLocaleString("fr-FR")}</div>}
                    {s.delivered_at && <div>Livrée le {new Date(s.delivered_at).toLocaleString("fr-FR")}</div>}
                  </div>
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
              <div className="mt-3">
                <SaleChatButton meta={chatMeta.get(s.id)}
                  onOpen={() => setChatSale({ id: s.id, number: s.sale_number })} />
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

      {chatSale && (
        <SaleChatDialog saleId={chatSale.id} saleNumber={chatSale.number} open
          onOpenChange={(v) => { if (!v) setChatSale(null); }} />
      )}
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
