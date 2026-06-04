import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import {
  listSales, createSale, cancelSale, softDeleteSale, listAvailableLivreurs,
} from "@/lib/sales.functions";
import { listCustomArticles, createCustomArticle } from "@/lib/custom_articles.functions";
import { getMe } from "@/lib/auth.functions";
import {
  ARTICLES, COLORS, STATUS_META, fmtMoney, getArticleLabel, detectCompletPack,
  computeAssistantGain, waLink, type SaleStatus,
} from "@/lib/config";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, X, Trash2, MessageCircle } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/sales")({
  component: SalesPage,
});

function SalesPage() {
  const listFn = useServerFn(listSales);
  const deleteFn = useServerFn(softDeleteSale);
  const meFn = useServerFn(getMe);
  const qc = useQueryClient();
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => meFn() });
  const { data: sales = [] } = useQuery({ queryKey: ["sales"], queryFn: () => listFn() });

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [articleFilter, setArticleFilter] = useState<string>("all");
  const [colorFilter, setColorFilter] = useState<string>("all");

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

  const isAssistant = !!me?.isAssistant;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Ventes</h2>
          <p className="text-sm text-muted-foreground">{filtered.length} vente(s)</p>
        </div>
        <NewSaleDialog isAssistant={isAssistant} />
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
          const profit = s.status === "livre"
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
                    {s.is_unassigned && <span className="text-[10px] px-2 py-0.5 rounded-full bg-status-progress/20 text-status-progress-foreground">À prendre</span>}
                  </div>
                  <div className="mt-2 font-semibold">{getArticleLabel(s.article)} · {s.dimension}</div>
                  <div className="text-sm text-muted-foreground">Couleur: {s.color}</div>
                  <div className="text-sm flex items-center gap-2">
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
                  {Number(s.assistant_gain) > 0 && (
                    <div className="text-xs text-primary mt-1">Gain assistant: {fmtMoney(Number(s.assistant_gain))}</div>
                  )}
                </div>
                <div className="text-right">
                  <div className="font-bold text-lg">{fmtMoney(Number(s.amount))}</div>
                  {!isAssistant && (
                    <div className="text-xs text-muted-foreground">Achat: {fmtMoney(Number(s.supplier_price))}</div>
                  )}
                  {s.status === "livre" && !isAssistant && (
                    <div className="text-xs text-profit font-medium mt-1">+{fmtMoney(profit)}</div>
                  )}
                </div>
              </div>
              <div className="flex gap-2 mt-3">
                {s.status !== "annule" && s.status !== "livre" && (
                  <CancelButton id={s.id} isAssistant={isAssistant} />
                )}
                {!isAssistant && (
                  <Button
                    variant="outline" size="sm"
                    className="flex-1 text-destructive border-destructive/30 hover:bg-destructive/10 rounded-xl"
                    onClick={() => { if (confirm("Déplacer cette vente vers la corbeille ?")) del.mutate(s.id); }}
                    disabled={del.isPending}
                  ><Trash2 className="w-4 h-4 mr-1" /> Supprimer</Button>
                )}
              </div>
            </Card>
          );
        })}
        {filtered.length === 0 && <p className="text-center text-muted-foreground py-12 text-sm">Aucune vente.</p>}
      </div>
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

