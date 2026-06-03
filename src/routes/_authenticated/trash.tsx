import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { listTrashSales, restoreSale } from "@/lib/sales.functions";
import { listTrashExpenses, restoreExpense } from "@/lib/expenses.functions";
import { listTrashAgents, restoreAgent } from "@/lib/auth.functions";
import { fmtMoney, getArticleLabel, STATUS_META, type SaleStatus } from "@/lib/config";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/trash")({
  component: TrashPage,
});

function TrashPage() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold">Corbeille</h2>
        <p className="text-sm text-muted-foreground">Restaurez les éléments supprimés</p>
      </div>
      <Tabs defaultValue="sales" className="w-full">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="sales">Ventes</TabsTrigger>
          <TabsTrigger value="expenses">Dépenses</TabsTrigger>
          <TabsTrigger value="agents">Livreurs</TabsTrigger>
        </TabsList>
        <TabsContent value="sales" className="space-y-3 mt-4"><TrashSales /></TabsContent>
        <TabsContent value="expenses" className="space-y-3 mt-4"><TrashExpenses /></TabsContent>
        <TabsContent value="agents" className="space-y-3 mt-4"><TrashAgents /></TabsContent>
      </Tabs>
    </div>
  );
}

function RestoreBtn({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <Button
      size="sm"
      onClick={onClick}
      disabled={disabled}
      className="bg-status-delivered hover:bg-status-delivered/90"
    >
      <RotateCcw className="w-4 h-4 mr-1" /> Restaurer
    </Button>
  );
}

function TrashSales() {
  const listFn = useServerFn(listTrashSales);
  const restoreFn = useServerFn(restoreSale);
  const qc = useQueryClient();
  const { data: items = [] } = useQuery({ queryKey: ["trash-sales"], queryFn: () => listFn() });
  const m = useMutation({
    mutationFn: (id: string) => restoreFn({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Vente restaurée"); },
    onError: (e: any) => toast.error(e.message),
  });
  if (items.length === 0) return <p className="text-center text-muted-foreground py-8 text-sm">Aucune vente supprimée.</p>;
  return (
    <>
      {items.map((s: any) => {
        const meta = STATUS_META[s.status as SaleStatus];
        return (
          <Card key={s.id} className="p-4">
            <div className="flex justify-between items-start gap-3">
              <div className="flex-1 min-w-0">
                <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${meta.className}`}>
                  {meta.emoji} {meta.label}
                </span>
                <div className="mt-2 font-semibold">{getArticleLabel(s.article)} · {s.dimension}</div>
                <div className="text-sm text-muted-foreground">📞 {s.client_phone}</div>
                <div className="text-xs text-muted-foreground mt-1">Supprimée: {new Date(s.deleted_at).toLocaleString("fr-FR")}</div>
              </div>
              <div className="text-right">
                <div className="font-bold">{fmtMoney(Number(s.amount))}</div>
              </div>
            </div>
            <div className="mt-3">
              <RestoreBtn onClick={() => m.mutate(s.id)} disabled={m.isPending} />
            </div>
          </Card>
        );
      })}
    </>
  );
}

function TrashExpenses() {
  const listFn = useServerFn(listTrashExpenses);
  const restoreFn = useServerFn(restoreExpense);
  const qc = useQueryClient();
  const { data: items = [] } = useQuery({ queryKey: ["trash-expenses"], queryFn: () => listFn() });
  const m = useMutation({
    mutationFn: (id: string) => restoreFn({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Dépense restaurée"); },
    onError: (e: any) => toast.error(e.message),
  });
  if (items.length === 0) return <p className="text-center text-muted-foreground py-8 text-sm">Aucune dépense supprimée.</p>;
  return (
    <>
      {items.map((e: any) => (
        <Card key={e.id} className="p-4">
          <div className="flex justify-between items-start gap-3">
            <div className="flex-1 min-w-0">
              <div className="font-semibold">{e.title}</div>
              <div className="text-xs text-muted-foreground">{e.date}</div>
              {e.note && <div className="text-sm text-muted-foreground mt-1">{e.note}</div>}
              <div className="text-xs text-muted-foreground mt-1">Supprimée: {new Date(e.deleted_at).toLocaleString("fr-FR")}</div>
            </div>
            <div className="text-loss font-bold">{fmtMoney(Number(e.amount))}</div>
          </div>
          <div className="mt-3">
            <RestoreBtn onClick={() => m.mutate(e.id)} disabled={m.isPending} />
          </div>
        </Card>
      ))}
    </>
  );
}

function TrashAgents() {
  const listFn = useServerFn(listTrashAgents);
  const restoreFn = useServerFn(restoreAgent);
  const qc = useQueryClient();
  const { data: items = [] } = useQuery({ queryKey: ["trash-agents"], queryFn: () => listFn() });
  const m = useMutation({
    mutationFn: (userId: string) => restoreFn({ data: { userId } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Livreur restauré"); },
    onError: (e: any) => toast.error(e.message),
  });
  if (items.length === 0) return <p className="text-center text-muted-foreground py-8 text-sm">Aucun livreur supprimé.</p>;
  return (
    <>
      {items.map((a: any) => (
        <Card key={a.id} className="p-3 flex justify-between items-center gap-2">
          <div className="min-w-0 flex-1">
            <div className="font-medium text-sm truncate">{a.full_name}</div>
            <div className="text-xs text-muted-foreground truncate">{a.email}</div>
            <div className="text-[11px] text-muted-foreground">Supprimé: {new Date(a.deleted_at).toLocaleString("fr-FR")}</div>
          </div>
          <RestoreBtn onClick={() => m.mutate(a.id)} disabled={m.isPending} />
        </Card>
      ))}
    </>
  );
}
