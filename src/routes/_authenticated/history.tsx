import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listHistory } from "@/lib/history.functions";
import { Card } from "@/components/ui/card";

export const Route = createFileRoute("/_authenticated/history")({
  head: () => ({ meta: [{"title": "Historique · AllôLuxe"}, {"name": "description", "content": "Historique des opérations AllôLuxe."}, {"property": "og:title", "content": "Historique · AllôLuxe"}, {"property": "og:description", "content": "Historique des opérations AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: HistoryPage,
});

function HistoryPage() {
  const fn = useServerFn(listHistory);
  const { data: items = [] } = useQuery({ queryKey: ["history"], queryFn: () => fn() });
  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-bold">Historique</h2>
      <div className="space-y-2">
        {items.map((h: any) => (
          <Card key={h.id} className="p-3 text-sm">
            <div className="flex justify-between">
              <span className="font-medium">{h.entity_type} · {h.action}</span>
              <span className="text-xs text-muted-foreground">{new Date(h.created_at).toLocaleString("fr-FR")}</span>
            </div>
            {h.details && (
              <pre className="text-[11px] text-muted-foreground mt-1 whitespace-pre-wrap">{JSON.stringify(h.details, null, 0)}</pre>
            )}
          </Card>
        ))}
        {items.length === 0 && <p className="text-center text-muted-foreground py-8 text-sm">Aucun événement.</p>}
      </div>
    </div>
  );
}
