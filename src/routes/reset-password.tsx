import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [{"title": "Nouveau mot de passe · AllôLuxe"}, {"name": "description", "content": "Réinitialisation de votre mot de passe AllôLuxe."}, {"property": "og:title", "content": "Nouveau mot de passe · AllôLuxe"}, {"property": "og:description", "content": "Réinitialisation de votre mot de passe AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  ssr: false,
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Supabase places recovery tokens in the URL hash; the client auto-processes them.
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") setReady(true);
    });
    // Fallback: if session already exists (link just clicked), allow reset
    supabase.auth.getSession().then(({ data }) => { if (data.session) setReady(true); });
    return () => sub.subscription.unsubscribe();
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10 bg-gradient-to-br from-background to-secondary">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold tracking-tight text-primary">AllôLuxe</h1>
          <p className="text-muted-foreground text-sm mt-1">Réinitialisation du mot de passe</p>
        </div>
        <Card className="p-6 rounded-2xl shadow-md">
          {!ready ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              Vérification du lien… S'il est expiré, demandez un nouveau lien depuis la page de connexion.
            </p>
          ) : (
            <form className="space-y-4" onSubmit={async (e) => {
              e.preventDefault();
              if (password.length < 6) { toast.error("Minimum 6 caractères."); return; }
              if (password !== confirm) { toast.error("Les mots de passe ne correspondent pas."); return; }
              setLoading(true);
              const { error } = await supabase.auth.updateUser({ password });
              setLoading(false);
              if (error) { toast.error(error.message); return; }
              toast.success("Mot de passe mis à jour");
              await supabase.auth.signOut();
              navigate({ to: "/auth", replace: true });
            }}>
              <div className="space-y-2">
                <Label>Nouveau mot de passe</Label>
                <Input type="password" minLength={6} required value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Confirmer le mot de passe</Label>
                <Input type="password" minLength={6} required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              </div>
              <Button type="submit" className="w-full rounded-xl" disabled={loading}>
                {loading ? "..." : "Mettre à jour"}
              </Button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
