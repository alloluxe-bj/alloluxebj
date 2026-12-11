import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import {
  listPickups, confirmPickup, createSupplierPickup, listSupplierPickups,
} from "@/lib/sales.functions";
import { getSupplierWeeklyTotal } from "@/lib/export.functions";
import { getMe } from "@/lib/auth.functions";
import { ARTICLES, COLORS, getUnitConfig, getColorOptions, fmtMoney, formatAmount, getPriceLimits, getPromoGift, getPromoGiftPricing, isArticleAmountAllowed, isPromoOnly, STATUS_META, type PromoMode, type SaleStatus, waLink } from "@/lib/config";
import { useHolidayPromo } from "@/components/HolidayPromo";
import { SaleChatDialog } from "@/components/SaleChatDialog";
import { useSaleChatMeta, SaleChatButton, isInteractiveTarget } from "@/components/SaleChatIndicator";
import { SaleItems } from "@/components/SaleItems";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Check, MessageCircle, Store, Plus, X, Filter } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/pickups")({
  head: () => ({ meta: [{"title": "Retraits · AllôLuxe"}, {"name": "description", "content": "Suivi des retraits boutique AllôLuxe."}, {"property": "og:title", "content": "Retraits · AllôLuxe"}, {"property": "og:description", "content": "Suivi des retraits boutique AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: PickupsPage,
});

type ItemDraft = { article: string; dimension: string; color: string; amount: string; quantity?: string };
const emptyItem = (): ItemDraft => ({ article: "", dimension: "", color: "", amount: "" });

function PickupsPage() {
  const fn = useServerFn(listPickups);
  const confirm = useServerFn(confirmPickup);
  const meFn = useServerFn(getMe);
  const qc = useQueryClient();
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => meFn() });
  const [chatSale, setChatSale] = useState<{ id: string; number?: string | null } | null>(null);
  const isSupplier = !!(me as any)?.isSupplier;

  const { data: items = [] } = useQuery({
    queryKey: ["pickups"], queryFn: () => fn(), staleTime: 30_000,
  });
  const m = useMutation({
    mutationFn: (id: string) => confirm({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Retrait confirmé"); },
    onError: (e: any) => toast.error(e.message),
  });

  // Filters
  const [fDate, setFDate] = useState("");
  const [fWeek, setFWeek] = useState(""); // YYYY-Www
  const [fArticle, setFArticle] = useState("");
  const [fPhone, setFPhone] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const filtersActive = !!(fDate || fWeek || fArticle || fPhone);
  function resetFilters() { setFDate(""); setFWeek(""); setFArticle(""); setFPhone(""); }

  function inSelectedWeek(dateStr: string): boolean {
    if (!fWeek) return true;
    const [yStr, wStr] = fWeek.split("-W");
    const year = parseInt(yStr, 10);
    const week = parseInt(wStr, 10);
    // ISO week: week 1 contains the first Thursday of the year
    const jan4 = new Date(year, 0, 4);
    const jan4Day = (jan4.getDay() + 6) % 7; // Mon=0
    const weekStart = new Date(jan4);
    weekStart.setDate(jan4.getDate() - jan4Day + (week - 1) * 7);
    const weekEnd = new Date(weekStart); weekEnd.setDate(weekStart.getDate() + 6);
    const d = new Date(dateStr);
    return d >= weekStart && d <= weekEnd;
  }
  function applyFilters(s: any): boolean {
    if (fArticle && s.article !== fArticle) return false;
    if (fPhone && !String(s.client_phone ?? "").toLowerCase().includes(fPhone.toLowerCase().trim())) return false;
    const ref = s.delivered_at ?? s.created_at;
    if (fDate && !String(ref ?? "").startsWith(fDate)) return false;
    if (fWeek && !inSelectedWeek(ref)) return false;
    return true;
  }

  const filteredItems = useMemo(() => (items as any[]).filter(applyFilters),
    [items, fDate, fWeek, fArticle, fPhone]);
  const pending = filteredItems.filter((s: any) => s.status === "ready_for_pickup");
  const done = filteredItems.filter((s: any) => s.status === "picked_up");

  const chatMeta = useSaleChatMeta(filteredItems.map((s) => s.id), !isSupplier);

  const [tab, setTab] = useState<"pending" | "mine">("pending");

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <Store className="w-5 h-5" /> Retraits boutique
          </h2>
          <p className="text-sm text-muted-foreground">
            {pending.length} en attente · {done.length} retirés
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant={filtersActive ? "default" : "outline"} size="sm" className="rounded-xl"
            onClick={() => setShowFilters((v) => !v)}>
            <Filter className="w-4 h-4 mr-1" />
            {filtersActive ? "Filtres actifs" : "Filtres"}
          </Button>
          {isSupplier && <NewSupplierPickupDialog />}
        </div>
      </div>

      {showFilters && (
        <Card className="p-3 rounded-2xl space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <Label className="text-[11px]">📅 Date</Label>
              <Input type="date" value={fDate} onChange={(e) => { setFDate(e.target.value); if (e.target.value) setFWeek(""); }} className="h-9" />
            </div>
            <div>
              <Label className="text-[11px]">📆 Semaine</Label>
              <Input type="week" value={fWeek} onChange={(e) => { setFWeek(e.target.value); if (e.target.value) setFDate(""); }} className="h-9" />
            </div>
            <div>
              <Label className="text-[11px]">📦 Article</Label>
              <Select value={fArticle || "__all__"} onValueChange={(v) => setFArticle(v === "__all__" ? "" : v)}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Tous" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Tous les articles</SelectItem>
                  {Object.entries(ARTICLES).filter(([k]) => k !== "autre").map(([k, v]) => (
                    <SelectItem key={k} value={k}>{v.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-[11px]">🔢 Numéro client</Label>
              <Input value={fPhone} onChange={(e) => setFPhone(e.target.value)} inputMode="tel" className="h-9" />
            </div>
          </div>
          {filtersActive && (
            <Button variant="ghost" size="sm" onClick={resetFilters} className="text-xs">
              <X className="w-3 h-3 mr-1" /> Réinitialiser
            </Button>
          )}
        </Card>
      )}

      {isSupplier ? (
        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
          <TabsList className="grid grid-cols-2 w-full rounded-xl">
            <TabsTrigger value="pending" className="rounded-lg">🏪 En attente</TabsTrigger>
            <TabsTrigger value="mine" className="rounded-lg">📋 Retraits ajoutés</TabsTrigger>
          </TabsList>
        </Tabs>
      ) : null}

      {(!isSupplier || tab === "pending") && (
        <>
          <section className="space-y-3">
            <h3 className="text-sm font-semibold uppercase text-muted-foreground">En attente</h3>
            {pending.map((s: any) => {
              const meta = STATUS_META[s.status as SaleStatus];
              return (
                <Card key={s.id} className="p-4 rounded-2xl shadow-sm" onClick={(e) => { if (!isSupplier && !isInteractiveTarget(e)) setChatSale({ id: s.id, number: s.sale_number }); }}> 
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${meta.className}`}>
                        {meta.emoji} {meta.label}
                      </span>
                      <SaleItems sale={s} />
                      {s.comment && <div className="text-xs mt-1 rounded-lg bg-muted px-2 py-1">💬 {s.comment}</div>}
                      {s.client_phone && s.client_phone !== "—" && (
                        <div className="text-sm mt-1">
                          <a href={waLink(s.client_phone)} target="_blank" rel="noreferrer"
                            className="text-primary font-medium inline-flex items-center gap-1">
                            <MessageCircle className="w-3.5 h-3.5" /> {s.client_phone}
                          </a>
                        </div>
                      )}
                    </div>
                    <div className="text-right font-bold text-lg">{fmtMoney(Number(s.amount))}</div>
                  </div>
                  {!isSupplier && <SaleChatButton meta={chatMeta.get(s.id)} onOpen={() => setChatSale({ id: s.id, number: s.sale_number })} />}
                  <Button className="mt-3 w-full bg-status-delivered hover:bg-status-delivered/90 rounded-xl"
                    onClick={() => m.mutate(s.id)} disabled={m.isPending}>
                    <Check className="w-4 h-4 mr-1" /> Confirmer retrait client
                  </Button>
                </Card>
              );
            })}
            {pending.length === 0 && <p className="text-sm text-muted-foreground py-6 text-center">Aucun retrait en attente.</p>}
          </section>

          {!isSupplier && done.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold uppercase text-muted-foreground">Récents retirés</h3>
              {done.slice(0, 20).map((s: any) => (
                <Card key={s.id} className="p-3 rounded-2xl flex justify-between items-center" onClick={(e) => { if (!isInteractiveTarget(e)) setChatSale({ id: s.id, number: s.sale_number }); }}> 
                  <div className="text-sm min-w-0 flex-1">
                    <SaleItems sale={s} />
                    <div className="text-xs text-muted-foreground">{s.client_phone}</div>
                    <div className="text-[10px] text-muted-foreground mt-1">
                      Ajouté : {new Date(s.created_at).toLocaleString("fr-FR")}
                      {s.picked_up_at && <> · Retiré : {new Date(s.picked_up_at).toLocaleString("fr-FR")}</>}
                    </div>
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
        </>
      )}

      {chatSale && <SaleChatDialog saleId={chatSale.id} saleNumber={chatSale.number} open onOpenChange={(open) => { if (!open) setChatSale(null); }} />}
      {isSupplier && tab === "mine" && <SupplierAddedPickups />}
    </div>
  );
}

function SupplierAddedPickups() {
  const [date, setDate] = useState("");
  const listFn = useServerFn(listSupplierPickups);
  const totalFn = useServerFn(getSupplierWeeklyTotal);
  const { data: items = [], isFetching } = useQuery({
    queryKey: ["supplier-pickups", date],
    queryFn: () => listFn({ data: { date: date || undefined } }),
    staleTime: 15_000,
  });
  // Total global semaine — inclut tout (sans détail).
  const { data: weekly } = useQuery({
    queryKey: ["supplier-weekly-total"],
    queryFn: () => totalFn(),
    staleTime: 60_000,
  });
  const total = useMemo(() => (items as any[]).reduce((s, x) => s + Number(x.amount || 0), 0), [items]);

  return (
    <div className="space-y-3">
      <Card className="p-3 rounded-2xl bg-primary/5 border-primary/30 flex items-center justify-between">
        <div>
          <div className="text-xs text-muted-foreground">Total global (7 derniers jours)</div>
          <div className="text-xl font-bold">{fmtMoney(Number(weekly?.total ?? 0))}</div>
        </div>
      </Card>
      <Card className="p-3 rounded-2xl">
        <div className="flex items-center gap-2">
          <Label className="text-xs">Filtrer par date :</Label>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)}
            className="h-8 max-w-[180px]" />
          {date && (
            <Button size="sm" variant="ghost" onClick={() => setDate("")}>
              <X className="w-4 h-4" />
            </Button>
          )}
        </div>
        <div className="text-xs text-muted-foreground mt-2">
          {(items as any[]).length} retrait(s){date ? ` du ${date}` : ""} · Total : <b>{fmtMoney(total)}</b>
        </div>
      </Card>
      {isFetching && <p className="text-xs text-center text-muted-foreground">Chargement…</p>}
      {(items as any[]).map((s: any) => (
        <Card key={s.id} className="p-3 rounded-2xl flex justify-between items-start gap-3">
          <div className="text-sm min-w-0 flex-1">
            <SaleItems sale={s} />
            {s.comment && <div className="text-xs mt-1 rounded-lg bg-muted px-2 py-1">💬 {s.comment}</div>}
            <div className="text-[10px] text-muted-foreground mt-1">
              Ajouté : {new Date(s.created_at).toLocaleString("fr-FR")}
              {s.picked_up_at && <> · Retiré : {new Date(s.picked_up_at).toLocaleString("fr-FR")}</>}
            </div>
          </div>
          <div className="text-right font-bold">{fmtMoney(Number(s.amount))}</div>
        </Card>

      ))}
      {!isFetching && (items as any[]).length === 0 && (
        <p className="text-center text-muted-foreground py-12 text-sm">Aucun retrait ajouté{date ? ` ce jour-là` : ""}.</p>
      )}
    </div>
  );
}

function PickupItemForm({ item, onChange, promoMode }: { item: ItemDraft; onChange: (it: ItemDraft) => void; promoMode: PromoMode }) {
  const isTv = item.article === "television";
  const unit = getUnitConfig(item.article);
  const colors = getColorOptions(item.article) ?? COLORS;
  const dims = item.article && ARTICLES[item.article] ? ARTICLES[item.article].dimensions : [];
  const quantity = unit ? Math.max(1, Number(item.quantity) || 1) : 1;
  const limits = getPriceLimits(item.article, item.dimension, null, quantity, promoMode);
  const openEnded = !!limits && limits.max === Number.MAX_SAFE_INTEGER;
  const promoGift = promoMode === "on" ? getPromoGift(item.article, item.dimension) : null;
  const giftPricing = promoMode === "on" ? getPromoGiftPricing(item.article, item.dimension, null, quantity) : null;
  const amount = Number(item.amount) || 0;
  return (
    <div className="space-y-3 rounded-xl border p-3 bg-card">
      <div className="space-y-1.5">
        <Label>Article</Label>
        <Select value={item.article} onValueChange={(v) => onChange({ ...item, article: v, dimension: "", color: "" })}>
          <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
          <SelectContent>
            {Object.entries(ARTICLES).filter(([k]) => k !== "autre" && k !== "television").map(([k, v]) => (
              <SelectItem key={k} value={k} disabled={promoMode === "off" && !!v.promoOnly}>
                {v.label}{v.promoOnly ? " · Promo uniquement" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {item.article && !isTv && !unit && (
        <div className="space-y-1.5">
          <Label>Dimension</Label>
          <Select value={item.dimension} onValueChange={(v) => onChange({ ...item, dimension: v })}>
            <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
            <SelectContent>
              {dims.map((d) => (
                <SelectItem key={d.label} value={d.label} disabled={promoMode === "off" && !!d.promoOnly}>
                  {d.label}{d.promoOnly ? " · Promo uniquement" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {unit && <div className="space-y-1.5"><Label>Quantité</Label><Input type="number" min="1" value={item.quantity ?? ""} onChange={(e) => onChange({ ...item, quantity: e.target.value })} /></div>}
      {item.article && !ARTICLES[item.article]?.noColor && (
        <div className="space-y-1.5">
          <Label>Couleur</Label>
          <Select value={item.color} onValueChange={(v) => onChange({ ...item, color: v })}>
            <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
            <SelectContent>
              {colors.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="space-y-1.5">
        <Label>Montant (FCFA)</Label>
        <Input type="number" min={limits?.min ?? 0}
          max={limits && !openEnded ? limits.max : undefined}
          inputMode="numeric" value={item.amount}
          onChange={(e) => onChange({ ...item, amount: e.target.value })} />
        {limits && (
          <p className={`text-[11px] ${amount > 0 && !isArticleAmountAllowed(amount, item.article, item.dimension, null, quantity, promoMode) ? "text-destructive font-medium" : "text-muted-foreground"}`}>
            {giftPricing
              ? `💰 Prix autorisés : ${formatAmount(giftPricing.withoutGift)} FCFA sans cadeau · ${formatAmount(giftPricing.withGift)} FCFA avec cadeau`
              : openEnded
                ? `💰 Prix minimum : ${formatAmount(limits.min)} FCFA`
                : `💰 Prix autorisé : ${formatAmount(limits.min)}${limits.min !== limits.max ? ` – ${formatAmount(limits.max)}` : ""} FCFA`}
          </p>
        )}
        {giftPricing ? (
          <p className="text-[11px] font-medium text-primary">
            {amount === giftPricing.withGift
              ? `🎁 Cadeau offert : ${giftPricing.gift}`
              : amount === giftPricing.withoutGift
                ? `🎁 Vente sans ${giftPricing.gift.toLowerCase()} · réduction de ${formatAmount(giftPricing.discount * quantity)} FCFA`
                : `🎁 ${giftPricing.gift} · le montant saisi détermine si le cadeau est offert`}
          </p>
        ) : promoGift ? (
          <p className="text-[11px] font-medium text-primary">🎁 Cadeau offert : {promoGift}</p>
        ) : null}
      </div>
    </div>
  );
}

function NewSupplierPickupDialog() {
  const [open, setOpen] = useState(false);
  const [main, setMain] = useState<ItemDraft>(emptyItem());
  const [second, setSecond] = useState<ItemDraft | null>(null);
  const [third, setThird] = useState<ItemDraft | null>(null);
  const qc = useQueryClient();
  const fn = useServerFn(createSupplierPickup);
  const { data: promo } = useHolidayPromo();
  const promoMode: PromoMode = promo?.active ? "on" : "off";

  function payload(it: ItemDraft) {
    return {
      article: it.article,
      dimension: it.dimension,
      color: it.color || null,
      amount: Number(it.amount),
      quantity: getUnitConfig(it.article) ? Number(it.quantity) : undefined,
    };
  }
  const itemOk = (it: ItemDraft) => {
    const unit = getUnitConfig(it.article);
    const quantity = unit ? Math.max(1, Number(it.quantity) || 1) : 1;
    return !!it.article && (unit ? Number(it.quantity) > 0 : !!it.dimension)
      && (promoMode !== "off" || !isPromoOnly(it.article, it.dimension))
      && (!!ARTICLES[it.article]?.noColor || !!it.color) && !!it.amount && Number(it.amount) > 0
      && isArticleAmountAllowed(Number(it.amount), it.article, it.dimension, null, quantity, promoMode);
  };

  const create = useMutation({
    mutationFn: () => fn({
      data: {
        main: payload(main),
        second_item: second && itemOk(second) ? payload(second) : undefined,
        third_item: third && itemOk(third) ? payload(third) : undefined,
      },
    }),
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("✅ Retrait ajouté");
      setOpen(false);
      setMain(emptyItem()); setSecond(null); setThird(null);
    },
    onError: (e: any) => toast.error(e.message),
  });

  const disabled = create.isPending || !itemOk(main)
    || (!!second && !itemOk(second)) || (!!third && !itemOk(third));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="rounded-xl"><Plus className="w-4 h-4 mr-1" /> Ajouter Retrait</Button>
      </DialogTrigger>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Nouveau retrait</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <PickupItemForm item={main} onChange={setMain} promoMode={promoMode} />
          {!second ? (
            <Button type="button" variant="outline" className="w-full rounded-xl"
              onClick={() => setSecond(emptyItem())}>
              <Plus className="w-4 h-4 mr-1" /> Ajouter un 2e article
            </Button>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-semibold">2e article</Label>
                <Button type="button" variant="ghost" size="sm"
                  onClick={() => { setSecond(null); setThird(null); }}>
                  <X className="w-4 h-4" />
                </Button>
              </div>
              <PickupItemForm item={second} onChange={setSecond} promoMode={promoMode} />
            </div>
          )}
          {second && !third && (
            <Button type="button" variant="outline" className="w-full rounded-xl"
              onClick={() => setThird(emptyItem())}>
              <Plus className="w-4 h-4 mr-1" /> Ajouter un 3e article
            </Button>
          )}
          {third && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-semibold">3e article</Label>
                <Button type="button" variant="ghost" size="sm" onClick={() => setThird(null)}>
                  <X className="w-4 h-4" />
                </Button>
              </div>
              <PickupItemForm item={third} onChange={setThird} promoMode={promoMode} />
            </div>
          )}
          <p className="text-[11px] text-muted-foreground text-center italic">
            ✅ Statut automatique : Retiré
          </p>
          <Button type="submit" className="w-full rounded-xl" disabled={disabled}>
            {create.isPending ? "..." : "Valider le retrait"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
