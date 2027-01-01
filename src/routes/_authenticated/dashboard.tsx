
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { getDashboard } from "@/lib/dashboard.functions";
import { getMe } from "@/lib/auth.functions";
import { getAdminWeeklyChart } from "@/lib/team.functions";
import { exportWeeklyReport, exportPeriodReport } from "@/lib/export.functions";
import { generateWeeklyReportPdf, generatePeriodReportPdf } from "@/lib/receipt";

import { HolidayPromoToggle } from "@/components/HolidayPromo";
import { SupplierDeductions } from "@/components/SupplierDeductions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { fmtMoney, getArticleLabel } from "@/lib/config";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  ShoppingCart, CheckCircle2, XCircle, TrendingUp, TrendingDown, Wallet, PiggyBank,
  FileDown, FileText, Trophy, Store,
} from "lucide-react";
import { toast } from "sonner";
import {
  Area, AreaChart, ResponsiveContainer, Tooltip as ReTooltip, XAxis, YAxis, CartesianGrid,
} from "recharts";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{"title": "Tableau de bord · AllôLuxe"}, {"name": "description", "content": "Suivi des ventes, finances et promotion des fêtes AllôLuxe."}, {"property": "og:title", "content": "Tableau de bord · AllôLuxe"}, {"property": "og:description", "content": "Suivi des ventes, finances et promotion des fêtes AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  // V5 — admin-only, zero flash for assistants/livreurs.
  beforeLoad: async () => {
    try {
      const me = await getMe();
      if (!me?.isAdmin) {
        throw redirect({
          to: me?.isAssistant ? "/assistant" : "/deliveries",
        });
      }
    } catch (e: any) {
      // Re-throw redirects; any other error → fall back to /app dispatcher
      if (e?.isRedirect || e?.options) throw e;
      throw redirect({ to: "/app" });
    }
  },
  component: DashboardPage,
});


const RANGES = [
  { v: "7", label: "7j" }, { v: "30", label: "1m" }, { v: "90", label: "3m" },
  { v: "180", label: "6m" }, { v: "365", label: "12m" },
] as const;

