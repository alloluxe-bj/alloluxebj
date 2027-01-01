import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import {
  listSales, createSale, updateSale, cancelSale, softDeleteSale, reactivateSale,
  listAvailableLivreurs, generateReceipt, relaunchDelivery,
} from "@/lib/sales.functions";
import { listCustomArticles, createCustomArticle } from "@/lib/custom_articles.functions";
import { listAssistants as listAssistantsForBeneficiary } from "@/lib/payouts.functions";

import { getMe } from "@/lib/auth.functions";
import {
  ARTICLES, COLORS, STATUS_META, fmtMoney, formatAmount, getArticleLabel,
  computeAssistantGain, getGainRange, getPriceLimits, waLink, RECEIPT_WHATSAPP_MESSAGE,
  getTvModelOptions, CUSTOM_CATEGORIES, ISSUE_REASON_LABELS, getUnitConfig, computeProfit,
  getColorOptions, getPromoGiftPricing, getPromoGiftOutcome, isArticleAmountAllowed, isPromoOnly,
  type PromoMode, type SaleStatus,
} from "@/lib/config";
import { ColorImageInput, ArticleImage } from "@/components/ColorImageInput";
import { useHolidayPromo } from "@/components/HolidayPromo";
import { SaleItems, normalizeSaleItems } from "@/components/SaleItems";
import { PromoGiftChoice } from "@/components/PromoGiftChoice";
import { SaleDateField } from "@/components/SaleDateField";
import { getSaleBusinessDate } from "@/lib/sale-date";
import { SaleGainBreakdown } from "@/components/SaleGainBreakdown";
import { SaleChatDialog } from "@/components/SaleChatDialog";
import { useSaleChatMeta, SaleChatButton, SaleChatAlert, isInteractiveTarget } from "@/components/SaleChatIndicator";

