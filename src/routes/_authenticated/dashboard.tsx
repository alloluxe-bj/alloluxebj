import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { getDashboard } from "@/lib/dashboard.functions";
import { Card } from "@/components/ui/card";
import { fmtMoney } from "@/lib/config";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: DashboardPage,
});

const RANGES = [
  { v: "7", label: "7j" },
  { v: "30", label: "1m" },
  { v: "90", label: "3m" },
  { v: "180", label: "6m" },
  { v: "365", label: "12m" },
] as const;

function DashboardPage() {
  const [range, setRange] = useState<"7" | "30" | "90" | "180" | "365">("30");
  const fn = useServerFn(getDashboard);
  const { data } = useQuery({
    queryKey: ["dashboard", range],
    queryFn: () => fn({ data: { range } }),
  });

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Tableau de bord</h2>
        <p className="text-sm text-muted-foreground">Aperçu général de l'activité</p>
      </div>

      <Tabs value={range} onValueChange={(v) => setRange(v as typeof range)}>
        <TabsList className="grid grid-cols-5 w-full">
          {RANGES.map((r) => <TabsTrigger key={r.v} value={r.v}>{r.label}</TabsTrigger>)}
        </TabsList>
      </Tabs>

      <div className="grid grid-cols-2 gap-3">
        <Stat label="Total ventes" value={data?.total_sales ?? 0} />
        <Stat label="Ventes livrées" value={data?.delivered ?? 0} />
        <Stat label="Ventes annulées" value={data?.cancelled ?? 0} className="border-status-cancelled/20" />
        <Stat label="Bénéfice" value={fmtMoney(data?.profit ?? 0)} valueClass="text-profit" />
        <Stat label="Dépenses" value={fmtMoney(data?.expenses ?? 0)} valueClass="text-loss" />
        <Stat
          label="Économie"
          value={fmtMoney(data?.savings ?? 0)}
          valueClass={(data?.savings ?? 0) >= 0 ? "text-profit" : "text-loss"}
        />
      </div>
    </div>
  );
}

function Stat({ label, value, valueClass = "", className = "" }: {
  label: string; value: string | number; valueClass?: string; className?: string;
}) {
  return (
    <Card className={`p-4 ${className}`}>
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`mt-2 text-2xl font-bold ${valueClass}`}>{value}</div>
    </Card>
  );
}
