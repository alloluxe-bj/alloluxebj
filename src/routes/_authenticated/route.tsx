import { createFileRoute, Link, Outlet, redirect, useRouter } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMe } from "@/lib/auth.functions";
import { activateScheduled } from "@/lib/sales.functions";
import {
  LayoutDashboard, ShoppingBag, Truck, Wallet, Users, History, LogOut, Trash2,
} from "lucide-react";
import { useEffect } from "react";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: AuthLayout,
});

function AuthLayout() {
  const router = useRouter();
  const qc = useQueryClient();
  const meFn = useServerFn(getMe);
  const activateFn = useServerFn(activateScheduled);

  const { data: me, isLoading } = useQuery({
    queryKey: ["me"],
    queryFn: () => meFn(),
  });

  const activate = useMutation({
    mutationFn: () => activateFn(),
    onSuccess: (r) => {
      if (r?.activated) qc.invalidateQueries();
    },
  });

  useEffect(() => {
    if (me?.isAdmin) activate.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.isAdmin]);

  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Chargement…</div>;
  }

  if (!me?.profile || me.profile.status !== "approved" || (me.profile as any).deleted_at) {
    const deleted = !!(me?.profile as any)?.deleted_at;
    return (
      <div className="min-h-screen flex items-center justify-center px-4 text-center">
        <div>
          <h2 className="text-xl font-semibold mb-2">
            {deleted ? "Compte supprimé" : "Compte en attente"}
          </h2>
          <p className="text-muted-foreground text-sm mb-4">
            {deleted
              ? "Votre compte a été supprimé par l'administrateur."
              : "Votre compte doit être approuvé par l'administrateur."}
          </p>
          <button
            className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm"
            onClick={async () => { await supabase.auth.signOut(); router.navigate({ to: "/auth" }); }}
          >
            Se déconnecter
          </button>
        </div>
      </div>
    );
  }

  const isAdmin = me.isAdmin;
  const navItems = isAdmin
    ? [
        { to: "/dashboard", label: "Tableau", icon: LayoutDashboard },
        { to: "/sales", label: "Ventes", icon: ShoppingBag },
        { to: "/deliveries", label: "Livr.", icon: Truck },
        { to: "/expenses", label: "Dépenses", icon: Wallet },
        { to: "/agents", label: "Agents", icon: Users },
        { to: "/trash", label: "Corbeille", icon: Trash2 },
      ]
    : [{ to: "/deliveries", label: "Livraisons", icon: Truck }];

  return (
    <div className="min-h-screen flex flex-col pb-20">
      <header className="sticky top-0 z-30 bg-card border-b">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-primary">AllôLuxe</h1>
            <p className="text-[11px] text-muted-foreground">
              {isAdmin ? "Administrateur" : "Livreur"} · {me.profile.full_name}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <Link to="/history" className="text-xs text-muted-foreground hover:text-foreground">
                <History className="w-5 h-5" />
              </Link>
            )}
            <button
              onClick={async () => { await supabase.auth.signOut(); router.navigate({ to: "/auth" }); }}
              className="text-muted-foreground hover:text-foreground"
              aria-label="Déconnexion"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-4">
        <Outlet />
      </main>

      <nav className="fixed bottom-0 left-0 right-0 bg-card border-t z-30">
        <div className="max-w-3xl mx-auto grid" style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0,1fr))` }}>
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="flex flex-col items-center gap-1 py-3 text-[11px] text-muted-foreground"
              activeProps={{ className: "flex flex-col items-center gap-1 py-3 text-[11px] text-primary font-medium" }}
            >
              <item.icon className="w-5 h-5" />
              {item.label}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}
