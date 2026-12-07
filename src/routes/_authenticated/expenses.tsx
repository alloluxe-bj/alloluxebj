import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { listExpenses, listVaultExpenses, createExpense, updateExpense, softDeleteExpense } from "@/lib/expenses.functions";
import {
  listForecasts, createForecast, updateForecast, confirmForecast, deleteForecast,
} from "@/lib/forecasts.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { fmtMoney } from "@/lib/config";
import { Plus, Trash2, Pencil, CheckCircle2, Lock, Unlock } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/expenses")({
  head: () => ({ meta: [{"title": "Dépenses · AllôLuxe"}, {"name": "description", "content": "Gestion des dépenses AllôLuxe."}, {"property": "og:title", "content": "Dépenses · AllôLuxe"}, {"property": "og:description", "content": "Gestion des dépenses AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: ExpensesPage,
});

const VAULT_PIN = "87126534";

function ExpensesPage() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold">Dépenses</h2>
        <p className="text-sm text-muted-foreground">Dépenses réelles, prévisions et coffre-fort</p>
      </div>
      <Tabs defaultValue="real">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="real">Dépenses</TabsTrigger>
          <TabsTrigger value="forecast">Prévisions</TabsTrigger>
          <TabsTrigger value="vault"><Lock className="w-3.5 h-3.5 mr-1" /> Coffre</TabsTrigger>
        </TabsList>
        <TabsContent value="real" className="mt-4"><RealExpenses /></TabsContent>
        <TabsContent value="forecast" className="mt-4"><Forecasts type="expense" /></TabsContent>
        <TabsContent value="vault" className="mt-4"><Vault /></TabsContent>
      </Tabs>
    </div>
  );
}

// Coffre-fort : PIN obligatoire à chaque accès, aucune session persistante.
function Vault() {
  const [pin, setPin] = useState("");
  const [unlocked, setUnlocked] = useState<string | null>(null);
  const listFn = useServerFn(listVaultExpenses);
  const deleteFn = useServerFn(softDeleteExpense);
  const qc = useQueryClient();
  const { data: items = [], refetch } = useQuery({
    queryKey: ["vault-expenses", unlocked],
    queryFn: () => listFn({ data: { pin: unlocked } } as any),
    enabled: !!unlocked,
    staleTime: 0,
  });

  useEffect(() => {
    if (!unlocked) return;
    const lock = () => { setUnlocked(null); setPin(""); };
    const onVis = () => { if (document.hidden) lock(); };
    window.addEventListener("beforeunload", lock);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("beforeunload", lock);
      document.removeEventListener("visibilitychange", onVis);
      lock();
    };
  }, [unlocked]);

  const del = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => { refetch(); qc.invalidateQueries({ queryKey: ["expenses"] }); toast.success("Supprimée"); },
    onError: (e: any) => toast.error(e.message),
  });

  if (!unlocked) {
    return (
      <Card className="p-6 rounded-2xl space-y-3 max-w-sm mx-auto text-center">
        <Lock className="w-10 h-10 mx-auto text-muted-foreground" />
        <div className="font-semibold">Coffre-fort verrouillé</div>
        <p className="text-xs text-muted-foreground">Code PIN à 8 chiffres requis à chaque accès.</p>
        <Input type="password" inputMode="numeric" maxLength={8} autoFocus
          value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          placeholder="••••••••" className="text-center text-lg tracking-widest" />
        <Button className="w-full" disabled={pin.length !== 8}
          onClick={() => { if (pin === VAULT_PIN) setUnlocked(pin); else { toast.error("Code incorrect"); setPin(""); } }}>
          <Unlock className="w-4 h-4 mr-1" /> Déverrouiller
        </Button>
      </Card>
    );
  }

  const total = (items as any[]).reduce((a, e) => a + Number(e.amount), 0);
  return (
    <div className="space-y-4">
      <Card className="p-3 rounded-2xl flex items-center justify-between bg-amber-500/5 border-amber-500/30">
        <div className="text-xs">
          <span className="inline-flex items-center gap-1 font-semibold text-amber-700"><Unlock className="w-3.5 h-3.5" /> Coffre déverrouillé</span>
          <div className="text-muted-foreground">Reverrouillage auto à la sortie.</div>
        </div>
        <Button variant="outline" size="sm" onClick={() => { setUnlocked(null); setPin(""); }}>
          <Lock className="w-3.5 h-3.5 mr-1" /> Verrouiller
        </Button>
      </Card>
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Total: <span className="text-loss font-medium">{fmtMoney(total)}</span></p>
        <ExpenseDialog vaultPin={unlocked} />
      </div>
      <div className="space-y-3">
        {(items as any[]).map((e: any) => (
          <Card key={e.id} className="p-4 rounded-2xl shadow-sm flex justify-between items-start gap-3 border-amber-500/20">
            <div className="flex-1 min-w-0">
              <div className="font-semibold flex items-center gap-1"><Lock className="w-3 h-3 text-amber-600" /> {e.title}</div>
              <div className="text-xs text-muted-foreground">{e.date}</div>
              {e.note && <div className="text-sm text-muted-foreground mt-1">{e.note}</div>}
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="text-loss font-bold">{fmtMoney(Number(e.amount))}</div>
              <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 h-7 px-2"
                onClick={() => { if (confirm("Supprimer cette dépense sensible ?")) del.mutate(e.id); }}
                disabled={del.isPending}><Trash2 className="w-4 h-4" /></Button>
            </div>
          </Card>
        ))}
        {(items as any[]).length === 0 && <p className="text-center text-muted-foreground py-12 text-sm">Aucune dépense sensible.</p>}
      </div>
    </div>
  );
}

