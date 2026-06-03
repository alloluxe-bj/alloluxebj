import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listPendingAgents, decideAgent, softDeleteAgent } from "@/lib/auth.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Check, X, Trash2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/agents")({
  component: AgentsPage,
});

function AgentsPage() {
  const listFn = useServerFn(listPendingAgents);
  const decideFn = useServerFn(decideAgent);
  const deleteFn = useServerFn(softDeleteAgent);
  const qc = useQueryClient();
  const { data: agents = [] } = useQuery({ queryKey: ["agents"], queryFn: () => listFn() });

  const m = useMutation({
    mutationFn: (vars: { userId: string; decision: "approve" | "reject" }) => decideFn({ data: vars }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries();
      toast.success(vars.decision === "approve" ? "Agent approuvé" : "Agent rejeté");
    },
    onError: (e: any) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: (userId: string) => deleteFn({ data: { userId } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Agent déplacé vers la corbeille"); },
    onError: (e: any) => toast.error(e.message),
  });

  const pending = agents.filter((a: any) => a.status === "pending");
  const others = agents.filter((a: any) => a.status !== "pending");

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold">Agents de livraison</h2>
        <p className="text-sm text-muted-foreground">{pending.length} en attente</p>
      </div>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold uppercase text-muted-foreground">En attente</h3>
        {pending.map((a: any) => (
          <Card key={a.id} className="p-4">
            <div className="font-semibold">{a.full_name}</div>
            <div className="text-sm text-muted-foreground">{a.email}</div>
            <div className="flex gap-2 mt-3">
              <Button size="sm" className="flex-1 bg-status-delivered hover:bg-status-delivered/90"
                onClick={() => m.mutate({ userId: a.id, decision: "approve" })} disabled={m.isPending}>
                <Check className="w-4 h-4 mr-1" /> Approuver
              </Button>
              <Button size="sm" variant="destructive" className="flex-1"
                onClick={() => m.mutate({ userId: a.id, decision: "reject" })} disabled={m.isPending}>
                <X className="w-4 h-4 mr-1" /> Rejeter
              </Button>
            </div>
          </Card>
        ))}
        {pending.length === 0 && <p className="text-sm text-muted-foreground">Aucune demande en attente.</p>}
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold uppercase text-muted-foreground">Autres comptes</h3>
        {others.map((a: any) => (
          <Card key={a.id} className="p-3 flex justify-between items-center gap-2">
            <div className="min-w-0 flex-1">
              <div className="font-medium text-sm truncate">{a.full_name}</div>
              <div className="text-xs text-muted-foreground truncate">{a.email}</div>
            </div>
            <span className={`text-[11px] px-2 py-0.5 rounded-full shrink-0 ${
              a.status === "approved" ? "bg-status-delivered/20 text-status-delivered" : "bg-status-cancelled/20 text-status-cancelled"
            }`}>{a.status}</span>
            <Button
              variant="ghost" size="sm"
              className="text-destructive hover:bg-destructive/10 h-8 px-2 shrink-0"
              onClick={() => { if (confirm("Supprimer ce livreur ? Il ne pourra plus se connecter.")) del.mutate(a.id); }}
              disabled={del.isPending}
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          </Card>
        ))}
      </section>
    </div>
  );
}