function DashboardPage() {
  const [range, setRange] = useState<"7" | "30" | "90" | "180" | "365">("30");
  const fn = useServerFn(getDashboard);
  const exportFn = useServerFn(exportWeeklyReport);
  const exportPeriodFn = useServerFn(exportPeriodReport);
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const [periodStart, setPeriodStart] = useState<string>(monthAgo);
  const [periodEnd, setPeriodEnd] = useState<string>(today);
  const [periodBusy, setPeriodBusy] = useState(false);

  async function downloadPeriodPdf() {
    if (!periodStart || !periodEnd) { toast.error("Sélectionnez une période."); return; }
    if (periodStart > periodEnd) { toast.error("Date de début après la date de fin."); return; }
    setPeriodBusy(true);
    try {
      const report = await exportPeriodFn({ data: { start: periodStart, end: periodEnd } });
      if (!report.delivered.length && !report.pickedUp.length && !report.deductions.length) {
        toast.info("Aucune donnée sur la période sélectionnée."); return;
      }
      await generatePeriodReportPdf(report);

    } catch (e: any) { toast.error(e.message); }
    finally { setPeriodBusy(false); }
  }

  const { data } = useQuery({
    queryKey: ["dashboard", range],
    queryFn: () => fn({ data: { range } }),
    staleTime: 30_000,
  });
  const chartFn = useServerFn(getAdminWeeklyChart);
  const { data: chart } = useQuery({
    queryKey: ["admin-week-chart"], queryFn: () => chartFn(), staleTime: 60_000,
  });

  const savings = data?.savings ?? 0;
  const savingsPositive = savings >= 0;

  async function downloadCsv() {
    try {
      const report = await exportFn();
      if (!report.delivered.length && !report.pickedUp.length) {
        toast.info("Aucune donnée sur les 7 derniers jours."); return;
      }
      const lines: string[] = [];
      lines.push("=== VENTES LIVRÉES (7 derniers jours) ===");
      lines.push(["Article", "Dimension", "Couleur", "Date", "Montant (FCFA)", "Profit (FCFA)"].join(","));
      const totalDelivered = report.delivered.reduce((a: number, r: any) => a + r.profit, 0);
      for (const r of report.delivered) {
        lines.push([getArticleLabel(r.article), r.dimension, r.color,
          new Date(r.date).toLocaleString("fr-FR"), r.amount, r.profit]
          .map((x) => `"${String(x).replace(/"/g, '""')}"`).join(","));
      }
      lines.push(`"","","","TOTAL livrées","",${totalDelivered}`);
      lines.push("");
      lines.push("=== VENTES RETIRÉES (7 derniers jours) ===");
      lines.push(["Article", "Dimension", "Couleur", "Date", "Montant (FCFA)", "Profit (FCFA)"].join(","));
      const totalPickup = report.pickedUp.reduce((a: number, r: any) => a + r.profit, 0);
      for (const r of report.pickedUp) {
        lines.push([getArticleLabel(r.article), r.dimension, r.color,
          new Date(r.date).toLocaleString("fr-FR"), r.amount, r.profit]
          .map((x) => `"${String(x).replace(/"/g, '""')}"`).join(","));
      }
      lines.push(`"","","","TOTAL retirées","",${totalPickup}`);
      lines.push(`"","","","TOTAL GLOBAL","",${totalDelivered + totalPickup}`);
      const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `AlloLuxe_Point_${new Date().toISOString().slice(0,10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) { toast.error(e.message); }
  }

  async function downloadPdf() {
    try {
      const report = await exportFn();
      if (!report.delivered.length && !report.pickedUp.length && !report.deductions.length) {
        toast.info("Aucune donnée sur les 7 derniers jours."); return;
      }
      await generateWeeklyReportPdf(report);
    } catch (e: any) { toast.error(e.message); }
  }


  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight">Tableau de bord</h2>
        <HolidayPromoToggle />
        <p className="text-sm text-muted-foreground">Aperçu général de l'activité</p>
      </div>

      <Tabs value={range} onValueChange={(v) => setRange(v as typeof range)}>
        <TabsList className="bg-muted/60 p-1 rounded-full flex w-fit gap-1 h-auto">
          {RANGES.map((r) => (
            <TabsTrigger key={r.v} value={r.v}
              className="rounded-full px-4 py-1.5 text-sm font-medium text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm hover:text-foreground transition-all">
              {r.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard icon={ShoppingCart} label="Total ventes" value={data?.total_sales ?? 0}
          iconClass="bg-primary/10 text-primary" />
        <StatCard icon={CheckCircle2} label="Ventes livrées" value={data?.delivered ?? 0}
          iconClass="bg-status-delivered/10 text-status-delivered" />
        <StatCard icon={Store} label="Points ventes retirées" value={data?.picked_up ?? 0}
          iconClass="bg-status-scheduled/10 text-status-scheduled" />
        <StatCard icon={XCircle} label="Ventes annulées" value={data?.cancelled ?? 0}
          iconClass="bg-status-cancelled/10 text-status-cancelled" />
        <StatCard icon={TrendingUp} label="Bénéfice total" value={fmtMoney(data?.profit ?? 0)}
          iconClass="bg-profit/10 text-profit"
          gradient="bg-gradient-to-br from-card to-profit/5" valueClass="text-profit" />
        <StatCard icon={PiggyBank} label="Autres entrées" value={fmtMoney(data?.other_income ?? 0)}
          iconClass="bg-primary/10 text-primary" />
        <StatCard icon={TrendingDown} label="Total dépenses" value={fmtMoney(data?.expenses ?? 0)}
          iconClass="bg-loss/10 text-loss"
          gradient="bg-gradient-to-br from-card to-loss/5" valueClass="text-loss" />
        <StatCard icon={Wallet} label="Économie restante" value={fmtMoney(savings)}
          iconClass={savingsPositive ? "bg-profit/10 text-profit" : "bg-loss/10 text-loss"}
          gradient={savingsPositive ? "bg-gradient-to-br from-card to-profit/5" : "bg-gradient-to-br from-card to-loss/5"}
          valueClass={savingsPositive ? "text-profit" : "text-loss"} />
      </div>

      <Card className="p-5 rounded-2xl">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold">📈 Bénéfices — 7 derniers jours</h3>
          <span className="text-sm font-bold text-profit">{fmtMoney(chart?.week_total ?? 0)}</span>
        </div>
        <div className="h-48">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chart?.days ?? []}>
              <defs>
                <linearGradient id="gProfit" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--profit)" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="var(--profit)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
              <XAxis dataKey="label" fontSize={11} />
              <YAxis fontSize={11} width={50} tickFormatter={(v) => `${Math.round(v/1000)}k`} />
              <ReTooltip formatter={(v: any) => fmtMoney(Number(v))} labelClassName="text-xs" />
              <Area type="monotone" dataKey="profit" stroke="var(--profit)" fill="url(#gProfit)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card className="p-5 rounded-2xl">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold flex items-center gap-2"><Trophy className="w-4 h-4 text-yellow-500" /> Top 3 assistants (semaine)</h3>
          <Link to="/team" className="text-xs text-primary hover:underline">Voir équipe →</Link>
        </div>
        {(chart?.top ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune vente livrée cette semaine.</p>
        ) : (
          <div className="space-y-2">
            {(chart?.top ?? []).map((t: any, i: number) => (
              <div key={t.id} className="flex items-center justify-between p-2 rounded-lg bg-muted/40">
                <div className="flex items-center gap-2">
                  <span className="text-xl">{["🥇", "🥈", "🥉"][i]}</span>
                  <span className="font-medium text-sm">{t.full_name}</span>
                  <span className="text-xs text-muted-foreground">· {t.ventes} vente(s)</span>
                </div>
                <span className="font-bold text-profit text-sm">{fmtMoney(t.gains)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-5 rounded-2xl">
        <h3 className="font-semibold mb-1">Export — ventes livrées (6 derniers jours)</h3>
        <p className="text-xs text-muted-foreground mb-4">Exclut les ventes supprimées, non livrées et le prix fournisseur.</p>
        <div className="flex gap-2 flex-wrap">
          <Button onClick={downloadCsv} variant="outline" className="rounded-xl">
            <FileDown className="w-4 h-4 mr-1" /> Excel/CSV
          </Button>
          <Button onClick={downloadPdf} className="rounded-xl">
            <FileText className="w-4 h-4 mr-1" /> Télécharger PDF
          </Button>
        </div>
      </Card>

      <Card className="p-5 rounded-2xl">
        <h3 className="font-semibold mb-1">📅 Export — période personnalisée</h3>
        <p className="text-xs text-muted-foreground mb-4">Basé sur la date de vente (sale_date). Ventes livrées + retirées + gains équipe.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div>
            <label className="text-xs text-muted-foreground">Date de début</label>
            <input type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground">Date de fin</label>
            <input type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm" />
          </div>
        </div>
        <Button onClick={downloadPeriodPdf} disabled={periodBusy} className="rounded-xl">
          <FileText className="w-4 h-4 mr-1" /> {periodBusy ? "Génération…" : "Générer PDF"}
        </Button>
      </Card>

      <SupplierDeductions start={periodStart} end={periodEnd} />

    </div>
  );
}

function StatCard({ icon: Icon, label, value, valueClass = "", iconClass = "", gradient = "" }: {
  icon: React.ComponentType<{ className?: string }>;
  label: string; value: string | number;
  valueClass?: string; iconClass?: string; gradient?: string;
}) {
  return (
    <Card className={cn(
      "relative overflow-hidden rounded-2xl p-5 border border-border/40 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-300",
      gradient,
    )}>
      <div className={cn("inline-flex items-center justify-center w-10 h-10 rounded-xl mb-3", iconClass)}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={cn("mt-1 text-2xl font-bold tracking-tight", valueClass)}>{value}</div>
    </Card>
  );
}
