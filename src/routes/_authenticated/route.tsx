import { createFileRoute, Link, Outlet, redirect, useRouter } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMe } from "@/lib/auth.functions";
import { activateScheduled } from "@/lib/sales.functions";
import { notify, requestNotificationPermission } from "@/lib/notify";
import { enablePush } from "@/lib/push-client";
import { GlobalCallProvider } from "@/components/GlobalCallProvider";
import { PresenceHeartbeat } from "@/components/Presence";
import {
  LayoutDashboard, ShoppingBag, Truck, Wallet, History, LogOut, Trash2,
  PiggyBank, UserCog, Trophy, Store, MessageCircle, Eye,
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
    onSuccess: (r) => { if (r?.activated) qc.invalidateQueries(); },
  });

  useEffect(() => {
    if (me?.isAdmin) activate.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.isAdmin]);

  // Ask once for browser notification permission + register Web Push.
  useEffect(() => {
    requestNotificationPermission();
    // Defer slightly to avoid blocking initial paint
    const t = setTimeout(() => { enablePush().catch(() => {}); }, 1500);
    return () => clearTimeout(t);
  }, []);

  // Realtime: notify the right user on sale insert / delivery.
  useEffect(() => {
    if (!me?.profile) return;
    const channel = supabase
      .channel("sales-changes")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "sales" }, (payload) => {
        const row: any = payload.new;
        if (!row) return;
        if (me.isDelivery && row.status === "en_cours") {
          if (row.assigned_to === me.userId) {
            notify({ kind: "assigned", title: "🚚 Livraison assignée", body: "Une livraison vous est assignée." });
            qc.invalidateQueries({ queryKey: ["deliveries"] });
          } else if (row.is_unassigned) {
            notify({ kind: "available", title: "📦 Livraison disponible", body: "Premier livreur, premier servi." });
            qc.invalidateQueries({ queryKey: ["deliveries"] });
          }
        }
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "sales" }, (payload) => {
        const row: any = payload.new;
        const old: any = payload.old;
        if (!row) return;
        if (me.isAdmin && row.status === "livre" && old?.status !== "livre") {
          notify({ kind: "completed", title: "✅ Livraison effectuée", body: "Une livraison vient d'être confirmée." });
          qc.invalidateQueries();
        }
        if (me.isDelivery) {
          // Newly assigned to me?
          if (row.assigned_to === me.userId && old?.assigned_to !== me.userId) {
            notify({ kind: "assigned", title: "🚚 Livraison assignée", body: "Une livraison vous est assignée." });
          }
          qc.invalidateQueries({ queryKey: ["deliveries"] });
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [me?.userId, me?.isAdmin, me?.isDelivery, qc, me?.profile]);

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
          >Se déconnecter</button>
        </div>
      </div>
    );
  }

  const isAdmin = me.isAdmin;
  const isAssistant = me.isAssistant;
  const isSupplier = (me as any).isSupplier;
  const isSupervisor = (me as any).isSupervisor;
  const navItems = isAdmin
    ? [
        { to: "/dashboard", label: "Tableau", icon: LayoutDashboard },
        { to: "/sales", label: "Ventes", icon: ShoppingBag },
        { to: "/deliveries", label: "Livr.", icon: Truck },
        { to: "/messages", label: "Msg", icon: MessageCircle },
        { to: "/admin-messages", label: "Espion", icon: Eye },
        { to: "/pickups", label: "Retraits", icon: Store },
        { to: "/expenses", label: "Dép.", icon: Wallet },
        { to: "/other-income", label: "Entrées", icon: PiggyBank },
        { to: "/agents", label: "Agents", icon: UserCog },
        { to: "/team", label: "Équipe", icon: Trophy },
        { to: "/trash", label: "Corb.", icon: Trash2 },
      ]
    : isAssistant
    ? [
        { to: "/assistant", label: "Tableau", icon: LayoutDashboard },
        { to: "/sales", label: "Ventes", icon: ShoppingBag },
        { to: "/team", label: "Équipe", icon: Trophy },
        { to: "/messages", label: "Msg", icon: MessageCircle },
      ]
    : isSupervisor
    ? [
        // Superviseur : suivi opérationnel uniquement (aucune donnée financière)
        { to: "/sales", label: "Ventes", icon: ShoppingBag },
        { to: "/deliveries", label: "Livr.", icon: Truck },
        { to: "/pickups", label: "Retraits", icon: Store },
        { to: "/trash", label: "Corb.", icon: Trash2 },
        { to: "/messages", label: "Msg", icon: MessageCircle },
      ]
    : isSupplier
    ? [
        { to: "/pickups", label: "Retraits", icon: Store },
        { to: "/messages", label: "Msg", icon: MessageCircle },
      ]
    : [
        { to: "/deliveries", label: "Livraisons", icon: Truck },
        { to: "/messages", label: "Msg", icon: MessageCircle },
      ];

  const roleLabel = isAdmin ? "Administrateur"
    : isAssistant ? "Assistant"
    : isSupervisor ? "Superviseur"
    : isSupplier ? "Fournisseur"
    : "Livreur";

  return (
    <div className="min-h-screen flex flex-col pb-24 bg-gradient-to-b from-background to-secondary/30">
      <header className="sticky top-0 z-30 bg-card/95 backdrop-blur border-b shadow-sm">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-primary">AllôLuxe</h1>
            <p className="text-[11px] text-muted-foreground">
              {roleLabel} · {me.profile.full_name}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {isAdmin && (
              <Link to="/history" className="text-muted-foreground hover:text-foreground" aria-label="Historique">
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

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-5">
        <Outlet />
      </main>

      <GlobalCallProvider userId={me?.userId} />
      <PresenceHeartbeat userId={me?.userId} />


      <nav className="fixed bottom-0 left-0 right-0 bg-card/95 backdrop-blur border-t z-30 shadow-[0_-2px_8px_rgba(0,0,0,0.06)]">
        <div className="max-w-3xl mx-auto grid"
          style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0,1fr))` }}>
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="flex flex-col items-center gap-1 py-3 text-[10px] text-muted-foreground"
              activeProps={{ className: "flex flex-col items-center gap-1 py-3 text-[10px] text-primary font-semibold" }}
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
