import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMe } from "@/lib/auth.functions";

export const Route = createFileRoute("/_authenticated/app")({
  component: Dispatcher,
});

function Dispatcher() {
  const meFn = useServerFn(getMe);
  const { data, isLoading } = useQuery({ queryKey: ["me"], queryFn: () => meFn() });
  if (isLoading) return <div className="text-center py-12 text-muted-foreground">…</div>;
  const to = data?.isAdmin ? "/dashboard"
    : data?.isAssistant ? "/assistant"
    : "/deliveries";
  return <Navigate to={to} replace />;
}
