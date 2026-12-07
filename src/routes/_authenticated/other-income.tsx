import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { listOtherIncome, createOtherIncome, softDeleteOtherIncome } from "@/lib/other_income.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Forecasts } from "./expenses";
import { fmtMoney } from "@/lib/config";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/other-income")({
  head: () => ({ meta: [{"title": "Autres entrées · AllôLuxe"}, {"name": "description", "content": "Suivi des autres entrées financières AllôLuxe."}, {"property": "og:title", "content": "Autres entrées · AllôLuxe"}, {"property": "og:description", "content": "Suivi des autres entrées financières AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: OtherIncomePage,
});

function OtherIncomePage() {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold">Autres entrées</h2>
        <p className="text-sm text-muted-foreground">Entrées réelles et prévisions</p>
      </div>
      <Tabs defaultValue="real">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="real">Entrées</TabsTrigger>
          <TabsTrigger value="forecast">Prévisions</TabsTrigger>
        </TabsList>
        <TabsContent value="real" className="mt-4"><RealIncomes /></TabsContent>
        <TabsContent value="forecast" className="mt-4"><Forecasts type="income" /></TabsContent>
      </Tabs>
    </div>
  );
}

function RealIncomes() {
  const fn = useServerFn(listOtherIncome);
  const deleteFn = useServerFn(softDeleteOtherIncome);
  const qc = useQueryClient();
  const { data: items = [] } = useQuery({ queryKey: ["other-income"], queryFn: () => fn(), staleTime: 30_000 });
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
    onSuccess: () => { qc.invalidateQueries(); toast.success("Entrée déplacée vers la corbeille"); },
    onError: (e: any) => toast.error(e.message),
  });
  return (
    <div className="space-y-4">
      <Card className="p-3 rounded-2xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Input type="date" value={fDate} onChange={(e) => setFDate(e.target.value)} className="h-9" />
          <Input value={fQ} onChange={(e) => setFQ(e.target.value)} className="h-9" placeholder="🔍 Rechercher…" />
        </div>
      </Card>
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Total: <span className="text-profit font-medium">{fmtMoney(total)}</span></p>
        <NewIncomeDialog />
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
              <div className="text-profit font-bold">+{fmtMoney(Number(e.amount))}</div>
              <Button variant="ghost" size="sm"
                className="text-destructive hover:bg-destructive/10 h-7 px-2"
                onClick={() => { if (confirm("Déplacer cette entrée vers la corbeille ?")) del.mutate(e.id); }}
                disabled={del.isPending}>
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          </Card>
        ))}
        {filtered.length === 0 && <p className="text-center text-muted-foreground py-12 text-sm">Aucune entrée.</p>}
      </div>
    </div>
  );
}

function NewIncomeDialog() {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const qc = useQueryClient();
  const fn = useServerFn(createOtherIncome);
  const m = useMutation({
    mutationFn: () => fn({ data: { title, amount: Number(amount), date, note } }),
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("Entrée ajoutée");
      setOpen(false); setTitle(""); setAmount(""); setNote("");
    },
    onError: (e: any) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button className="rounded-xl"><Plus className="w-4 h-4 mr-1" /> Ajouter</Button></DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Nouvelle entrée</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
          <div className="space-y-1.5"><Label>Description</Label>
            <Input required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Montant (FCFA)</Label>
            <Input type="number" min="0" required value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Date</Label>
            <Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Note (optionnel)</Label>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <Button type="submit" className="w-full rounded-xl" disabled={m.isPending}>
            {m.isPending ? "..." : "Ajouter"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
