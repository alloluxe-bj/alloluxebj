import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMe } from "@/lib/auth.functions";
import { getTeamStats } from "@/lib/team.functions";
import { Card } from "@/components/ui/card";
import { fmtMoney } from "@/lib/config";
import { Trophy, Medal, Award } from "lucide-react";
import { cn } from "@/lib/utils";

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
  const members = data?.members ?? [];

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
            <Card key={m.id} className={cn("p-4 rounded-2xl border", i < 3 ? RANK_STYLES[i] : "")}>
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
            </Card>
          );
        })}
      </div>
    </div>
  );
}
