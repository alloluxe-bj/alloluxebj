import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { getMe } from "@/lib/auth.functions";
import { getAssistantDashboard } from "@/lib/sales.functions";
import { getAssistantWeeklyChart } from "@/lib/team.functions";
import { Card } from "@/components/ui/card";
import { fmtMoney } from "@/lib/config";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ShoppingCart, CheckCircle2, XCircle, Wallet, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Area, AreaChart, ResponsiveContainer, Tooltip as ReTooltip, XAxis, YAxis, CartesianGrid,
} from "recharts";

export const Route = createFileRoute("/_authenticated/assistant")({
  head: () => ({ meta: [{"title": "Bilan assistant · AllôLuxe"}, {"name": "description", "content": "Suivi personnel des ventes et gains AllôLuxe."}, {"property": "og:title", "content": "Bilan assistant · AllôLuxe"}, {"property": "og:description", "content": "Suivi personnel des ventes et gains AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: AssistantDashboard,
});

const RANGES = [
  { v: "7", label: "7j" }, { v: "30", label: "1m" }, { v: "90", label: "3m" },
  { v: "180", label: "6m" }, { v: "365", label: "12m" },
] as const;

function AssistantDashboard() {
  const [range, setRange] = useState<"7" | "30" | "90" | "180" | "365">("30");
  const meFn = useServerFn(getMe);
  const dashFn = useServerFn(getAssistantDashboard);
  const chartFn = useServerFn(getAssistantWeeklyChart);
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => meFn() });
  const { data } = useQuery({
    queryKey: ["assistant-dashboard", range],
    queryFn: () => dashFn({ data: { range } }),
    enabled: !!me?.isAssistant,
  });
  const { data: chart } = useQuery({
    queryKey: ["assistant-week-chart"], queryFn: () => chartFn(),
    enabled: !!me?.isAssistant, staleTime: 60_000,
  });

  if (me && !me.isAssistant) return <Navigate to="/app" replace />;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold">Mon tableau</h2>
        <p className="text-sm text-muted-foreground">Suivi personnel — assistant</p>
      </div>

      <Tabs value={range} onValueChange={(v) => setRange(v as typeof range)}>
        <TabsList className="bg-muted/60 p-1 rounded-full flex w-fit gap-1 h-auto">
          {RANGES.map((r) => (
            <TabsTrigger key={r.v} value={r.v}
              className="rounded-full px-4 py-1.5 text-sm font-medium text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm">
              {r.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Stat icon={ShoppingCart} label="Total ventes" value={data?.total ?? 0} cls="bg-primary/10 text-primary" />
        <Stat icon={CheckCircle2} label="Livrées" value={data?.delivered ?? 0} cls="bg-status-delivered/10 text-status-delivered" />
        <Stat icon={XCircle} label="Annulées" value={data?.cancelled ?? 0} cls="bg-status-cancelled/10 text-status-cancelled" />
        <Stat icon={TrendingUp} label="Gain total" value={fmtMoney(data?.gains_total ?? 0)} cls="bg-profit/10 text-profit" valueCls="text-profit" />
        <Stat icon={Wallet} label="Net hebdomadaire (− 8 000)"
          value={fmtMoney(data?.weekly_total ?? 0)}
          cls={(data?.weekly_total ?? 0) >= 0 ? "bg-profit/10 text-profit" : "bg-loss/10 text-loss"}
          valueCls={(data?.weekly_total ?? 0) >= 0 ? "text-profit" : "text-loss"} />
      </div>

      <Card className="p-5 rounded-2xl">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold">📊 Mes gains — 7 derniers jours</h3>
          <span className="text-sm font-bold text-profit">{fmtMoney(chart?.week_gains ?? 0)}</span>
        </div>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chart?.days ?? []}>
              <defs>
                <linearGradient id="gAGain" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--profit)" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="var(--profit)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
              <XAxis dataKey="label" fontSize={11} />
              <YAxis fontSize={11} width={50} tickFormatter={(v) => `${Math.round(v/1000)}k`} />
              <ReTooltip formatter={(v: any) => fmtMoney(Number(v))} />
              <Area type="monotone" dataKey="gains" stroke="var(--profit)" fill="url(#gAGain)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-muted-foreground mt-2 text-center">
          👉 Plus tu vends cher, plus tu gagnes
        </p>
      </Card>
    </div>
  );
}

function Stat({ icon: Icon, label, value, cls, valueCls = "" }: {
  icon: any; label: string; value: string | number; cls: string; valueCls?: string;
}) {
  return (
    <Card className="rounded-2xl p-5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all">
      <div className={cn("inline-flex items-center justify-center w-10 h-10 rounded-xl mb-3", cls)}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={cn("mt-1 text-2xl font-bold tracking-tight", valueCls)}>{value}</div>
    </Card>
  );
}