import { generateReceiptPdf } from "@/lib/receipt";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, X, Trash2, MessageCircle, Receipt, Pencil, Search, AlertTriangle, Truck } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/sales")({
  head: () => ({ meta: [{"title": "Ventes · AllôLuxe"}, {"name": "description", "content": "Articles, ventes et discussions dédiées AllôLuxe."}, {"property": "og:title", "content": "Ventes · AllôLuxe"}, {"property": "og:description", "content": "Articles, ventes et discussions dédiées AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: SalesPage,
});

type ItemDraft = {
  article: string;
  dimension: string;
  color: string;
  colorImage?: string | null;
  amount: string;
  tv_model?: string;
  quantity?: string;
  customId?: string;
  gift_offered?: boolean;
};

function emptyItem(): ItemDraft {
  return { article: "", dimension: "", color: "", amount: "", colorImage: null, quantity: "" };
}


function SalesPage() {
  const listFn = useServerFn(listSales);
  const deleteFn = useServerFn(softDeleteSale);
  const meFn = useServerFn(getMe);
  const receiptFn = useServerFn(generateReceipt);
  const qc = useQueryClient();
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => meFn() });
  const [query, setQuery] = useState("");
  const { data: sales = [] } = useQuery({
    queryKey: ["sales", query],
    queryFn: () => listFn({ data: { q: query || undefined } }),
    staleTime: 30_000,
  });

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [articleFilter, setArticleFilter] = useState<string>("all");
  const [colorFilter, setColorFilter] = useState<string>("all");
  const [editTarget, setEditTarget] = useState<any | null>(null);
  const [chatSale, setChatSale] = useState<{ id: string; number?: string | null } | null>(null);

  const filtered = useMemo(() => sales.filter((s: any) =>
    (statusFilter === "all" || s.status === statusFilter) &&
    (articleFilter === "all" || s.article === articleFilter) &&
    (colorFilter === "all" || s.color === colorFilter),
  ), [sales, statusFilter, articleFilter, colorFilter]);

  const del = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Déplacée vers la corbeille"); },
    onError: (e: any) => toast.error(e.message),
  });

  const sendReceipt = useMutation({
    mutationFn: (id: string) => receiptFn({ data: { id } }),
onSuccess: async (r: any) => {
  const pdfPromise = generateReceiptPdf(r);

  window.open(waLink(r.client_phone, RECEIPT_WHATSAPP_MESSAGE), "_blank");

  await pdfPromise;

  toast.success("Facture téléchargée — joignez-la sur WhatsApp.");
},
    onError: (e: any) => toast.error(e.message),
  });

  const relaunchFn = useServerFn(relaunchDelivery);
  const relaunch = useMutation({
    mutationFn: (id: string) => relaunchFn({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Livraison relancée"); },
    onError: (e: any) => toast.error(e.message),
  });

  const isAssistant = !!me?.isAssistant;
  const isAdmin = !!me?.isAdmin;
  const canChat = isAdmin || isAssistant || !!(me as any)?.isSupervisor;
  const chatMeta = useSaleChatMeta(filtered.map((s: any) => s.id), canChat);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Ventes</h2>
          <p className="text-sm text-muted-foreground">{filtered.length} vente(s)</p>
        </div>
        <NewSaleDialog isAssistant={isAssistant} isAdmin={isAdmin} />
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher par numéro de client…"
          className="pl-9 rounded-xl"
        />
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="rounded-xl"><SelectValue placeholder="Statut" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous statuts</SelectItem>
            {Object.entries(STATUS_META).map(([k, v]) => (
              <SelectItem key={k} value={k}>{v.emoji} {v.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={articleFilter} onValueChange={setArticleFilter}>
          <SelectTrigger className="rounded-xl"><SelectValue placeholder="Article" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous articles</SelectItem>
            {Object.entries(ARTICLES).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={colorFilter} onValueChange={setColorFilter}>
          <SelectTrigger className="rounded-xl"><SelectValue placeholder="Couleur" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes couleurs</SelectItem>
            {COLORS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-3">
        {filtered.map((s: any, index: number) => {
          const meta = STATUS_META[s.status as SaleStatus];
          const isDelivered = s.status === "livre" || s.status === "picked_up";
          const profit = s.supplier_price != null
            ? Number(s.amount) - Number(s.supplier_price) - Number(s.assistant_gain || 0)
            : 0;
          return (
            <div key={s.id}>
            {(index === 0 || getSaleBusinessDate(filtered[index - 1]) !== getSaleBusinessDate(s)) && (
              <h3 className="text-sm font-semibold text-muted-foreground py-2">
                Ventes du {getSaleBusinessDate(s).split("-").reverse().join("/")}
              </h3>
            )}
            <Card className="p-4 rounded-2xl shadow-sm hover:shadow-md transition-shadow cursor-pointer"
              onClick={(e) => { if (canChat && !isInteractiveTarget(e)) setChatSale({ id: s.id, number: s.sale_number }); }}>
              <div className="flex justify-between items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${meta.className}`}>
                      {meta.emoji} {meta.label}
                    </span>
                    <span className="text-[11px] text-muted-foreground">S{s.week_number}</span>
                    {(s.is_pickup || s.walk_in) && <span className="text-[10px] px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground">🏪 Retrait</span>}
                    {s.is_unassigned && !s.walk_in && !s.is_pickup && <span className="text-[10px] px-2 py-0.5 rounded-full bg-status-progress/20 text-status-progress-foreground">À prendre</span>}
                    {s.created_by_name && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                        Par: {s.created_by_role === "admin" ? "Admin" : s.created_by_name}
                      </span>
                    )}
                    {s.assistant_name && s.assistant_name !== s.created_by_name && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/15 text-primary">
                        Pour: {s.assistant_name}
                      </span>
                    )}
                    {s.sale_number && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted font-mono">
                        N° {s.sale_number}
                      </span>
                    )}
                    {canChat && <SaleChatAlert meta={chatMeta.get(s.id)} />}
                  </div>

                  <SaleItems sale={s} />
                  <div className="text-sm flex items-center gap-2 mt-1">
                    <a href={waLink(s.client_phone)} target="_blank" rel="noreferrer"
                      className="text-primary font-medium inline-flex items-center gap-1">
                      <MessageCircle className="w-3.5 h-3.5" /> {s.client_phone}
                    </a>
                  </div>
                  {s.scheduled_delivery_date && (
                    <div className="text-xs text-muted-foreground mt-1">Prévu: {s.scheduled_delivery_date}</div>
                  )}
                  {s.cancellation_reason && (
                    <div className="text-xs text-status-cancelled mt-1">Raison: {s.cancellation_reason}</div>
                  )}
                  {s.comment && (
                    <div className="text-xs mt-1 rounded-lg bg-muted px-2 py-1">💬 {s.comment}</div>
                  )}
                </div>
                <div className="text-right">
                  <div className="font-bold text-lg">{fmtMoney(Number(s.amount))}</div>
                  {isAdmin && s.supplier_price != null && (
                    <div className="text-xs text-muted-foreground">Achat: {fmtMoney(Number(s.supplier_price))}</div>
                  )}
                  {isAdmin && s.supplier_price != null && (
                    <SaleGainBreakdown totalGain={profit} items={normalizeSaleItems(s)} />
                  )}
                  {isAssistant && s.assistant_gain != null && (
                    <SaleGainBreakdown totalGain={Number(s.assistant_gain)} items={normalizeSaleItems(s)} />
                  )}
                </div>
              </div>
              {s.status === "issue_reported" && (
                <div className="mt-3 p-2 rounded-lg bg-status-cancelled/10 text-status-cancelled text-xs">
                  <div className="font-semibold flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> Problème signalé
                    {s.issue_reason && <> · {ISSUE_REASON_LABELS[s.issue_reason as keyof typeof ISSUE_REASON_LABELS] ?? s.issue_reason}</>}
                  </div>
                  {s.issue_reason === "price_disagreement" && (
                    <div className="mt-1 space-y-0.5">
                      {s.issue_price_announced != null && <div>Prix annoncé: <b>{fmtMoney(Number(s.issue_price_announced))}</b></div>}
                      {s.issue_price_client != null && <div>Prix client: <b>{fmtMoney(Number(s.issue_price_client))}</b></div>}
                      {s.issue_price_final != null && <div>Prix final souhaité: <b>{fmtMoney(Number(s.issue_price_final))}</b></div>}
                    </div>
                  )}
                </div>
              )}
              <div className="flex gap-2 mt-3 flex-wrap">
                {canChat && (
                  <SaleChatButton meta={chatMeta.get(s.id)}
                    onOpen={() => setChatSale({ id: s.id, number: s.sale_number })} />
                )}
                {s.status === "issue_reported" && (isAdmin || isAssistant) && (
                  <Button size="sm" className="flex-1 bg-primary hover:bg-primary/90 rounded-xl"
                    onClick={() => relaunch.mutate(s.id)} disabled={relaunch.isPending}>
                    <Truck className="w-4 h-4 mr-1" /> Relancer la livraison
                  </Button>
                )}
                {s.status !== "annule" && s.status !== "livre" && s.status !== "picked_up" && (
                  <CancelButton id={s.id} isAssistant={isAssistant} />
                )}
                {s.status === "annule" && (isAdmin || isAssistant) && (
                  <ReactivateButtons id={s.id} />
                )}
                {(isAdmin || isAssistant) && s.status !== "annule" && (
                  <Button variant="outline" size="sm" className="flex-1 rounded-xl"
                    onClick={() => sendReceipt.mutate(s.id)} disabled={sendReceipt.isPending}>
                    <Receipt className="w-4 h-4 mr-1" /> Envoyer Reçu
                  </Button>
                )}
                {isAdmin && (
                  <Button variant="outline" size="sm" className="rounded-xl"
                    onClick={() => setEditTarget(s)}>
                    <Pencil className="w-4 h-4 mr-1" /> Modifier
                  </Button>
                )}
                {isAdmin && (
                  <Button
                    variant="outline" size="sm"
                    className="text-destructive border-destructive/30 hover:bg-destructive/10 rounded-xl"
                    onClick={() => { if (confirm("Déplacer cette vente vers la corbeille ?")) del.mutate(s.id); }}
                    disabled={del.isPending}
                  ><Trash2 className="w-4 h-4" /></Button>
                )}
              </div>
            </Card>
            </div>
          );
        })}
        {filtered.length === 0 && <p className="text-center text-muted-foreground py-12 text-sm">Aucune vente.</p>}
      </div>

      {editTarget && (
        <EditSaleDialog sale={editTarget} onClose={() => setEditTarget(null)} />
      )}
      {chatSale && (
        <SaleChatDialog saleId={chatSale.id} saleNumber={chatSale.number} open
          onOpenChange={(v) => { if (!v) setChatSale(null); }} />
      )}
    </div>
  );
}

function ReactivateButtons({ id }: { id: string }) {
  const qc = useQueryClient();
  const fn = useServerFn(reactivateSale);
  const m = useMutation({
    mutationFn: (mode: "delivery" | "pickup") => fn({ data: { id, mode } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Vente réactivée"); },
    onError: (e: any) => toast.error(e.message),
  });
  return (
    <>
      <Button size="sm" variant="outline" className="flex-1 rounded-xl"
        onClick={() => m.mutate("delivery")} disabled={m.isPending}>
        <Truck className="w-4 h-4 mr-1" /> Réactiver (livraison)
      </Button>
      <Button size="sm" variant="outline" className="flex-1 rounded-xl"
        onClick={() => m.mutate("pickup")} disabled={m.isPending}>
        🏪 Réactiver (retrait)
      </Button>
    </>
  );
}

function CancelButton({ id, isAssistant }: { id: string; isAssistant: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const qc = useQueryClient();
  const cancelFn = useServerFn(cancelSale);
  const m = useMutation({
    mutationFn: () => cancelFn({ data: { id, reason: reason || undefined } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Vente annulée"); setOpen(false); setReason(""); },
    onError: (e: any) => toast.error(e.message),
  });
  if (!isAssistant) {
    return (
      <Button variant="outline" size="sm"
        className="flex-1 text-destructive border-destructive/30 hover:bg-destructive/10 rounded-xl"
        onClick={() => m.mutate()} disabled={m.isPending}>
        <X className="w-4 h-4 mr-1" /> Annuler
      </Button>
    );
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm"
          className="flex-1 text-destructive border-destructive/30 hover:bg-destructive/10 rounded-xl">
          <X className="w-4 h-4 mr-1" /> Annuler
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Raison de l'annulation</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
          <Textarea required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)}
            placeholder="Pourquoi cette vente est annulée ?" />
          <Button type="submit" variant="destructive" className="w-full" disabled={m.isPending}>
            Confirmer l'annulation
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ItemForm({
  item, onChange, isAdmin, isAssistant, customs, promoMode,
}: {
  item: ItemDraft; onChange: (it: ItemDraft) => void;
  isAdmin: boolean; isAssistant: boolean; customs: any[]; promoMode: PromoMode;
}) {
  const isTv = item.article === "television";
  const noColor = !!ARTICLES[item.article]?.noColor;
  const isCustom = item.article === "autre";
  const unit = getUnitConfig(item.article);
  const articleColors = getColorOptions(item.article);
  const dims = item.article && !isCustom && !unit ? ARTICLES[item.article]?.dimensions ?? [] : [];
  const tvModels = isTv ? getTvModelOptions(item.dimension) : [];
  const amt = Number(item.amount) || 0;
  const qty = Math.max(1, Number(item.quantity) || 1);
  const canPrice = !!item.article && (!!item.dimension || !!unit);
  const previewGain = isAssistant && canPrice && amt > 0
    ? computeAssistantGain(item.article, item.dimension, amt, item.tv_model, qty) : 0;
  const previewProfit = canPrice && amt > 0
    ? computeProfit(item.article, item.dimension, amt, item.tv_model, qty) : 0;
  const priceLimits = getPriceLimits(item.article, item.dimension, item.tv_model || null, qty, promoMode);
  const unitLimits = unit ? getPriceLimits(item.article, item.dimension, item.tv_model || null, 1, promoMode) : null;
  const giftPricing = promoMode !== "off"
    ? getPromoGiftPricing(item.article, item.dimension, item.tv_model || null, qty)
    : null;

  return (
    <div className="space-y-3 rounded-xl border p-3 bg-card">
      <div className="space-y-1.5">
        <Label>Article</Label>
        <Select value={item.article} onValueChange={(v) =>
          onChange({ ...item, article: v, dimension: "", color: "", tv_model: "", customId: "", gift_offered: undefined })}>
          <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
          <SelectContent>
            {Object.entries(ARTICLES).map(([k, v]) => (
              <SelectItem key={k} value={k} disabled={promoMode === "off" && !!v.promoOnly}>
                {v.label}{v.promoOnly ? " · Promo uniquement" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {unit && (
        <div className="space-y-1.5">
          <Label>Quantité ({unit.label})</Label>
          <Input type="number" min="1" step="1" placeholder={`Nombre de ${unit.label}s`}
            value={item.quantity || ""}
            onChange={(e) => onChange({ ...item, quantity: e.target.value })} />
          <p className="text-[11px] text-muted-foreground">
            {unitLimits && `Prix minimum : ${formatAmount(unitLimits.min)} FCFA / ${unit.label} · sans plafond`}
            {isAdmin ? ` · Achat : ${formatAmount(unit.buyPrice)} FCFA / ${unit.label}` : ""}
          </p>
        </div>
      )}

      {item.article && !isCustom && !unit && (

        <div className="space-y-1.5">
          <Label>Dimension</Label>
          <Select value={item.dimension} onValueChange={(v) =>
            onChange({ ...item, dimension: v, tv_model: "", gift_offered: undefined })}>
            <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
            <SelectContent>
              {dims.map((d) => (
                <SelectItem key={d.label} value={d.label} disabled={promoMode === "off" && !!d.promoOnly}>
                  {isAdmin && !isTv && d.supplierPrice
                    ? `${d.label} · ${fmtMoney(d.supplierPrice)} (achat)`
                    : d.label}
                  {d.promoOnly ? " · Promo uniquement" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {isTv && item.dimension && (
        <div className="space-y-1.5">
          <Label>Modèle TV</Label>
          <Select value={item.tv_model || ""} onValueChange={(v) => onChange({ ...item, tv_model: v })}>
            <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
            <SelectContent>
              {tvModels.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}

      {isCustom && (
        <CustomArticlePicker item={item} onChange={onChange} customs={customs} isAdmin={isAdmin} />
      )}

      {!noColor && item.article && (
        <div className="space-y-1.5">
          <Label>Couleur <span className="text-destructive">*</span></Label>
          {articleColors ? (
            <Select value={item.color} onValueChange={(v) => onChange({ ...item, color: v })}>
              <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
              <SelectContent>
                {articleColors.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          ) : unit || isCustom ? (
            <Input placeholder="Ex : Beige, Bordeaux…" maxLength={80}
              value={item.color} onChange={(e) => onChange({ ...item, color: e.target.value })} />
          ) : (
            <Select value={item.color} onValueChange={(v) => onChange({ ...item, color: v })}>
              <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
              <SelectContent>
                {COLORS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <div className="flex items-center gap-2 pt-1">
            <ColorImageInput value={item.colorImage}
              onChange={(p) => onChange({ ...item, colorImage: p })} />
            <p className="text-[11px] text-muted-foreground">
              Obligatoire : un nom de couleur <b>ou</b> une photo.
            </p>
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <Label>Montant de vente (FCFA)</Label>
        <Input type="number" min={priceLimits?.min ?? 0}
          value={item.amount}
          onChange={(e) => onChange({ ...item, amount: e.target.value })} />
        <PriceGainHints
          article={item.article}
          dimension={item.dimension}
          tvModel={item.tv_model}
          quantity={qty}
          amount={amt}
          isAssistant={isAssistant}
          currentGain={previewGain}
          promoMode={promoMode}
        />
        {giftPricing && (
          <PromoGiftChoice pricing={giftPricing} amount={amt} offered={item.gift_offered}
            onChange={(offered) => onChange({ ...item, gift_offered: offered })} />
        )}
        {isAdmin && canPrice && amt > 0 && (
          <p className={`text-[11px] font-medium ${previewProfit >= 0 ? "text-profit" : "text-destructive"}`}>
            🧮 Bénéfice : {fmtMoney(previewProfit)}
          </p>
        )}
      </div>

    </div>
  );
}

function PriceGainHints({
  article, dimension, tvModel, quantity, amount, isAssistant, currentGain, promoMode,
}: {
  article: string; dimension: string; tvModel?: string; quantity?: number;
  amount: number; isAssistant: boolean; currentGain: number; promoMode: PromoMode;
}) {
  const unit = getUnitConfig(article);
  if (!article || (!dimension && !unit)) return null;
  const limits = getPriceLimits(article, dimension, tvModel || null, quantity ?? 1, promoMode);
  const gainRange = isAssistant && !unit ? getGainRange(article, dimension, tvModel || null, promoMode) : null;
  const giftPricing = promoMode !== "off"
    ? getPromoGiftPricing(article, dimension, tvModel || null, quantity ?? 1)
    : null;
  const openEnded = !!limits && limits.max === Number.MAX_SAFE_INTEGER;
  const outOfBounds = amount > 0 && !isArticleAmountAllowed(amount, article, dimension, tvModel || null, quantity ?? 1, promoMode);
  return (
    <div className="space-y-1 mt-1">
      {limits && (
        <p className={`text-[11px] ${outOfBounds ? "text-destructive font-medium" : "text-muted-foreground"}`}>
          {giftPricing
            ? `💰 Minimum : ${formatAmount(giftPricing.withoutGift)} FCFA · cadeau dès ${formatAmount(giftPricing.withGift)} FCFA · sans plafond`
            : `💰 Prix minimum: ${formatAmount(limits.min)} FCFA · sans plafond`}
        </p>
      )}
      {isAssistant && unit && amount > 0 && (
        <p className="text-[11px] text-primary">🎁 Gain estimé: <b>{formatAmount(currentGain)}</b> FCFA</p>
      )}

      {isAssistant && gainRange && gainRange.max > 0 && (
        <>
          <p className="text-[11px] text-primary">
            🎁 Gain actuel: <b>{formatAmount(currentGain)}</b> FCFA · sans plafond
          </p>
          <p className="text-[10px] text-muted-foreground italic">👉 Plus tu vends cher, plus tu gagnes</p>
        </>
      )}
    </div>
  );
}


function CustomArticlePicker({ item, onChange, customs, isAdmin }: {
  item: ItemDraft; onChange: (it: ItemDraft) => void; customs: any[]; isAdmin: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label>Article personnalisé (catalogue)</Label>
      <Select value={item.customId || ""} onValueChange={(v) => {
        const sel = customs.find((c: any) => c.id === v);
        onChange({ ...item, customId: v, dimension: sel?.dimension || sel?.name || "" });
      }}>
        <SelectTrigger><SelectValue placeholder={customs.length ? "Choisir" : "Catalogue vide"} /></SelectTrigger>
        <SelectContent>
          {customs.map((c: any) => (
            <SelectItem key={c.id} value={c.id}>
              {c.name}{c.dimension ? ` · ${c.dimension}` : ""}
              {isAdmin && c.supplier_price ? ` · ${fmtMoney(c.supplier_price)}` : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function NewSaleDialog({ isAssistant, isAdmin }: { isAssistant: boolean; isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  // Articles illimités — le 1er est l'article principal
  const [items, setItems] = useState<ItemDraft[]>([emptyItem()]);
  const [phone, setPhone] = useState("+229");
  const [saleDate, setSaleDate] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState(""); // HH:mm — optional delivery time
  const [walkIn, setWalkIn] = useState(false);
  const [assignedTo, setAssignedTo] = useState("");
  const [beneficiaryId, setBeneficiaryId] = useState<string>(""); // "" = default (self si assistant, aucun si admin)
  const [comment, setComment] = useState("");
  const { data: promo } = useHolidayPromo();
  const promoMode: PromoMode = promo?.active ? "on" : "off";

  const qc = useQueryClient();
  const fn = useServerFn(createSale);
  const livreursFn = useServerFn(listAvailableLivreurs);
  const customFn = useServerFn(listCustomArticles);
  // Assistants list for "agent bénéficiaire"
  const assistantsFn = useServerFn(listAssistantsForBeneficiary);
  const { data: assistantsList = [] } = useQuery({
    queryKey: ["assistants-beneficiary"],
    queryFn: () => assistantsFn(), enabled: open,
  });

  const { data: livreurs = [] } = useQuery({
    queryKey: ["available-livreurs"], queryFn: () => livreursFn(), enabled: open && !walkIn,
  });

  const anyCustom = items.some((it) => it.article === "autre");
  const { data: customs = [] } = useQuery({
    queryKey: ["custom-articles"], queryFn: () => customFn(), enabled: open && anyCustom,
  });

  const setItemAt = (i: number, it: ItemDraft) =>
    setItems((prev) => prev.map((p, idx) => (idx === i ? it : p)));
  const addItem = () => setItems((prev) => [...prev, emptyItem()]);
  const removeItem = (i: number) => setItems((prev) => prev.filter((_, idx) => idx !== i));

  function toPayload(it: ItemDraft) {
    const payload: any = {
      article: it.article,
      dimension: it.dimension,
      color: it.color || null,
      color_image: it.colorImage || null,
      amount: Number(it.amount),
      gift_offered: it.gift_offered,
    };
    if (getUnitConfig(it.article)) {
      payload.quantity = Math.max(1, Number(it.quantity) || 1);
      payload.dimension = "";
    }
    if (it.article === "television") {
      payload.tv_model = it.tv_model || null;
    }
    if (it.article === "autre") {
      const sel = customs.find((c: any) => c.id === it.customId);
      if (!sel) throw new Error("Veuillez sélectionner un article personnalisé.");
      payload.custom_name = sel.name;
      payload.custom_supplier_price = Number(sel.supplier_price ?? 0);
      payload.custom_article_id = sel.id;
      payload.dimension = sel.dimension || sel.name;
    }
    return payload;
  }

  const totalAmount = items.reduce((s, it) => s + (Number(it.amount) || 0), 0);
  const totalProfit = items.reduce((s, it) => {
    const unit = getUnitConfig(it.article);
    if (!it.article || (!it.dimension && !unit)) return s;
    const q = Math.max(1, Number(it.quantity) || 1);
    return s + computeProfit(it.article, it.dimension, Number(it.amount) || 0, it.tv_model, q);
  }, 0);

  const create = useMutation({
    mutationFn: () => {
      // 🏬 "Retrait boutique" = is_pickup (NOT walk_in/livré).
      // Backend will set status="ready_for_pickup" → 🏪 Retrait en attente.
      const [main, ...rest] = items;
      const data: any = {
        ...toPayload(main),
        sale_date: saleDate || null,
        client_phone: phone,
        scheduled_delivery_date: walkIn ? null : (date || null),
        delivery_time: walkIn ? null : (time || null),
        assigned_to: walkIn ? null : (assignedTo || null),
        is_pickup: walkIn,
        walk_in: false,
        beneficiary_id: beneficiaryId || null,
        comment: comment.trim() || null,
      };
      if (rest[0]) data.second_item = toPayload(rest[0]);
      if (rest[1]) data.third_item = toPayload(rest[1]);
      if (rest.length > 2) data.extra_items = rest.slice(2).map(toPayload);
      return fn({ data });
    },

    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("Vente créée");
      setOpen(false);
      setItems([emptyItem()]);
      setPhone("+229");
      setSaleDate("");
      setDate(""); setTime(""); setAssignedTo(""); setWalkIn(false); setBeneficiaryId("");
      setComment("");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const itemOk = (it: ItemDraft) => {
    if (!it.article || !it.amount) return false;
    if (promoMode === "off" && isPromoOnly(it.article, it.dimension)) return false;
    const quantity = getUnitConfig(it.article) ? Math.max(1, Number(it.quantity) || 1) : 1;
    if (!isArticleAmountAllowed(Number(it.amount), it.article, it.dimension, it.tv_model || null, quantity, promoMode)) return false;
    const hasColor = !!it.color?.trim() || !!it.colorImage;
    if (it.article === "television") return !!it.dimension && !!it.tv_model;
    if (ARTICLES[it.article]?.noColor) return !!it.dimension;
    if (it.article === "autre") return !!it.customId && hasColor;
    if (getUnitConfig(it.article)) return Number(it.quantity) > 0 && hasColor;
    return !!it.dimension && hasColor;
  };
  const disabled = create.isPending || !phone || items.some((it) => !itemOk(it));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="rounded-xl"><Plus className="w-4 h-4 mr-1" /> Nouvelle</Button>
      </DialogTrigger>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Nouvelle vente</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <SaleDateField value={saleDate} onChange={setSaleDate} />

          {/* 1️⃣ ARTICLES */}
          <div className="space-y-3">
            <Label className="text-sm font-semibold">1. Articles</Label>
            {items.map((it, i) => (
              <div key={i} className="space-y-2">
                {i > 0 && (
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-muted-foreground">Article {i + 1}</Label>
                    <Button type="button" variant="ghost" size="sm" onClick={() => removeItem(i)}>
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                )}
                <ItemForm item={it} onChange={(v) => setItemAt(i, v)} promoMode={promoMode}
                  isAdmin={isAdmin} isAssistant={isAssistant} customs={customs} />
              </div>
            ))}
            <Button type="button" variant="outline" className="w-full rounded-xl" onClick={addItem}>
              <Plus className="w-4 h-4 mr-1" /> Ajouter un article
            </Button>
            {anyCustom && (
              <CatalogAddForm onAdded={() => qc.invalidateQueries({ queryKey: ["custom-articles"] })} />
            )}
          </div>

          {/* 2️⃣ MONTANTS */}
          <div className="rounded-xl border p-3 bg-secondary/40 space-y-1">
            <Label className="text-sm font-semibold">2. Montants</Label>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Total vente</span>
              <b>{fmtMoney(totalAmount)}</b>
            </div>
            {(isAdmin || isAssistant) && (
              <SaleGainBreakdown
                totalGain={isAssistant ? Math.round(Math.max(0, totalProfit) * 0.4) : totalProfit}
                items={items.map((it) => ({
                  article: it.article,
                  dimension: it.dimension,
                  quantity: Math.max(1, Number(it.quantity) || 1),
                  promo_gift: getPromoGiftOutcome(Number(it.amount), it.article, it.dimension, it.tv_model,
                    Math.max(1, Number(it.quantity) || 1), promoMode, it.gift_offered),
                }))}
              />
            )}
            <div className="space-y-1.5 pt-2">
              <Label>Commentaire (facultatif)</Label>
              <Textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                maxLength={1000}
                rows={2}
                placeholder="Précisions pour le livreur / la boutique…"
                className="rounded-xl"
              />
            </div>
          </div>

          {/* 3️⃣ CLIENT */}
          <div className="space-y-3">
            <Label className="text-sm font-semibold">3. Client</Label>
            <div className="space-y-1.5">
              <Label>Numéro du client</Label>
              <Input
                type="tel"
                required
                inputMode="numeric"
                pattern="\+229[0-9]{8,10}"
                title="Format : +229 suivi de 8 à 10 chiffres"
                maxLength={14}
                value={phone}
                onChange={(e) => {
                  let value = e.target.value;
                  if (!value.startsWith("+229")) {
                    value = "+229" + value.replace(/^\+?229?/, "");
                  }
                  const digits = value.replace("+229", "").replace(/\D/g, "").slice(0, 10);
                  setPhone("+229" + digits);
                }}
                onKeyDown={(e) => {
                  // Empêcher la suppression du préfixe +229
                  const input = e.currentTarget;
                  if ((e.key === "Backspace" || e.key === "Delete") &&
                      input.selectionStart !== null && input.selectionStart <= 4) {
                    e.preventDefault();
                  }
                }}
              />
            </div>

            {(isAdmin || isAssistant) && assistantsList.length > 0 && (
              <div className="space-y-1.5">
                <Label>👤 Agent bénéficiaire (points / gains)</Label>
                <Select value={beneficiaryId} onValueChange={setBeneficiaryId}>
                  <SelectTrigger>
                    <SelectValue placeholder={isAssistant ? "Par défaut : moi-même" : "Aucun (admin)"} />
                  </SelectTrigger>
                  <SelectContent>
                    {isAdmin && <SelectItem value="__none__" disabled>— Aucun (admin) —</SelectItem>}
                    {assistantsList.map((a: any) => (
                      <SelectItem key={a.id} value={a.id}>{a.full_name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  Les points, gains et statistiques seront attribués à cet agent.
                </p>
              </div>
            )}
          </div>

          {/* 4️⃣ LIVRAISON */}
          <div className="space-y-3">
            <Label className="text-sm font-semibold">4. Livraison</Label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={walkIn} onCheckedChange={(v) => setWalkIn(!!v)} />
              🏬 Retrait boutique (vente directe — pas de livraison)
            </label>

            {!walkIn && (
              <>
                <div className="space-y-1.5">
                  <Label>Livreur (optionnel)</Label>
                  <Select value={assignedTo} onValueChange={setAssignedTo}>
                    <SelectTrigger><SelectValue placeholder={livreurs.length ? "Assigner à un livreur" : "Aucun livreur — fallback 'Je gère'"} /></SelectTrigger>
                    <SelectContent>
                      {livreurs.map((l: any) => (
                        <SelectItem key={l.id} value={l.id}>{l.full_name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">Sans assignation: visible par tous les livreurs (premier clic gagne).</p>
                </div>
                <div className="space-y-1.5">
                  <Label>Date de livraison (optionnel)</Label>
                  <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>🕒 Heure de livraison (optionnel)</Label>
                  <Input
                    type="time"
                    step={300}
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="font-mono"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Permet de prioriser les livraisons urgentes pour le livreur.
                  </p>
                </div>
              </>
            )}
          </div>

          <Button type="submit" className="w-full rounded-xl" disabled={disabled}>
            {create.isPending ? "..." : "Créer la vente"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}


function CatalogAddForm({ onAdded }: { onAdded: () => void }) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [dimension, setDimension] = useState("");
  const [quantity, setQuantity] = useState("");
  const [supplier, setSupplier] = useState("");
  const createCustomFn = useServerFn(createCustomArticle);
  const cat = CUSTOM_CATEGORIES.find((c) => c.value === category);
  const needsDim = !!cat?.needsDimension;

  const m = useMutation({
    mutationFn: () => createCustomFn({
      data: {
        name,
        category: category || null,
        dimension: needsDim ? dimension : "",
        quantity: quantity ? Number(quantity) : null,
        supplier_price: supplier ? Number(supplier) : 0,
      },
    }),
    onSuccess: () => {
      onAdded();
      toast.success("Article ajouté au catalogue");
      setName(""); setCategory(""); setDimension(""); setQuantity(""); setSupplier("");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const canSubmit = !!name && !!category && !!quantity && (!needsDim || !!dimension);

  return (
    <details className="text-xs border rounded-lg p-3 bg-secondary/40">
      <summary className="cursor-pointer text-primary font-medium">+ Ajouter un nouvel article au catalogue</summary>
      <div className="space-y-2 mt-2">
        <Input placeholder="Nom de l'article" value={name} onChange={(e) => setName(e.target.value)} />
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger><SelectValue placeholder="Catégorie" /></SelectTrigger>
          <SelectContent>
            {CUSTOM_CATEGORIES.map((c) => (
              <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {needsDim && (
          <Input placeholder="Dimension" value={dimension} onChange={(e) => setDimension(e.target.value)} />
        )}
        <Input type="number" min="1" placeholder="Quantité"
          value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        <Input type="number" min="0" placeholder="Prix fournisseur (admin)"
          value={supplier} onChange={(e) => setSupplier(e.target.value)} />
        <Button type="button" size="sm" variant="secondary"
          disabled={!canSubmit || m.isPending}
          onClick={() => m.mutate()}>
          {m.isPending ? "..." : "Ajouter au catalogue"}
        </Button>
      </div>
    </details>
  );
}

function EditSaleDialog({ sale, onClose }: { sale: any; onClose: () => void }) {
  const mainAmount = Number(sale.amount)
    - Number(sale.second_item?.amount ?? 0)
    - Number(sale.third_item?.amount ?? 0)
    - (sale.extra_items ?? []).reduce((sum: number, it: any) => sum + Number(it.amount || 0), 0);
  const [main, setMain] = useState<ItemDraft>({
    article: sale.article, dimension: sale.dimension, color: sale.color || "",
    amount: String(mainAmount > 0 ? mainAmount : sale.amount),
    tv_model: sale.tv_model || "",
    gift_offered: sale.items?.promo_gift?.offered,
    quantity: String(sale.items?.quantity || 1),
    colorImage: sale.items?.color_image || null,
  });
  const [second, setSecond] = useState<ItemDraft | null>(sale.second_item ? {
    article: sale.second_item.article, dimension: sale.second_item.dimension,
    color: sale.second_item.color || "", amount: String(sale.second_item.amount),
    tv_model: sale.second_item.tv_model || "",
    gift_offered: sale.second_item.promo_gift?.offered,
    quantity: String(sale.second_item.quantity || 1),
    colorImage: sale.second_item.color_image || null,
  } : null);
  const [third, setThird] = useState<ItemDraft | null>(sale.third_item ? {
    article: sale.third_item.article, dimension: sale.third_item.dimension,
    color: sale.third_item.color || "", amount: String(sale.third_item.amount),
    tv_model: sale.third_item.tv_model || "",
    gift_offered: sale.third_item.promo_gift?.offered,
    quantity: String(sale.third_item.quantity || 1),
    colorImage: sale.third_item.color_image || null,
  } : null);
  const [extras, setExtras] = useState<ItemDraft[]>((sale.extra_items ?? []).map((it: any) => ({
    article: it.article, dimension: it.dimension, color: it.color || "",
    colorImage: it.color_image || null, amount: String(it.amount), tv_model: it.tv_model || "",
    quantity: String(it.quantity || 1), gift_offered: it.promo_gift?.offered,
  })));
  const [phone, setPhone] = useState(sale.client_phone);
  const [date, setDate] = useState(sale.scheduled_delivery_date || "");
  const qc = useQueryClient();
  const fn = useServerFn(updateSale);
  // Le serveur accepte le tarif d'origine, normal ou promo, lors d'une modification.
  const promoMode: PromoMode = "any";

  function payload(it: ItemDraft | null) {
    if (!it) return null;
    return {
      article: it.article, dimension: it.dimension,
      color: it.article === "television" ? null : it.color,
      amount: Number(it.amount),
      gift_offered: it.gift_offered,
      tv_model: it.tv_model || null,
      quantity: Math.max(1, Number(it.quantity) || 1),
      color_image: it.colorImage || null,
    };
  }

  const m = useMutation({
    mutationFn: () => fn({
      data: {
        id: sale.id,
        ...payload(main)!,
        client_phone: phone,
        scheduled_delivery_date: date || null,
        second_item: payload(second),
        third_item: payload(third),
        extra_items: extras.map((it) => payload(it)!),
      },
    }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Vente modifiée"); onClose(); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Modifier la vente</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
          <ItemForm item={main} onChange={setMain} isAdmin isAssistant={false} customs={[]} promoMode={promoMode} />
          {extras.map((it, index) => (
            <div key={index} className="space-y-2">
              <Label>Article {index + 4}</Label>
              <ItemForm item={it} onChange={(value) => setExtras((prev) => prev.map((old, i) => i === index ? value : old))}
                isAdmin isAssistant={false} customs={[]} promoMode={promoMode} />
            </div>
          ))}
          {second && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-semibold">2e article</Label>
                <Button type="button" variant="ghost" size="sm" onClick={() => setSecond(null)}>
                  <X className="w-4 h-4" />
                </Button>
              </div>
              <ItemForm item={second} onChange={setSecond} isAdmin isAssistant={false} customs={[]} promoMode={promoMode} />
            </div>
          )}
          {third && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-semibold">3e article</Label>
                <Button type="button" variant="ghost" size="sm" onClick={() => setThird(null)}>
                  <X className="w-4 h-4" />
                </Button>
              </div>
              <ItemForm item={third} onChange={setThird} isAdmin isAssistant={false} customs={[]} promoMode={promoMode} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label>Numéro du client</Label>
            <Input
  type="tel"
  required
  inputMode="numeric"
  pattern="\+229[0-9]{8,10}"
  title="Format : +229 suivi de 8 à 10 chiffres"
  maxLength={14}
  value={phone}
  onChange={(e) => {
    let value = e.target.value;
    if (!value.startsWith("+229")) {
      value = "+229" + value.replace(/^\+?229?/, "");
    }
    const digits = value.replace("+229", "").replace(/\D/g, "").slice(0, 10);
    setPhone("+229" + digits);
  }}
  onKeyDown={(e) => {
    const input = e.currentTarget;
    if ((e.key === "Backspace" || e.key === "Delete") &&
        input.selectionStart !== null && input.selectionStart <= 4) {
      e.preventDefault();
    }
  }}
/>
          </div>
          <div className="space-y-1.5">
            <Label>Date de livraison</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <Button type="submit" className="w-full" disabled={m.isPending}>Enregistrer</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

