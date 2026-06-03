import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { listSales, createSale, cancelSale, softDeleteSale } from "@/lib/sales.functions";
import { ARTICLES, COLORS, STATUS_META, fmtMoney, getArticleLabel, type SaleStatus } from "@/lib/config";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, X, Trash2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/sales")({
  component: SalesPage,
});

function SalesPage() {
  const listFn = useServerFn(listSales);
  const cancelFn = useServerFn(cancelSale);
  const deleteFn = useServerFn(softDeleteSale);
  const qc = useQueryClient();
  const { data: sales = [] } = useQuery({ queryKey: ["sales"], queryFn: () => listFn() });

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [articleFilter, setArticleFilter] = useState<string>("all");
  const [colorFilter, setColorFilter] = useState<string>("all");

  const filtered = useMemo(() => sales.filter((s: any) =>
    (statusFilter === "all" || s.status === statusFilter) &&
    (articleFilter === "all" || s.article === articleFilter) &&
    (colorFilter === "all" || s.color === colorFilter),
  ), [sales, statusFilter, articleFilter, colorFilter]);

  const cancel = useMutation({
    mutationFn: (id: string) => cancelFn({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Vente annulée"); },
    onError: (e: any) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Vente déplacée vers la corbeille"); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Ventes</h2>
          <p className="text-sm text-muted-foreground">{filtered.length} vente(s)</p>
        </div>
        <NewSaleDialog />
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger><SelectValue placeholder="Statut" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous statuts</SelectItem>
            {Object.entries(STATUS_META).map(([k, v]) => (
              <SelectItem key={k} value={k}>{v.emoji} {v.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={articleFilter} onValueChange={setArticleFilter}>
          <SelectTrigger><SelectValue placeholder="Article" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous articles</SelectItem>
            {Object.entries(ARTICLES).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={colorFilter} onValueChange={setColorFilter}>
          <SelectTrigger><SelectValue placeholder="Couleur" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes couleurs</SelectItem>
            {COLORS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-3">
        {filtered.map((s: any) => {
          const meta = STATUS_META[s.status as SaleStatus];
          const profit = s.status === "livre" ? Number(s.amount) - Number(s.supplier_price) : 0;
          return (
            <Card key={s.id} className="p-4">
              <div className="flex justify-between items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${meta.className}`}>
                      {meta.emoji} {meta.label}
                    </span>
                    <span className="text-[11px] text-muted-foreground">S{s.week_number}</span>
                  </div>
                  <div className="mt-2 font-semibold">{getArticleLabel(s.article)} · {s.dimension}</div>
                  <div className="text-sm text-muted-foreground">Couleur: {s.color}</div>
                  <div className="text-sm text-muted-foreground">📞 {s.client_phone}</div>
                  {s.scheduled_delivery_date && (
                    <div className="text-xs text-muted-foreground mt-1">Prévu: {s.scheduled_delivery_date}</div>
                  )}
                </div>
                <div className="text-right">
                  <div className="font-bold">{fmtMoney(Number(s.amount))}</div>
                  <div className="text-xs text-muted-foreground">Achat: {fmtMoney(Number(s.supplier_price))}</div>
                  {s.status === "livre" && (
                    <div className="text-xs text-profit font-medium mt-1">+{fmtMoney(profit)}</div>
                  )}
                </div>
              </div>
              <div className="flex gap-2 mt-3">
                {s.status !== "annule" && s.status !== "livre" && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 text-destructive border-destructive/30 hover:bg-destructive/10"
                    onClick={() => cancel.mutate(s.id)}
                    disabled={cancel.isPending}
                  >
                    <X className="w-4 h-4 mr-1" /> Annuler
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 text-destructive border-destructive/30 hover:bg-destructive/10"
                  onClick={() => { if (confirm("Déplacer cette vente vers la corbeille ?")) del.mutate(s.id); }}
                  disabled={del.isPending}
                >
                  <Trash2 className="w-4 h-4 mr-1" /> Supprimer
                </Button>
              </div>
            </Card>
          );
        })}
        {filtered.length === 0 && <p className="text-center text-muted-foreground py-12 text-sm">Aucune vente.</p>}
      </div>
    </div>
  );
}

function NewSaleDialog() {
  const [open, setOpen] = useState(false);
  const [article, setArticle] = useState<string>("");
  const [dimension, setDimension] = useState<string>("");
  const [color, setColor] = useState<string>("");
  const [amount, setAmount] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [date, setDate] = useState<string>("");

  const qc = useQueryClient();
  const fn = useServerFn(createSale);
  const create = useMutation({
    mutationFn: () => fn({
      data: {
        article, dimension, color: color as any, amount: Number(amount),
        client_phone: phone, scheduled_delivery_date: date || null,
      },
    }),
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("Vente créée");
      setOpen(false);
      setArticle(""); setDimension(""); setColor(""); setAmount(""); setPhone(""); setDate("");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const dims = article ? ARTICLES[article].dimensions : [];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button><Plus className="w-4 h-4 mr-1" /> Nouvelle</Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Nouvelle vente</DialogTitle></DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => { e.preventDefault(); create.mutate(); }}
        >
          <div className="space-y-1.5">
            <Label>Article</Label>
            <Select value={article} onValueChange={(v) => { setArticle(v); setDimension(""); }}>
              <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
              <SelectContent>
                {Object.entries(ARTICLES).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Dimension</Label>
            <Select value={dimension} onValueChange={setDimension} disabled={!article}>
              <SelectTrigger><SelectValue placeholder={article ? "Choisir" : "Sélectionnez un article"} /></SelectTrigger>
              <SelectContent>
                {dims.map((d) => <SelectItem key={d.label} value={d.label}>{d.label} · {fmtMoney(d.supplierPrice)} (achat)</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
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
          </div>
          <div className="space-y-1.5">
            <Label>Numéro du client</Label>
            <Input type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Date de livraison (optionnel)</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <p className="text-[11px] text-muted-foreground">Si la date est future, la vente sera programmée.</p>
          </div>
          <Button type="submit" className="w-full" disabled={create.isPending || !article || !dimension || !color}>
            {create.isPending ? "..." : "Créer la vente"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
