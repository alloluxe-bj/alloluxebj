import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { listExpenses, createExpense, softDeleteExpense } from "@/lib/expenses.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { fmtMoney } from "@/lib/config";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/expenses")({
  component: ExpensesPage,
});

function ExpensesPage() {
  const fn = useServerFn(listExpenses);
  const deleteFn = useServerFn(softDeleteExpense);
  const qc = useQueryClient();
  const { data: items = [] } = useQuery({ queryKey: ["expenses"], queryFn: () => fn() });
  const total = items.reduce((a: number, e: any) => a + Number(e.amount), 0);
  const del = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Déplacée vers la corbeille"); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Dépenses</h2>
          <p className="text-sm text-muted-foreground">Total: <span className="text-loss font-medium">{fmtMoney(total)}</span></p>
        </div>
        <NewExpenseDialog />
      </div>

      <div className="space-y-3">
        {items.map((e: any) => (
          <Card key={e.id} className="p-4 rounded-2xl shadow-sm flex justify-between items-start gap-3">
            <div className="flex-1 min-w-0">
              <div className="font-semibold">{e.title}</div>
              <div className="text-xs text-muted-foreground">{e.date}</div>
              {e.note && <div className="text-sm text-muted-foreground mt-1">{e.note}</div>}
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="text-loss font-bold">{fmtMoney(Number(e.amount))}</div>
              <Button
                variant="ghost" size="sm"
                className="text-destructive hover:bg-destructive/10 h-7 px-2"
                onClick={() => { if (confirm("Déplacer cette dépense vers la corbeille ?")) del.mutate(e.id); }}
                disabled={del.isPending}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          </Card>
        ))}
        {items.length === 0 && <p className="text-center text-muted-foreground py-12 text-sm">Aucune dépense.</p>}
      </div>
    </div>
  );
}

function NewExpenseDialog() {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const qc = useQueryClient();
  const fn = useServerFn(createExpense);
  const m = useMutation({
    mutationFn: () => fn({ data: { title, amount: Number(amount), date, note } }),
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("Dépense ajoutée");
      setOpen(false); setTitle(""); setAmount(""); setNote("");
    },
    onError: (e: any) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><Plus className="w-4 h-4 mr-1" /> Ajouter</Button></DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Nouvelle dépense</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
          <div className="space-y-1.5">
            <Label>Titre</Label>
            <Input required value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Montant (FCFA)</Label>
            <Input type="number" min="0" required value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Date</Label>
            <Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Note (optionnel)</Label>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <Button type="submit" className="w-full" disabled={m.isPending}>{m.isPending ? "..." : "Ajouter"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
