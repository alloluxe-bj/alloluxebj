import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMe } from "@/lib/auth.functions";

export const Route = createFileRoute("/_authenticated/app")({
  head: () => ({ meta: [{"title": "Espace professionnel · AllôLuxe"}, {"name": "description", "content": "Votre espace professionnel AllôLuxe."}, {"property": "og:title", "content": "Espace professionnel · AllôLuxe"}, {"property": "og:description", "content": "Votre espace professionnel AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: Dispatcher,
});

function Dispatcher() {
  const meFn = useServerFn(getMe);
  const { data, isLoading, isFetching } = useQuery({ queryKey: ["me"], queryFn: () => meFn() });
  // Block UI completely until role is known — prevents flashing the wrong dashboard.
  if (isLoading || isFetching || !data) {
    return <div className="min-h-[60vh] flex items-center justify-center text-muted-foreground">Chargement…</div>;
  }
  const to = data.isAdmin ? "/dashboard"
    : data.isAssistant ? "/assistant"
    : (data as any).isSupplier ? "/pickups"
    : "/deliveries";
  return <Navigate to={to} replace />;
}
