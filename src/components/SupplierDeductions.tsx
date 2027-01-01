import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fmtMoney } from "@/lib/config";
import { filterSupplierDeductions } from "@/lib/supplier-point";
import type { SupplierPointDeduction } from "@/lib/supplier-point";
import {
  createSupplierDeduction,
  listSupplierDeductions,
  softDeleteSupplierDeduction,
} from "@/lib/supplier-deductions.functions";

export function SupplierDeductions({ start, end }: { start: string; end: string }) {
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const queryClient = useQueryClient();
  const listFn = useServerFn(listSupplierDeductions);
  const createFn = useServerFn(createSupplierDeduction);
  const deleteFn = useServerFn(softDeleteSupplierDeduction);
  const { data: items = [] } = useQuery({
    queryKey: ["supplier-deductions"],
    queryFn: () => listFn(),
    staleTime: 30_000,
  });

  const periodItems = useMemo(
    () => filterSupplierDeductions(items as SupplierPointDeduction[], start, end),
    [items, start, end],
  );
  const periodTotal = periodItems.reduce((sum, item) => sum + Number(item.amount), 0);

  const create = useMutation({
    mutationFn: () => createFn({ data: { title: title.trim(), amount: Number(amount), date } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["supplier-deductions"] });
      setTitle("");
      setAmount("");
      toast.success("Montant perçu ajouté au point");
    },
    onError: (error: any) => toast.error(error.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["supplier-deductions"] });
      toast.success("Montant retiré du point");
    },
    onError: (error: any) => toast.error(error.message),
  });

  return (
    <Card className="p-5 rounded-2xl">
      <h3 className="font-semibold mb-1">Montants perçus à déduire</h3>
      <p className="text-xs text-muted-foreground mb-4">
        Articles pris à crédit chez le fournisseur, compléments remis aux livreurs… Seuls les montants datés dans la période du point sont affichés et soustraits.
      </p>
      <form
        className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5"
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate();
        }}
      >
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="supplier-deduction-title">Désignation</Label>
          <Input
            id="supplier-deduction-title"
            required
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Ex. Complément livreur ou articles à crédit"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="supplier-deduction-amount">Montant perçu (FCFA)</Label>
          <Input
            id="supplier-deduction-amount"
            type="number"
            min="1"
            step="1"
            required
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="supplier-deduction-date">Date de perception</Label>
          <Input
            id="supplier-deduction-date"
            type="date"
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>
        <Button type="submit" className="rounded-xl sm:col-span-2" disabled={create.isPending}>
          <Plus className="w-4 h-4 mr-1" /> {create.isPending ? "Ajout…" : "Ajouter le montant"}
        </Button>
      </form>

      <div className="flex items-center justify-between gap-3 mb-3">
        <p className="text-sm text-muted-foreground">Total déduit sur la période choisie</p>
        <p className="font-bold text-loss">− {fmtMoney(periodTotal)}</p>
      </div>
      <div className="space-y-2">
        {periodItems.map((item) => (
          <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-xl bg-muted/40 p-3">
            <div className="min-w-0">
              <div className="text-sm font-medium break-words">{item.title}</div>
              <div className="text-xs text-muted-foreground">{new Date(`${item.date}T12:00:00Z`).toLocaleDateString("fr-FR")}</div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">− {fmtMoney(Number(item.amount))}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-destructive hover:bg-destructive/10"
                aria-label={`Supprimer ${item.title}`}
                disabled={remove.isPending}
                onClick={() => {
                  if (window.confirm("Supprimer ce montant perçu ?")) remove.mutate(item.id);
                }}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          </div>
        ))}
        {periodItems.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-3">Aucun montant perçu sur cette période.</p>
        )}
      </div>
    </Card>
  );
}
