import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { getDashboard } from "@/lib/dashboard.functions";
import { exportLivredLast6Days } from "@/lib/export.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { fmtMoney, getArticleLabel } from "@/lib/config";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  ShoppingCart, CheckCircle2, XCircle, TrendingUp, TrendingDown, Wallet, PiggyBank,
  FileDown, Printer,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: DashboardPage,
});

const RANGES = [
  { v: "7", label: "7j" }, { v: "30", label: "1m" }, { v: "90", label: "3m" },
  { v: "180", label: "6m" }, { v: "365", label: "12m" },
] as const;

function DashboardPage() {
  const [range, setRange] = useState<"7" | "30" | "90" | "180" | "365">("30");
  const fn = useServerFn(getDashboard);
  const exportFn = useServerFn(exportLivredLast6Days);
  const { data } = useQuery({
    queryKey: ["dashboard", range],
    queryFn: () => fn({ data: { range } }),
  });

  const savings = data?.savings ?? 0;
  const savingsPositive = savings >= 0;

  async function downloadCsv() {
    try {
      const rows = await exportFn();
      if (!rows.length) { toast.info("Aucune vente livrée sur les 6 derniers jours."); return; }
      const header = ["Article", "Dimension", "Couleur", "Date", "Montant (FCFA)", "Profit (FCFA)"];
      const total = rows.reduce((a: number, r: any) => a + r.profit, 0);
      const lines = [
        header.join(","),
        ...rows.map((r: any) =>
          [getArticleLabel(r.article), r.dimension, r.color,
           new Date(r.date).toLocaleString("fr-FR"), r.amount, r.profit]
            .map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")),
        `"","","","TOTAL","",${total}`,
      ];
      const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `alloluxe-livres-${new Date().toISOString().slice(0,10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) { toast.error(e.message); }
  }

  async function printPdf() {
    try {
      const rows = await exportFn();
      if (!rows.length) { toast.info("Aucune vente livrée sur les 6 derniers jours."); return; }
      const total = rows.reduce((a: number, r: any) => a + r.profit, 0);
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>AllôLuxe — Ventes livrées (6 derniers jours)</title>
        <style>body{font-family:system-ui,sans-serif;padding:24px;color:#1A202C}
        h1{font-size:18px;margin:0 0 4px} p{color:#666;margin:0 0 16px;font-size:12px}
        table{width:100%;border-collapse:collapse;font-size:12px} th,td{border:1px solid #ddd;padding:6px 8px;text-align:left}
        th{background:#5A67D8;color:#fff} tfoot td{font-weight:bold;background:#f7fafc}</style></head>
        <body><h1>AllôLuxe — Ventes livrées</h1><p>Période: 6 derniers jours · Généré le ${new Date().toLocaleString("fr-FR")}</p>
        <table><thead><tr><th>Article</th><th>Dimension</th><th>Couleur</th><th>Date</th><th>Montant</th><th>Profit</th></tr></thead>
        <tbody>${rows.map((r: any) => `<tr><td>${getArticleLabel(r.article)}</td><td>${r.dimension}</td><td>${r.color}</td>
          <td>${new Date(r.date).toLocaleString("fr-FR")}</td><td>${fmtMoney(r.amount)}</td><td>${fmtMoney(r.profit)}</td></tr>`).join("")}</tbody>
        <tfoot><tr><td colspan="5" style="text-align:right">Total bénéfices</td><td>${fmtMoney(total)}</td></tr></tfoot></table>
        <script>window.onload=()=>{window.print()}</script></body></html>`;
      const w = window.open("", "_blank");
      if (!w) { toast.error("Bloqueur de popup détecté."); return; }
      w.document.write(html); w.document.close();
    } catch (e: any) { toast.error(e.message); }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight">Tableau de bord</h2>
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
        <h3 className="font-semibold mb-1">Export — ventes livrées (6 derniers jours)</h3>
        <p className="text-xs text-muted-foreground mb-4">Exclut les ventes supprimées, non livrées et le prix fournisseur.</p>
        <div className="flex gap-2 flex-wrap">
          <Button onClick={downloadCsv} variant="outline" className="rounded-xl">
            <FileDown className="w-4 h-4 mr-1" /> Excel/CSV
          </Button>
          <Button onClick={printPdf} className="rounded-xl">
            <Printer className="w-4 h-4 mr-1" /> PDF (impression)
          </Button>
        </div>
      </Card>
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
