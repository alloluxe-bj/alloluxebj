import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { getMe } from "@/lib/auth.functions";
import { getTeamStats, getAssistantWeeklyHistory } from "@/lib/team.functions";
import { markPayoutPaid, getPayoutReceipt, listAssistants } from "@/lib/payouts.functions";
import { transferAccountData } from "@/lib/sales.functions";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fmtMoney } from "@/lib/config";
import { generatePayoutReceiptPdf } from "@/lib/receipt";
import { Trophy, Medal, Award, History, KeyRound, CheckCircle2, FileDown, ArrowRightLeft, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";


export const Route = createFileRoute("/_authenticated/team")({
  head: () => ({ meta: [{"title": "Équipe · AllôLuxe"}, {"name": "description", "content": "Suivi des membres et paiements de l’équipe AllôLuxe."}, {"property": "og:title", "content": "Équipe · AllôLuxe"}, {"property": "og:description", "content": "Suivi des membres et paiements de l’équipe AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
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
  const qc = useQueryClient();
  const fn = useServerFn(getTeamStats);
  const { data } = useQuery({ queryKey: ["team-stats"], queryFn: () => fn(), staleTime: 30_000 });
  const meFn = useServerFn(getMe);
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => meFn(), staleTime: 60_000 });
  const members = data?.members ?? [];
  const [openMember, setOpenMember] = useState<{ id: string; name: string } | null>(null);
  const [resettingId, setResettingId] = useState<string | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);

  const markPaidFn = useServerFn(markPayoutPaid);
  const receiptFn = useServerFn(getPayoutReceipt);

  const markPaid = useMutation({
    mutationFn: (v: { assistantId: string; weekStart: string }) => markPaidFn({ data: v }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["team-stats"] }); toast.success("Paiement enregistré — gain verrouillé."); },
    onError: (e: any) => toast.error(e.message),
  });

  async function downloadReceipt(assistantId: string, weekStart: string) {
    try {
      const r = await receiptFn({ data: { assistantId, weekStart } });
      generatePayoutReceiptPdf(r);
    } catch (e: any) { toast.error(e.message); }
  }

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
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">Équipe</h2>
          <p className="text-sm text-muted-foreground">Performance des assistants — semaine en cours</p>
        </div>
        {me?.isAdmin && (
          <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" className="rounded-lg">
                <ArrowRightLeft className="w-4 h-4 mr-1" /> Transférer compte
              </Button>
            </DialogTrigger>
            <TransferDialog onDone={() => { setTransferOpen(false); qc.invalidateQueries(); }} />
          </Dialog>
        )}
      </div>

      <Card className="p-5 rounded-2xl bg-gradient-to-br from-primary/10 to-card">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Gains net équipe (semaine)</div>
        <div className="mt-1 text-3xl font-bold text-primary">{fmtMoney(data?.week_total ?? 0)}</div>
        {data?.week_start && (
          <div className="text-[11px] text-muted-foreground mt-1">
            Du {new Date(data.week_start).toLocaleDateString("fr-FR")} au {new Date(data.week_end).toLocaleDateString("fr-FR")}
          </div>
        )}
      </Card>

      <div className="space-y-3">
        {members.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-8">Aucun assistant approuvé.</p>
        )}
        {members.map((m: any, i: number) => {
          const Icon = i < 3 ? RANK_ICONS[i] : null;
          return (
            <Card key={m.id} className={cn("p-4 rounded-2xl border transition-shadow",
              i < 3 ? RANK_STYLES[i] : "")}>
              <div className="flex items-center justify-between gap-3 cursor-pointer"
                onClick={() => setOpenMember({ id: m.id, name: m.full_name })}>
                <div className="flex items-center gap-3 min-w-0">
                  <div className="text-2xl">{i < 3 ? RANK_BADGE[i] : `#${i + 1}`}</div>
                  <div className="min-w-0">
                    <div className="font-semibold truncate flex items-center gap-2">
                      {m.full_name}
                      {Icon && <Icon className="w-4 h-4" />}
                      {m.paid && <Lock className="w-3.5 h-3.5 text-green-600" />}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">{m.email}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-lg font-bold text-profit">{fmtMoney(m.gain_net)}</div>
                  <div className="text-[11px] text-muted-foreground">{m.week_sales} vente(s)</div>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="bg-muted/50 rounded-lg p-2">
                  <div className="text-muted-foreground">Bénéfice généré</div>
                  <div className="font-semibold">{fmtMoney(m.week_profit)}</div>
                </div>
                <div className="bg-muted/50 rounded-lg p-2">
                  <div className="text-muted-foreground">Gain brut (40%)</div>
                  <div className="font-semibold">{fmtMoney(m.gain_brut)}</div>
                </div>
                <div className="bg-muted/50 rounded-lg p-2">
                  <div className="text-muted-foreground">Prélèvement pub</div>
                  <div className="font-semibold text-status-cancelled">- {fmtMoney(m.deduction)}</div>
                </div>
                <div className="bg-primary/10 rounded-lg p-2 border border-primary/30">
                  <div className="text-muted-foreground">Gain net</div>
                  <div className="font-bold text-profit">{fmtMoney(m.gain_net)}</div>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] text-primary inline-flex items-center gap-1 cursor-pointer"
                  onClick={() => setOpenMember({ id: m.id, name: m.full_name })}>
                  <History className="w-3 h-3" /> Historique
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {me?.isAdmin && !m.paid && (
                    <Button
                      size="sm" className="h-7 rounded-lg text-[11px]"
                      disabled={markPaid.isPending || m.gain_net <= 0}
                      onClick={() => {
                        if (confirm(`Confirmer paiement de ${fmtMoney(m.gain_net)} à ${m.full_name} ?`)) {
                          markPaid.mutate({ assistantId: m.id, weekStart: data!.week_start });
                        }
                      }}
                    >
                      <CheckCircle2 className="w-3 h-3 mr-1" /> Marquer comme payé
                    </Button>
                  )}
                  {m.paid && (
                    <Button size="sm" variant="outline" className="h-7 rounded-lg text-[11px]"
                      onClick={() => downloadReceipt(m.id, data!.week_start)}>
                      <FileDown className="w-3 h-3 mr-1" /> Reçu PDF
                    </Button>
                  )}
                  {me?.isAdmin && (
                    <Button
                      size="sm" variant="outline" className="h-7 rounded-lg text-[11px]"
                      disabled={resettingId === m.id}
                      onClick={() => sendReset(m.email, m.id)}
                    >
                      <KeyRound className="w-3 h-3 mr-1" />
                      {resettingId === m.id ? "..." : "Reset MDP"}
                    </Button>
                  )}
                </div>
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

function TransferDialog({ onDone }: { onDone: () => void }) {
  const listFn = useServerFn(listAssistants);
  const transferFn = useServerFn(transferAccountData);
  const { data: assistants = [] } = useQuery({ queryKey: ["assistants-all"], queryFn: () => listFn() });
  const [source, setSource] = useState("");
  const [target, setTarget] = useState("");

  const m = useMutation({
    mutationFn: () => transferFn({ data: { sourceId: source, targetId: target } }),
    onSuccess: (r: any) => { toast.success(`Transfert effectué (${r.sales_touched} vente(s) réassignée(s))`); onDone(); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>Transférer un compte</DialogTitle></DialogHeader>
      <div className="space-y-3 text-sm">
        <p className="text-xs text-muted-foreground">
          Réassigne <strong>toutes les données</strong> (ventes, points, historique, gains) du compte source vers le compte cible.
        </p>
        <div>
          <label className="text-xs font-medium mb-1 block">Compte source (ancien)</label>
          <Select value={source} onValueChange={setSource}>
            <SelectTrigger><SelectValue placeholder="Choisir un assistant" /></SelectTrigger>
            <SelectContent>
              {assistants.map((a: any) => <SelectItem key={a.id} value={a.id}>{a.full_name} — {a.email}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-xs font-medium mb-1 block">Compte cible (nouveau)</label>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger><SelectValue placeholder="Choisir un assistant" /></SelectTrigger>
            <SelectContent>
              {assistants.filter((a: any) => a.id !== source).map((a: any) =>
                <SelectItem key={a.id} value={a.id}>{a.full_name} — {a.email}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <Button
          className="w-full rounded-xl"
          disabled={!source || !target || m.isPending}
          onClick={() => {
            if (confirm("⚠️ Confirmer le transfert de toutes les données ? Cette action est irréversible.")) {
              m.mutate();
            }
          }}
        >
          {m.isPending ? "Transfert…" : "Transférer maintenant"}
        </Button>
      </div>
    </DialogContent>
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
