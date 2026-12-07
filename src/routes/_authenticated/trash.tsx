import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { listTrashSales, restoreSale, permanentDeleteSale } from "@/lib/sales.functions";
import { listTrashExpenses, restoreExpense, permanentDeleteExpense } from "@/lib/expenses.functions";
import { listTrashAgents, restoreAgent, permanentDeleteAgent } from "@/lib/auth.functions";
import { fmtMoney, getArticleLabel, STATUS_META, type SaleStatus } from "@/lib/config";
import { RotateCcw, Trash2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/trash")({
  head: () => ({ meta: [{"title": "Corbeille · AllôLuxe"}, {"name": "description", "content": "Gestion des ventes archivées AllôLuxe."}, {"property": "og:title", "content": "Corbeille · AllôLuxe"}, {"property": "og:description", "content": "Gestion des ventes archivées AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: TrashPage,
});

function TrashPage() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold">Corbeille</h2>
        <p className="text-sm text-muted-foreground">Restaurez ou supprimez définitivement les éléments</p>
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

type ConfirmState =
  | { open: false }
  | { open: true; type: "sale" | "expense" | "agent"; id: string; name: string };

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

function DeleteForeverBtn({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={onClick}
      disabled={disabled}
      className="border-status-cancelled text-status-cancelled hover:bg-status-cancelled/10 hover:text-status-cancelled"
    >
      <Trash2 className="w-4 h-4 mr-1" /> Supprimer définitivement
    </Button>
  );
}

function useConfirmDialog() {
  const [confirm, setConfirm] = useState<ConfirmState>({ open: false });
  return { confirm, setConfirm };
}

function TrashSales() {
  const listFn = useServerFn(listTrashSales);
  const restoreFn = useServerFn(restoreSale);
  const deleteFn = useServerFn(permanentDeleteSale);
  const qc = useQueryClient();
  const { confirm, setConfirm } = useConfirmDialog();

  const { data: items = [] } = useQuery({ queryKey: ["trash-sales"], queryFn: () => listFn() });

  const restoreMut = useMutation({
    mutationFn: (id: string) => restoreFn({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Vente restaurée"); },
    onError: (e: any) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("Vente supprimée définitivement");
      setConfirm({ open: false });
    },
    onError: (e: any) => toast.error(e.message),
  });

  if (items.length === 0) return <p className="text-center text-muted-foreground py-8 text-sm">Aucune vente supprimée.</p>;

  const confirmItem = confirm.open && confirm.type === "sale" ? confirm : null;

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
            <div className="mt-3 flex flex-wrap gap-2">
              <RestoreBtn onClick={() => restoreMut.mutate(s.id)} disabled={restoreMut.isPending} />
              <DeleteForeverBtn onClick={() => setConfirm({ open: true, type: "sale", id: s.id, name: `${getArticleLabel(s.article)} · ${s.dimension}` })} />
            </div>
          </Card>
        );
      })}

      <AlertDialog open={!!confirmItem} onOpenChange={(open) => !open && setConfirm({ open: false })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-status-cancelled">
              <AlertTriangle className="w-5 h-5" />
              Supprimer définitivement ?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est irréversible. Voulez-vous vraiment supprimer définitivement <strong>{confirmItem?.name}</strong> ?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirm({ open: false })}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmItem && deleteMut.mutate(confirmItem.id)}
              disabled={deleteMut.isPending}
              className="bg-status-cancelled hover:bg-status-cancelled/90"
            >
              <Trash2 className="w-4 h-4 mr-1" /> Supprimer définitivement
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function TrashExpenses() {
  const listFn = useServerFn(listTrashExpenses);
  const restoreFn = useServerFn(restoreExpense);
  const deleteFn = useServerFn(permanentDeleteExpense);
  const qc = useQueryClient();
  const { confirm, setConfirm } = useConfirmDialog();

  const { data: items = [] } = useQuery({ queryKey: ["trash-expenses"], queryFn: () => listFn() });

  const restoreMut = useMutation({
    mutationFn: (id: string) => restoreFn({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Dépense restaurée"); },
    onError: (e: any) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("Dépense supprimée définitivement");
      setConfirm({ open: false });
    },
    onError: (e: any) => toast.error(e.message),
  });

  if (items.length === 0) return <p className="text-center text-muted-foreground py-8 text-sm">Aucune dépense supprimée.</p>;

  const confirmItem = confirm.open && confirm.type === "expense" ? confirm : null;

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
          <div className="mt-3 flex flex-wrap gap-2">
            <RestoreBtn onClick={() => restoreMut.mutate(e.id)} disabled={restoreMut.isPending} />
            <DeleteForeverBtn onClick={() => setConfirm({ open: true, type: "expense", id: e.id, name: e.title })} />
          </div>
        </Card>
      ))}

      <AlertDialog open={!!confirmItem} onOpenChange={(open) => !open && setConfirm({ open: false })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-status-cancelled">
              <AlertTriangle className="w-5 h-5" />
              Supprimer définitivement ?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est irréversible. Voulez-vous vraiment supprimer définitivement <strong>{confirmItem?.name}</strong> ?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirm({ open: false })}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmItem && deleteMut.mutate(confirmItem.id)}
              disabled={deleteMut.isPending}
              className="bg-status-cancelled hover:bg-status-cancelled/90"
            >
              <Trash2 className="w-4 h-4 mr-1" /> Supprimer définitivement
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function TrashAgents() {
  const listFn = useServerFn(listTrashAgents);
  const restoreFn = useServerFn(restoreAgent);
  const deleteFn = useServerFn(permanentDeleteAgent);
  const qc = useQueryClient();
  const { confirm, setConfirm } = useConfirmDialog();

  const { data: items = [] } = useQuery({ queryKey: ["trash-agents"], queryFn: () => listFn() });

  const restoreMut = useMutation({
    mutationFn: (userId: string) => restoreFn({ data: { userId } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Livreur restauré"); },
    onError: (e: any) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: (userId: string) => deleteFn({ data: { userId } }),
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("Livreur supprimé définitivement");
      setConfirm({ open: false });
    },
    onError: (e: any) => toast.error(e.message),
  });

  if (items.length === 0) return <p className="text-center text-muted-foreground py-8 text-sm">Aucun livreur supprimé.</p>;

  const confirmItem = confirm.open && confirm.type === "agent" ? confirm : null;

  return (
    <>
      {items.map((a: any) => (
        <Card key={a.id} className="p-4">
          <div className="flex justify-between items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="font-medium text-sm truncate">{a.full_name}</div>
              <div className="text-xs text-muted-foreground truncate">{a.email}</div>
              <div className="text-[11px] text-muted-foreground">Supprimé: {new Date(a.deleted_at).toLocaleString("fr-FR")}</div>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <RestoreBtn onClick={() => restoreMut.mutate(a.id)} disabled={restoreMut.isPending} />
            <DeleteForeverBtn onClick={() => setConfirm({ open: true, type: "agent", id: a.id, name: a.full_name })} />
          </div>
        </Card>
      ))}

      <AlertDialog open={!!confirmItem} onOpenChange={(open) => !open && setConfirm({ open: false })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-status-cancelled">
              <AlertTriangle className="w-5 h-5" />
              Supprimer définitivement ?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est irréversible. Le compte de <strong>{confirmItem?.name}</strong> sera complètement supprimé et il ne pourra plus se connecter.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirm({ open: false })}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmItem && deleteMut.mutate(confirmItem.id)}
              disabled={deleteMut.isPending}
              className="bg-status-cancelled hover:bg-status-cancelled/90"
            >
              <Trash2 className="w-4 h-4 mr-1" /> Supprimer définitivement
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
