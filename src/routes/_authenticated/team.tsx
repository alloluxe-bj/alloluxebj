import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { getMe } from "@/lib/auth.functions";
import { getTeamStats, getAssistantWeeklyHistory } from "@/lib/team.functions";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fmtMoney } from "@/lib/config";
import { Trophy, Medal, Award, History, KeyRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";


export const Route = createFileRoute("/_authenticated/team")({
  beforeLoad: async () => {
    try {
      const me = await getMe();
      if (!me?.isAdmin && !me?.isAssistant) {
        throw redirect({ to: me?.isSupplier ? "/pickups" : "/deliveries" });
      }
    } catch (e: any) {
      if (e?.isRedirect || e?.options) throw e;
      throw redirect({ to: "/app" });
    }
  },
  component: TeamPage,
});

const RANK_ICONS = [Trophy, Medal, Award];
const RANK_STYLES = [
  "bg-yellow-500/10 text-yellow-600 border-yellow-500/30",
  "bg-gray-400/10 text-gray-500 border-gray-400/30",
  "bg-orange-500/10 text-orange-600 border-orange-500/30",
];
const RANK_BADGE = ["🥇", "🥈", "🥉"];

function TeamPage() {
  const fn = useServerFn(getTeamStats);
  const { data } = useQuery({ queryKey: ["team-stats"], queryFn: () => fn(), staleTime: 30_000 });
  const meFn = useServerFn(getMe);
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => meFn(), staleTime: 60_000 });
  const members = data?.members ?? [];
  const [openMember, setOpenMember] = useState<{ id: string; name: string } | null>(null);
  const [resettingId, setResettingId] = useState<string | null>(null);

  async function sendReset(email: string, id: string) {
    if (!email) { toast.error("Email introuvable."); return; }
    setResettingId(id);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setResettingId(null);
    if (error) toast.error(error.message);
    else toast.success("Lien de réinitialisation envoyé à " + email);
  }


  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold">Équipe</h2>
        <p className="text-sm text-muted-foreground">Performance des assistants — 7 derniers jours</p>
      </div>

      <Card className="p-5 rounded-2xl bg-gradient-to-br from-primary/10 to-card">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Gains équipe (semaine)</div>
        <div className="mt-1 text-3xl font-bold text-primary">{fmtMoney(data?.week_total ?? 0)}</div>
      </Card>

      <div className="space-y-3">
        {members.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-8">Aucun assistant approuvé.</p>
        )}
        {members.map((m: any, i: number) => {
          const Icon = i < 3 ? RANK_ICONS[i] : null;
          return (
            <Card key={m.id} className={cn("p-4 rounded-2xl border cursor-pointer hover:shadow-md transition-shadow",
              i < 3 ? RANK_STYLES[i] : "")}
              onClick={() => setOpenMember({ id: m.id, name: m.full_name })}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="text-2xl">{i < 3 ? RANK_BADGE[i] : `#${i + 1}`}</div>
                  <div className="min-w-0">
                    <div className="font-semibold truncate flex items-center gap-2">
                      {m.full_name}
                      {Icon && <Icon className="w-4 h-4" />}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">{m.email}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-lg font-bold text-profit">{fmtMoney(m.week_gains)}</div>
                  <div className="text-[11px] text-muted-foreground">{m.week_sales} vente(s)</div>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="bg-muted/50 rounded-lg p-2">
                  <div className="text-muted-foreground">CA semaine</div>
                  <div className="font-semibold">{fmtMoney(m.week_amount)}</div>
                </div>
                <div className="bg-muted/50 rounded-lg p-2">
                  <div className="text-muted-foreground">Total ventes livrées</div>
                  <div className="font-semibold">{m.total_sales}</div>
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-[11px] text-primary inline-flex items-center gap-1">
                  <History className="w-3 h-3" /> Voir l'historique hebdomadaire
                </span>
                {me?.isAdmin && (
                  <Button
                    size="sm" variant="outline" className="h-7 rounded-lg text-[11px]"
                    disabled={resettingId === m.id}
                    onClick={(e) => { e.stopPropagation(); sendReset(m.email, m.id); }}
                  >
                    <KeyRound className="w-3 h-3 mr-1" />
                    {resettingId === m.id ? "..." : "Réinitialiser mot de passe"}
                  </Button>
                )}
              </div>

            </Card>
          );
        })}
      </div>

      {openMember && (
        <MemberHistoryDialog
          memberId={openMember.id}
          memberName={openMember.name}
          onClose={() => setOpenMember(null)}
        />
      )}
    </div>
  );
}

function MemberHistoryDialog({ memberId, memberName, onClose }: {
  memberId: string; memberName: string; onClose: () => void;
}) {
  const fn = useServerFn(getAssistantWeeklyHistory);
  const { data, isLoading } = useQuery({
    queryKey: ["assistant-history", memberId],
    queryFn: () => fn({ data: { assistantId: memberId, weeks: 12 } }),
  });
  const weeks = data?.weeks ?? [];
  const total = weeks.reduce((a: number, w: any) => a + Number(w.gains), 0);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="w-5 h-5" /> Historique — {memberName}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Card className="p-3 rounded-xl bg-primary/5">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Gains totaux ({weeks.length} semaine{weeks.length > 1 ? "s" : ""})</div>
            <div className="text-xl font-bold text-profit">{fmtMoney(total)}</div>
          </Card>
          {isLoading && <p className="text-sm text-muted-foreground text-center py-6">Chargement…</p>}
          {!isLoading && weeks.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-6">Aucun historique disponible.</p>
          )}
          {weeks.map((w: any, i: number) => (
            <Card key={w.start} className={cn("p-3 rounded-xl border", i === 0 ? "border-primary/40 bg-primary/5" : "")}>
              <div className="flex items-start justify-between gap-2">
                <div className="text-xs">
                  <div className="font-semibold">📅 Du {new Date(w.start).toLocaleDateString("fr-FR")}</div>
                  <div className="text-muted-foreground">Au {new Date(w.end).toLocaleDateString("fr-FR")}</div>
                  <div className="text-[10px] text-muted-foreground mt-1">{w.count} vente(s) · CA {fmtMoney(w.amount)}</div>
                </div>
                <div className="text-right">
                  <div className="text-base font-bold text-profit">{fmtMoney(w.gains)}</div>
                  {i === 0 && <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/15 text-primary">Cette semaine</span>}
                </div>
              </div>
            </Card>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
