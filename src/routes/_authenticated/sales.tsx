import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import {
  listSales, createSale, updateSale, cancelSale, softDeleteSale,
  listAvailableLivreurs, generateReceipt,
} from "@/lib/sales.functions";
import { listCustomArticles, createCustomArticle } from "@/lib/custom_articles.functions";
import { getMe } from "@/lib/auth.functions";
import {
  ARTICLES, COLORS, STATUS_META, fmtMoney, getArticleLabel,
  computeAssistantGain, waLink, RECEIPT_WHATSAPP_MESSAGE, type SaleStatus,
} from "@/lib/config";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, X, Trash2, MessageCircle, Receipt, Pencil, Search } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/sales")({
  component: SalesPage,
});

type ItemDraft = {
  article: string; dimension: string; color: string; amount: string;
  customId?: string;
};

function emptyItem(): ItemDraft {
  return { article: "", dimension: "", color: "", amount: "" };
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
    onSuccess: (r: any) => {
      printReceipt(r);
      window.open(waLink(r.client_phone, RECEIPT_WHATSAPP_MESSAGE), "_blank");
      toast.success("Reçu généré — joignez-le dans WhatsApp.");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const isAssistant = !!me?.isAssistant;
  const isAdmin = !!me?.isAdmin;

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
        {filtered.map((s: any) => {
          const meta = STATUS_META[s.status as SaleStatus];
          const profit = s.status === "livre" && s.supplier_price != null
            ? Number(s.amount) - Number(s.supplier_price) - Number(s.assistant_gain || 0)
            : 0;
          return (
            <Card key={s.id} className="p-4 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${meta.className}`}>
                      {meta.emoji} {meta.label}
                    </span>
                    <span className="text-[11px] text-muted-foreground">S{s.week_number}</span>
                    {s.walk_in && <span className="text-[10px] px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground">🏬 Retrait</span>}
                    {s.is_unassigned && !s.walk_in && <span className="text-[10px] px-2 py-0.5 rounded-full bg-status-progress/20 text-status-progress-foreground">À prendre</span>}
                    {s.created_by_name && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                        {s.created_by_role === "admin" ? "Admin" : s.created_by_name}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 font-semibold">{getArticleLabel(s.article)} · {s.dimension}</div>
                  <div className="text-sm text-muted-foreground">Couleur: {s.color}</div>
                  {s.second_item && (
                    <div className="text-xs mt-1 pl-2 border-l-2 border-primary/40">
                      + {getArticleLabel(s.second_item.article)} · {s.second_item.dimension} · {s.second_item.color}
                    </div>
                  )}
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
                </div>
                <div className="text-right">
                  <div className="font-bold text-lg">{fmtMoney(Number(s.amount))}</div>
                  {isAdmin && s.supplier_price != null && (
                    <div className="text-xs text-muted-foreground">Achat: {fmtMoney(Number(s.supplier_price))}</div>
                  )}
                  {isAdmin && s.status === "livre" && (
                    <div className="text-xs text-profit font-medium mt-1">+{fmtMoney(profit)}</div>
                  )}
                </div>
              </div>
              <div className="flex gap-2 mt-3 flex-wrap">
                {s.status !== "annule" && s.status !== "livre" && (
                  <CancelButton id={s.id} isAssistant={isAssistant} />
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
          );
        })}
        {filtered.length === 0 && <p className="text-center text-muted-foreground py-12 text-sm">Aucune vente.</p>}
      </div>

      {editTarget && (
        <EditSaleDialog sale={editTarget} onClose={() => setEditTarget(null)} />
      )}
    </div>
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
  item, onChange, isAdmin, isAssistant, customs,
}: {
  item: ItemDraft; onChange: (it: ItemDraft) => void;
  isAdmin: boolean; isAssistant: boolean; customs: any[];
}) {
  const dims = item.article && item.article !== "autre" ? ARTICLES[item.article]?.dimensions ?? [] : [];
  const amt = Number(item.amount) || 0;
  const previewGain = isAssistant && item.article && item.dimension && amt > 0
    ? computeAssistantGain(item.article, item.dimension, amt) : 0;

  return (
    <div className="space-y-3 rounded-xl border p-3 bg-card">
      <div className="space-y-1.5">
        <Label>Article</Label>
        <Select value={item.article} onValueChange={(v) => onChange({ ...item, article: v, dimension: "", customId: "" })}>
          <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
          <SelectContent>
            {Object.entries(ARTICLES).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {item.article && item.article !== "autre" && (
        <div className="space-y-1.5">
          <Label>Dimension</Label>
          <Select value={item.dimension} onValueChange={(v) => onChange({ ...item, dimension: v })}>
            <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
            <SelectContent>
              {dims.map((d) => (
                <SelectItem key={d.label} value={d.label}>
                  {isAdmin ? `${d.label} · ${fmtMoney(d.supplierPrice)} (achat)` : d.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {item.article === "autre" && (
        <div className="space-y-1.5">
          <Label>Article personnalisé (catalogue)</Label>
          <Select value={item.customId || ""} onValueChange={(v) => {
            const sel = customs.find((c: any) => c.id === v);
            onChange({ ...item, customId: v, dimension: sel?.dimension || "" });
          }}>
            <SelectTrigger><SelectValue placeholder={customs.length ? "Choisir" : "Catalogue vide"} /></SelectTrigger>
            <SelectContent>
              {customs.map((c: any) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name} · {c.dimension}{isAdmin && c.supplier_price != null ? ` · ${fmtMoney(c.supplier_price)}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="space-y-1.5">
        <Label>Couleur</Label>
        <Select value={item.color} onValueChange={(v) => onChange({ ...item, color: v })}>
          <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
          <SelectContent>
            {COLORS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label>Montant (FCFA)</Label>
        <Input type="number" min="0" value={item.amount}
          onChange={(e) => onChange({ ...item, amount: e.target.value })} />
        {previewGain > 0 && <p className="text-[11px] text-primary">Gain prévu: {fmtMoney(previewGain)}</p>}
      </div>
    </div>
  );
}

function NewSaleDialog({ isAssistant, isAdmin }: { isAssistant: boolean; isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const [main, setMain] = useState<ItemDraft>(emptyItem());
  const [second, setSecond] = useState<ItemDraft | null>(null);
  const [phone, setPhone] = useState("");
  const [date, setDate] = useState("");
  const [walkIn, setWalkIn] = useState(false);
  const [assignedTo, setAssignedTo] = useState("");
  const [newName, setNewName] = useState("");
  const [newDim, setNewDim] = useState("");
  const [newSupplier, setNewSupplier] = useState("");

  const qc = useQueryClient();
  const fn = useServerFn(createSale);
  const livreursFn = useServerFn(listAvailableLivreurs);
  const customFn = useServerFn(listCustomArticles);
  const createCustomFn = useServerFn(createCustomArticle);

  const { data: livreurs = [] } = useQuery({
    queryKey: ["available-livreurs"], queryFn: () => livreursFn(), enabled: open && !walkIn,
  });
  const { data: customs = [] } = useQuery({
    queryKey: ["custom-articles"], queryFn: () => customFn(),
    enabled: open && (main.article === "autre" || second?.article === "autre"),
  });

  function toPayload(it: ItemDraft) {
    const payload: any = {
      article: it.article, dimension: it.dimension, color: it.color, amount: Number(it.amount),
    };
    if (it.article === "autre") {
      const sel = customs.find((c: any) => c.id === it.customId);
      if (!sel) throw new Error("Veuillez sélectionner un article personnalisé.");
      payload.custom_name = sel.name;
      payload.custom_supplier_price = Number(sel.supplier_price ?? 0);
      payload.dimension = sel.dimension;
    }
    return payload;
  }

  const create = useMutation({
    mutationFn: () => {
      const data: any = {
        ...toPayload(main),
        client_phone: phone,
        scheduled_delivery_date: walkIn ? null : (date || null),
        assigned_to: walkIn ? null : (assignedTo || null),
        walk_in: walkIn,
      };
      if (second && second.article) data.second_item = toPayload(second);
      return fn({ data });
    },
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("Vente créée");
      setOpen(false);
      setMain(emptyItem()); setSecond(null);
      setPhone(""); setDate(""); setAssignedTo(""); setWalkIn(false);
    },
    onError: (e: any) => toast.error(e.message),
  });

  const createCustom = useMutation({
    mutationFn: () => createCustomFn({
      data: { name: newName, dimension: newDim, supplier_price: Number(newSupplier) },
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["custom-articles"] });
      toast.success("Article ajouté au catalogue");
      setNewName(""); setNewDim(""); setNewSupplier("");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const disabled = create.isPending
    || !main.article || !main.color || !main.amount
    || (main.article !== "autre" && !main.dimension)
    || (main.article === "autre" && !main.customId)
    || !phone;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="rounded-xl"><Plus className="w-4 h-4 mr-1" /> Nouvelle</Button>
      </DialogTrigger>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Nouvelle vente</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <ItemForm item={main} onChange={setMain} isAdmin={isAdmin} isAssistant={isAssistant} customs={customs} />

          {!second ? (
            <Button type="button" variant="outline" className="w-full rounded-xl"
              onClick={() => setSecond(emptyItem())}>
              <Plus className="w-4 h-4 mr-1" /> Ajouter un 2e article
            </Button>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-semibold">2e article</Label>
                <Button type="button" variant="ghost" size="sm" onClick={() => setSecond(null)}>
                  <X className="w-4 h-4" />
                </Button>
              </div>
              <ItemForm item={second} onChange={setSecond} isAdmin={isAdmin} isAssistant={isAssistant} customs={customs} />
            </div>
          )}

          {isAdmin && (main.article === "autre" || second?.article === "autre") && (
            <details className="text-xs border rounded-lg p-3 bg-secondary/40">
              <summary className="cursor-pointer text-primary font-medium">+ Ajouter un nouvel article au catalogue</summary>
              <div className="space-y-2 mt-2">
                <Input placeholder="Nom" value={newName} onChange={(e) => setNewName(e.target.value)} />
                <Input placeholder="Dimension" value={newDim} onChange={(e) => setNewDim(e.target.value)} />
                <Input type="number" placeholder="Prix fournisseur" value={newSupplier}
                  onChange={(e) => setNewSupplier(e.target.value)} />
                <Button type="button" size="sm" variant="secondary"
                  disabled={!newName || !newDim || !newSupplier || createCustom.isPending}
                  onClick={() => createCustom.mutate()}>
                  Ajouter au catalogue
                </Button>
              </div>
            </details>
          )}

          <div className="space-y-1.5">
            <Label>Numéro du client</Label>
            <Input type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>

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
            </>
          )}

          <Button type="submit" className="w-full rounded-xl" disabled={disabled}>
            {create.isPending ? "..." : "Créer la vente"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditSaleDialog({ sale, onClose }: { sale: any; onClose: () => void }) {
  const [main, setMain] = useState<ItemDraft>({
    article: sale.article, dimension: sale.dimension, color: sale.color,
    amount: String(sale.amount - (sale.second_item?.amount ?? 0)),
  });
  const [second, setSecond] = useState<ItemDraft | null>(sale.second_item ? {
    article: sale.second_item.article, dimension: sale.second_item.dimension,
    color: sale.second_item.color, amount: String(sale.second_item.amount),
  } : null);
  const [phone, setPhone] = useState(sale.client_phone);
  const [date, setDate] = useState(sale.scheduled_delivery_date || "");
  const qc = useQueryClient();
  const fn = useServerFn(updateSale);

  const m = useMutation({
    mutationFn: () => fn({
      data: {
        id: sale.id,
        article: main.article, dimension: main.dimension, color: main.color, amount: Number(main.amount),
        client_phone: phone, scheduled_delivery_date: date || null,
        second_item: second ? {
          article: second.article, dimension: second.dimension, color: second.color,
          amount: Number(second.amount),
        } : null,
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
          <ItemForm item={main} onChange={setMain} isAdmin isAssistant={false} customs={[]} />
          {second && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-semibold">2e article</Label>
                <Button type="button" variant="ghost" size="sm" onClick={() => setSecond(null)}>
                  <X className="w-4 h-4" />
                </Button>
              </div>
              <ItemForm item={second} onChange={setSecond} isAdmin isAssistant={false} customs={[]} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label>Numéro du client</Label>
            <Input type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} />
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

function printReceipt(r: any) {
  const w = window.open("", "_blank", "width=420,height=600");
  if (!w) return;
  const date = new Date(r.created_at).toLocaleString("fr-FR");
  const items = [
    `<tr><td>${escapeHtml(getArticleLabel(r.article))} · ${escapeHtml(r.dimension)} · ${escapeHtml(r.color)}</td></tr>`,
    r.second_item ? `<tr><td>${escapeHtml(getArticleLabel(r.second_item.article))} · ${escapeHtml(r.second_item.dimension)} · ${escapeHtml(r.second_item.color)}</td></tr>` : "",
  ].join("");
  w.document.write(`
    <!doctype html><html><head><title>Reçu AllôLuxe</title>
    <style>
      body{font-family:system-ui;-webkit-font-smoothing:antialiased;padding:24px;color:#1A202C}
      h1{color:#5A67D8;margin:0 0 4px}
      .meta{color:#666;font-size:12px;margin-bottom:16px}
      table{width:100%;border-collapse:collapse;margin-bottom:16px}
      td{padding:8px 0;border-bottom:1px solid #eee;font-size:14px}
      .total{font-size:20px;font-weight:700;text-align:right;margin-top:8px}
      .footer{margin-top:24px;font-size:12px;color:#888;text-align:center}
    </style></head><body>
      <h1>AllôLuxe</h1>
      <div class="meta">Reçu #${r.id.slice(0,8)} — ${date}</div>
      <div class="meta">Client: ${escapeHtml(r.client_phone)}${r.walk_in ? " · Retrait boutique" : ""}</div>
      <table>${items}</table>
      <div class="total">Total: ${fmtMoney(r.amount)}</div>
      <div class="footer">Merci pour votre confiance.</div>
      <script>window.onload=()=>window.print();</script>
    </body></html>
  `);
  w.document.close();
}

function escapeHtml(s: string) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]!));
}