function RealExpenses() {
  const fn = useServerFn(listExpenses);
  const deleteFn = useServerFn(softDeleteExpense);
  const qc = useQueryClient();
  const { data: items = [] } = useQuery({ queryKey: ["expenses"], queryFn: () => fn(), staleTime: 30_000 });
  const [editing, setEditing] = useState<any | null>(null);
  const [fDate, setFDate] = useState("");
  const [fQ, setFQ] = useState("");
  const filtered = useMemo(() => (items as any[]).filter((e: any) => {
    if (fDate && !String(e.date ?? "").startsWith(fDate)) return false;
    if (fQ && !String(e.title ?? "").toLowerCase().includes(fQ.toLowerCase().trim())) return false;
    return true;
  }), [items, fDate, fQ]);
  const total = filtered.reduce((a: number, e: any) => a + Number(e.amount), 0);
  const del = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Déplacée vers la corbeille"); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <Card className="p-3 rounded-2xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Input type="date" value={fDate} onChange={(e) => setFDate(e.target.value)} className="h-9" placeholder="Date" />
          <Input value={fQ} onChange={(e) => setFQ(e.target.value)} className="h-9" placeholder="🔍 Rechercher dans le titre…" />
        </div>
      </Card>
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Total: <span className="text-loss font-medium">{fmtMoney(total)}</span></p>
        <ExpenseDialog />
      </div>
      <div className="space-y-3">
        {filtered.map((e: any) => (
          <Card key={e.id} className="p-4 rounded-2xl shadow-sm flex justify-between items-start gap-3">
            <div className="flex-1 min-w-0">
              <div className="font-semibold">{e.title}</div>
              <div className="text-xs text-muted-foreground">{e.date}</div>
              {e.note && <div className="text-sm text-muted-foreground mt-1">{e.note}</div>}
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="text-loss font-bold">{fmtMoney(Number(e.amount))}</div>
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => setEditing(e)}>
                  <Pencil className="w-4 h-4" />
                </Button>
                <Button
                  variant="ghost" size="sm"
                  className="text-destructive hover:bg-destructive/10 h-7 px-2"
                  onClick={() => { if (confirm("Déplacer cette dépense vers la corbeille ?")) del.mutate(e.id); }}
                  disabled={del.isPending}
                ><Trash2 className="w-4 h-4" /></Button>
              </div>
            </div>
          </Card>
        ))}
        {filtered.length === 0 && <p className="text-center text-muted-foreground py-12 text-sm">Aucune dépense.</p>}
      </div>
      {editing && <ExpenseDialog initial={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ExpenseDialog({ initial, onClose, vaultPin }: { initial?: any; onClose?: () => void; vaultPin?: string } = {}) {
  const isEdit = !!initial;
  const [open, setOpen] = useState(isEdit);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [date, setDate] = useState(initial?.date ?? new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState(initial?.note ?? "");
  const [sensitive, setSensitive] = useState<boolean>(!!vaultPin || !!initial?.is_sensitive);
  const qc = useQueryClient();
  const create = useServerFn(createExpense);
  const update = useServerFn(updateExpense);
  const m = useMutation<any>({
    mutationFn: () => {
      const payload: any = { title, amount: Number(amount), date, note, is_sensitive: sensitive };
      if (sensitive) payload.pin = vaultPin || VAULT_PIN;
      return isEdit
        ? update({ data: { id: initial.id, ...payload } })
        : create({ data: payload });
    },
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success(isEdit ? "Dépense modifiée" : "Dépense ajoutée");
      setOpen(false); onClose?.();
      if (!isEdit) { setTitle(""); setAmount(""); setNote(""); }
    },
    onError: (e: any) => toast.error(e.message),
  });
  function handleOpenChange(o: boolean) { setOpen(o); if (!o) onClose?.(); }
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {!isEdit && (
        <DialogTrigger asChild><Button><Plus className="w-4 h-4 mr-1" /> Ajouter</Button></DialogTrigger>
      )}
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{isEdit ? "Modifier la dépense" : "Nouvelle dépense"}</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
          <div className="space-y-1.5"><Label>Titre</Label>
            <Input required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Montant (FCFA)</Label>
            <Input type="number" min="0" required value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Date</Label>
            <Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Note (optionnel)</Label>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} /></div>
          {!!vaultPin && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={sensitive} onCheckedChange={(v) => setSensitive(!!v)} />
              <span className="inline-flex items-center gap-1"><Lock className="w-3 h-3 text-amber-600" /> Dépense sensible (coffre-fort)</span>
            </label>
          )}
          <Button type="submit" className="w-full" disabled={m.isPending}>
            {m.isPending ? "..." : isEdit ? "Enregistrer" : "Ajouter"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Forecasts({ type }: { type: "expense" | "income" }) {
  const listFn = useServerFn(listForecasts);
  const confirmFn = useServerFn(confirmForecast);
  const deleteFn = useServerFn(deleteForecast);
  const qc = useQueryClient();
  const { data: items = [] } = useQuery({
    queryKey: ["forecasts", type], queryFn: () => listFn({ data: { type } }), staleTime: 30_000,
  });
  const [editing, setEditing] = useState<any | null>(null);

  const confirmMut = useMutation({
    mutationFn: (id: string) => confirmFn({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Prévision confirmée"); },
    onError: (e: any) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Prévision supprimée"); },
    onError: (e: any) => toast.error(e.message),
  });

  const pending = items.filter((x: any) => x.status === "pending");

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <p className="text-sm text-muted-foreground">{pending.length} en attente</p>
        <ForecastDialog type={type} />
      </div>
      <div className="space-y-3">
        {items.map((f: any) => (
          <Card key={f.id} className="p-4 rounded-2xl">
            <div className="flex justify-between items-start gap-3">
              <div className="flex-1 min-w-0">
                <div className="font-semibold">{f.label}</div>
                <div className="text-xs text-muted-foreground">📅 {f.date}</div>
                <div className="text-[10px] mt-1">
                  <span className={`px-2 py-0.5 rounded-full ${
                    f.status === "confirmed" ? "bg-status-delivered/15 text-status-delivered"
                    : f.status === "rejected" ? "bg-status-cancelled/15 text-status-cancelled"
                    : "bg-status-scheduled/15 text-status-scheduled"}`}>
                    {f.status === "confirmed" ? "✅ Confirmée" : f.status === "rejected" ? "❌ Rejetée" : "⏳ En attente"}
                  </span>
                </div>
              </div>
              <div className={type === "expense" ? "text-loss font-bold" : "text-profit font-bold"}>
                {type === "income" ? "+" : ""}{fmtMoney(Number(f.amount))}
              </div>
            </div>
            <div className="flex gap-2 mt-3 flex-wrap">
              {f.status === "pending" && (
                <>
                  <Button size="sm" className="bg-status-delivered hover:bg-status-delivered/90"
                    onClick={() => confirmMut.mutate(f.id)} disabled={confirmMut.isPending}>
                    <CheckCircle2 className="w-4 h-4 mr-1" /> Confirmer
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setEditing(f)}>
                    <Pencil className="w-4 h-4" />
                  </Button>
                </>
              )}
              <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10"
                onClick={() => { if (window.confirm("Supprimer cette prévision ?")) del.mutate(f.id); }}>
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          </Card>
        ))}
        {items.length === 0 && <p className="text-center text-muted-foreground py-12 text-sm">Aucune prévision.</p>}
      </div>
      {editing && <ForecastDialog type={type} initial={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ForecastDialog({ type, initial, onClose }: {
  type: "expense" | "income"; initial?: any; onClose?: () => void;
}) {
  const isEdit = !!initial;
  const [open, setOpen] = useState(isEdit);
  const [label, setLabel] = useState(initial?.label ?? "");
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [date, setDate] = useState(initial?.date ?? new Date().toISOString().slice(0, 10));
  const qc = useQueryClient();
  const create = useServerFn(createForecast);
  const update = useServerFn(updateForecast);
  const m = useMutation<any>({
    mutationFn: () => isEdit
      ? update({ data: { id: initial.id, label, amount: Number(amount), date } })
      : create({ data: { type, label, amount: Number(amount), date } }),
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success(isEdit ? "Prévision modifiée" : "Prévision ajoutée");
      setOpen(false); onClose?.();
      if (!isEdit) { setLabel(""); setAmount(""); }
    },
    onError: (e: any) => toast.error(e.message),
  });
  function handleOpenChange(o: boolean) { setOpen(o); if (!o) onClose?.(); }
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {!isEdit && (
        <DialogTrigger asChild>
          <Button variant="outline"><Plus className="w-4 h-4 mr-1" /> Nouvelle prévision</Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "Modifier" : "Nouvelle"} prévision {type === "expense" ? "dépense" : "entrée"}
          </DialogTitle>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
          <div className="space-y-1.5">
            <Label>{type === "expense" ? "Quoi de prévu" : "Source"}</Label>
            <Input required value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <div className="space-y-1.5"><Label>Montant (FCFA)</Label>
            <Input type="number" min="0" required value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Date</Label>
            <Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <Button type="submit" className="w-full" disabled={m.isPending}>
            {m.isPending ? "..." : isEdit ? "Enregistrer" : "Créer"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