function NewSaleDialog({ isAssistant }: { isAssistant: boolean }) {
  const [open, setOpen] = useState(false);
  const [article, setArticle] = useState<string>("");
  const [dimension, setDimension] = useState<string>("");
  const [color, setColor] = useState<string>("");
  const [amount, setAmount] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [date, setDate] = useState<string>("");
  const [assignedTo, setAssignedTo] = useState<string>("");

  // For "autre"
  const [customId, setCustomId] = useState<string>("");
  const [newName, setNewName] = useState("");
  const [newDim, setNewDim] = useState("");
  const [newSupplier, setNewSupplier] = useState("");

  const qc = useQueryClient();
  const fn = useServerFn(createSale);
  const livreursFn = useServerFn(listAvailableLivreurs);
  const customFn = useServerFn(listCustomArticles);
  const createCustomFn = useServerFn(createCustomArticle);

  const { data: livreurs = [] } = useQuery({
    queryKey: ["available-livreurs"], queryFn: () => livreursFn(), enabled: open,
  });
  const { data: customs = [] } = useQuery({
    queryKey: ["custom-articles"], queryFn: () => customFn(), enabled: open && article === "autre",
  });

  const create = useMutation({
    mutationFn: () => {
      const amt = Number(amount);
      const payload: any = {
        article, dimension, color, amount: amt,
        client_phone: phone, scheduled_delivery_date: date || null,
        assigned_to: assignedTo || null,
      };
      if (article === "autre") {
        const selected = customs.find((c: any) => c.id === customId);
        if (!selected) throw new Error("Veuillez sélectionner un article personnalisé.");
        payload.custom_name = selected.name;
        payload.custom_supplier_price = Number(selected.supplier_price);
        payload.dimension = selected.dimension;
      }
      return fn({ data: payload });
    },
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("Vente créée");
      setOpen(false);
      setArticle(""); setDimension(""); setColor(""); setAmount("");
      setPhone(""); setDate(""); setAssignedTo(""); setCustomId("");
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

  const dims = article && article !== "autre" && article !== "complet"
    ? ARTICLES[article]?.dimensions ?? []
    : [];
  const amt = Number(amount) || 0;
  const completPreview = article === "complet" && amt > 0 ? detectCompletPack(amt) : null;
  const previewGain = article && dimension && amt > 0 && isAssistant
    ? computeAssistantGain(article, dimension, amt) : 0;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="rounded-xl"><Plus className="w-4 h-4 mr-1" /> Nouvelle</Button>
      </DialogTrigger>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Nouvelle vente</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <div className="space-y-1.5">
            <Label>Article</Label>
            <Select value={article} onValueChange={(v) => { setArticle(v); setDimension(""); setCustomId(""); }}>
              <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
              <SelectContent>
                {Object.entries(ARTICLES).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {article && article !== "autre" && article !== "complet" && (
            <div className="space-y-1.5">
              <Label>Dimension</Label>
              <Select value={dimension} onValueChange={setDimension}>
                <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
                <SelectContent>
                  {dims.map((d) => <SelectItem key={d.label} value={d.label}>{d.label} · {fmtMoney(d.supplierPrice)} (achat)</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}

          {article === "autre" && (
            <div className="space-y-2 rounded-xl border p-3 bg-secondary/40">
              <Label className="text-xs">Article personnalisé (catalogue)</Label>
              <Select value={customId} onValueChange={(v) => setCustomId(v)}>
                <SelectTrigger><SelectValue placeholder={customs.length ? "Choisir" : "Aucun — créez-en un ci-dessous"} /></SelectTrigger>
                <SelectContent>
                  {customs.map((c: any) => (
                    <SelectItem key={c.id} value={c.id}>{c.name} · {c.dimension} · {fmtMoney(c.supplier_price)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <details className="text-xs">
                <summary className="cursor-pointer text-primary">+ Ajouter un nouvel article</summary>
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
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Couleur</Label>
            <Select value={color} onValueChange={setColor}>
              <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
              <SelectContent>
                {COLORS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Montant (FCFA)</Label>
            <Input type="number" min="0" required value={amount} onChange={(e) => setAmount(e.target.value)} />
            {completPreview && (
              <p className="text-[11px] text-primary">
                Pack auto-détecté: {completPreview.dimension} → {fmtMoney(completPreview.amount)} (achat {fmtMoney(completPreview.supplierPrice)})
              </p>
            )}
            {previewGain > 0 && (
              <p className="text-[11px] text-primary">Gain prévu: {fmtMoney(previewGain)}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>Numéro du client</Label>
            <Input type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <Label>Livreur (optionnel)</Label>
            <Select value={assignedTo} onValueChange={setAssignedTo}>
              <SelectTrigger><SelectValue placeholder={livreurs.length ? "Assigner à un livreur disponible" : "Aucun livreur disponible — fallback 'Je gère'"} /></SelectTrigger>
              <SelectContent>
                {livreurs.map((l: any) => (
                  <SelectItem key={l.id} value={l.id}>{l.full_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">Sans assignation, la livraison sera visible par tous les livreurs (premier clic gagne).</p>
          </div>

          <div className="space-y-1.5">
            <Label>Date de livraison (optionnel)</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>

          <Button type="submit" className="w-full rounded-xl"
            disabled={create.isPending || !article || !color
              || (article !== "autre" && article !== "complet" && !dimension)
              || (article === "autre" && !customId)}>
            {create.isPending ? "..." : "Créer la vente"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
