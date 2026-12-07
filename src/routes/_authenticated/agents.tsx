import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  listPendingAgents, decideAgent, softDeleteAgent, listAssistants,
} from "@/lib/auth.functions";
import { getAssistantsOverview } from "@/lib/dashboard.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Check, X, Trash2 } from "lucide-react";
import { fmtMoney } from "@/lib/config";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/agents")({
  head: () => ({ meta: [{"title": "Gestion des agents · AllôLuxe"}, {"name": "description", "content": "Gestion des agents de l’équipe AllôLuxe."}, {"property": "og:title", "content": "Gestion des agents · AllôLuxe"}, {"property": "og:description", "content": "Gestion des agents de l’équipe AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: AgentsPage,
});

function AgentsPage() {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold">Équipe</h2>
        <p className="text-sm text-muted-foreground">Gestion des livreurs et assistants</p>
      </div>
      <Tabs defaultValue="livreurs">
        <TabsList className="grid grid-cols-2 w-full rounded-xl">
          <TabsTrigger value="livreurs" className="rounded-lg">Livreurs</TabsTrigger>
          <TabsTrigger value="assistants" className="rounded-lg">Assistants</TabsTrigger>
        </TabsList>
        <TabsContent value="livreurs" className="mt-4 space-y-3"><LivreurSection /></TabsContent>
        <TabsContent value="assistants" className="mt-4 space-y-3"><AssistantSection /></TabsContent>
      </Tabs>
    </div>
  );
}

function LivreurSection() {
  const listFn = useServerFn(listPendingAgents);
  const decideFn = useServerFn(decideAgent);
  const deleteFn = useServerFn(softDeleteAgent);
  const qc = useQueryClient();
  const { data: agents = [] } = useQuery({ queryKey: ["agents"], queryFn: () => listFn() });

  const m = useMutation({
    mutationFn: (vars: { userId: string; decision: "approve" | "reject"; role?: "delivery" | "supplier" | "supervisor" }) =>
      decideFn({ data: vars }),
    onSuccess: (_d, vars) => { qc.invalidateQueries(); toast.success(vars.decision === "approve" ? "Approuvé" : "Rejeté"); },
    onError: (e: any) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: (userId: string) => deleteFn({ data: { userId } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Déplacé vers la corbeille"); },
    onError: (e: any) => toast.error(e.message),
  });

  const pending = agents.filter((a: any) => a.status === "pending");
  const others = agents.filter((a: any) => a.status !== "pending");

  return (
    <>
      <section className="space-y-3">
        <h3 className="text-sm font-semibold uppercase text-muted-foreground">En attente</h3>
        {pending.map((a: any) => (
          <Card key={a.id} className="p-4 rounded-2xl">
            <div className="font-semibold">{a.full_name}</div>
            <div className="text-sm text-muted-foreground">{a.email}</div>
            <div className="grid grid-cols-2 gap-2 mt-3">
              <Button size="sm" className="bg-status-delivered hover:bg-status-delivered/90 rounded-xl"
                onClick={() => m.mutate({ userId: a.id, decision: "approve", role: "delivery" })} disabled={m.isPending}>
                <Check className="w-4 h-4 mr-1" /> Livreur
              </Button>
              <Button size="sm" className="bg-primary hover:bg-primary/90 rounded-xl"
                onClick={() => m.mutate({ userId: a.id, decision: "approve", role: "supplier" })} disabled={m.isPending}>
                <Check className="w-4 h-4 mr-1" /> Fournisseur
              </Button>
              <Button size="sm" variant="secondary" className="col-span-2 rounded-xl"
                onClick={() => m.mutate({ userId: a.id, decision: "approve", role: "supervisor" })} disabled={m.isPending}>
                <Check className="w-4 h-4 mr-1" /> Superviseur
              </Button>
              <Button size="sm" variant="destructive" className="col-span-2 rounded-xl"
                onClick={() => m.mutate({ userId: a.id, decision: "reject" })} disabled={m.isPending}>
                <X className="w-4 h-4 mr-1" /> Rejeter
              </Button>
            </div>
          </Card>
        ))}
        {pending.length === 0 && <p className="text-sm text-muted-foreground">Aucune demande.</p>}
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold uppercase text-muted-foreground">Comptes</h3>
        {others.map((a: any) => (
          <Card key={a.id} className="p-3 rounded-2xl flex justify-between items-center gap-2">
            <div className="min-w-0 flex-1">
              <div className="font-medium text-sm truncate">{a.full_name}</div>
              <div className="text-xs text-muted-foreground truncate">{a.email}</div>
            </div>
            <span className={`text-[11px] px-2 py-0.5 rounded-full shrink-0 ${
              a.status === "approved" ? "bg-status-delivered/20 text-status-delivered" : "bg-status-cancelled/20 text-status-cancelled"
            }`}>{a.status}</span>
            <Button variant="ghost" size="sm"
              className="text-destructive hover:bg-destructive/10 h-8 px-2 shrink-0"
              onClick={() => { if (confirm("Déplacer ce livreur vers la corbeille ?")) del.mutate(a.id); }}
              disabled={del.isPending}>
              <Trash2 className="w-4 h-4" />
            </Button>
          </Card>
        ))}
      </section>
    </>
  );
}

function AssistantSection() {
  const listFn = useServerFn(listAssistants);
  const overviewFn = useServerFn(getAssistantsOverview);
  const decideFn = useServerFn(decideAgent);
  const deleteFn = useServerFn(softDeleteAgent);
  const qc = useQueryClient();
  const { data: assistants = [] } = useQuery({ queryKey: ["assistants"], queryFn: () => listFn() });
  const { data: overview = [] } = useQuery({ queryKey: ["assistants-overview"], queryFn: () => overviewFn() });

  const m = useMutation({
    mutationFn: (vars: { userId: string; decision: "approve" | "reject" }) => decideFn({ data: vars }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Statut mis à jour"); },
    onError: (e: any) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: (userId: string) => deleteFn({ data: { userId } }),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Assistant déplacé vers la corbeille"); },
    onError: (e: any) => toast.error(e.message),
  });

  const pending = assistants.filter((a: any) => a.status === "pending");
  const approved = assistants.filter((a: any) => a.status === "approved");
  const ovById: Record<string, any> = Object.fromEntries((overview as any[]).map((o) => [o.id, o]));

  return (
    <>
      <section className="space-y-3">
        <h3 className="text-sm font-semibold uppercase text-muted-foreground">En attente</h3>
        {pending.map((a: any) => (
          <Card key={a.id} className="p-4 rounded-2xl">
            <div className="font-semibold">{a.full_name}</div>
            <div className="text-sm text-muted-foreground">{a.email}</div>
            <div className="flex gap-2 mt-3">
              <Button size="sm" className="flex-1 bg-status-delivered hover:bg-status-delivered/90 rounded-xl"
                onClick={() => m.mutate({ userId: a.id, decision: "approve" })}>
                <Check className="w-4 h-4 mr-1" /> Approuver
              </Button>
              <Button size="sm" variant="destructive" className="flex-1 rounded-xl"
                onClick={() => m.mutate({ userId: a.id, decision: "reject" })}>
                <X className="w-4 h-4 mr-1" /> Rejeter
              </Button>
            </div>
          </Card>
        ))}
        {pending.length === 0 && <p className="text-sm text-muted-foreground">Aucune demande.</p>}
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold uppercase text-muted-foreground">Assistants approuvés</h3>
        {approved.map((a: any) => {
          const o = ovById[a.id];
          return (
            <Card key={a.id} className="p-4 rounded-2xl">
              <div className="flex justify-between items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-sm truncate">{a.full_name}</div>
                  <div className="text-xs text-muted-foreground truncate">{a.email}</div>
                  {o && (
                    <div className="text-xs mt-2 space-x-3">
                      <span>Ventes: <b>{o.total}</b></span>
                      <span>Livrées: <b className="text-status-delivered">{o.delivered}</b></span>
                      <span>Annulées: <b className="text-status-cancelled">{o.cancelled}</b></span>
                    </div>
                  )}
                  {o && (
                    <div className="text-xs mt-1 space-x-3">
                      <span>Gain: <b className="text-primary">{fmtMoney(o.gains)}</b></span>
                      <span>Profit pour AllôLuxe: <b className="text-profit">{fmtMoney(o.profit)}</b></span>
                    </div>
                  )}
                </div>
                <Button variant="ghost" size="sm"
                  className="text-destructive hover:bg-destructive/10 h-8 px-2 shrink-0"
                  onClick={() => { if (confirm("Déplacer cet assistant vers la corbeille ?")) del.mutate(a.id); }}>
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </Card>
          );
        })}
        {approved.length === 0 && <p className="text-sm text-muted-foreground">Aucun assistant approuvé.</p>}
      </section>
    </>
  );
}
