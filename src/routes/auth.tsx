import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";

export const Route = createFileRoute("/auth")({
  head: () => ({ meta: [{"title": "Connexion · AllôLuxe"}, {"name": "description", "content": "Connexion sécurisée à AllôLuxe."}, {"property": "og:title", "content": "Connexion · AllôLuxe"}, {"property": "og:description", "content": "Connexion sécurisée à AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  ssr: false,
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: "/app", replace: true });
    });
  }, [navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10 bg-gradient-to-br from-background to-secondary">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold tracking-tight text-primary">AllôLuxe</h1>
          <p className="text-muted-foreground text-sm mt-1">Gestion ventes & livraisons</p>
        </div>
        <Card className="p-6 rounded-2xl shadow-md">
          <Tabs defaultValue="signin">
            <TabsList className="grid grid-cols-2 w-full rounded-xl">
              <TabsTrigger value="signin" className="rounded-lg">Connexion</TabsTrigger>
              <TabsTrigger value="signup" className="rounded-lg">Inscription</TabsTrigger>
            </TabsList>
            <TabsContent value="signin">
              <SignInForm loading={loading} setLoading={setLoading} onDone={() => navigate({ to: "/app" })} />
            </TabsContent>
            <TabsContent value="signup">
              <SignUpForm loading={loading} setLoading={setLoading} />
            </TabsContent>
          </Tabs>
        </Card>
        <p className="text-xs text-muted-foreground text-center mt-4">
          Les nouveaux comptes doivent être approuvés par l'administrateur.
        </p>
      </div>
    </div>
  );
}

function SignInForm({ loading, setLoading, onDone }: { loading: boolean; setLoading: (b: boolean) => void; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"signin" | "forgot">("signin");
  if (mode === "forgot") {
    return (
      <form className="space-y-4 mt-4" onSubmit={async (e) => {
        e.preventDefault();
        setLoading(true);
        await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        setLoading(false);
        // Neutral message — never reveal whether the email exists
        toast.success("Si un compte existe, un email de réinitialisation vient d'être envoyé.");
        setMode("signin");
      }}>
        <p className="text-xs text-muted-foreground">Entrez votre email. Vous recevrez un lien pour définir un nouveau mot de passe.</p>
        <div className="space-y-2"><Label>Email</Label>
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <Button type="submit" className="w-full rounded-xl" disabled={loading}>{loading ? "..." : "Envoyer le lien"}</Button>
        <button type="button" onClick={() => setMode("signin")} className="text-xs text-primary hover:underline w-full text-center">
          ← Retour à la connexion
        </button>
      </form>
    );
  }
  return (
    <form className="space-y-4 mt-4" onSubmit={async (e) => {
      e.preventDefault();
      setLoading(true);
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) { toast.error(error.message); setLoading(false); return; }
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase.from("profiles").select("status").eq("id", user.id).maybeSingle();
        if (profile?.status === "pending") { await supabase.auth.signOut(); toast.error("Compte en attente d'approbation."); setLoading(false); return; }
        if (profile?.status === "rejected") { await supabase.auth.signOut(); toast.error("Compte rejeté."); setLoading(false); return; }
      }
      toast.success("Connexion réussie");
      onDone();
    }}>
      <div className="space-y-2"><Label>Email</Label>
        <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div className="space-y-2"><Label>Mot de passe</Label>
        <Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
      <Button type="submit" className="w-full rounded-xl" disabled={loading}>{loading ? "..." : "Se connecter"}</Button>
      <button type="button" onClick={() => setMode("forgot")} className="text-xs text-primary hover:underline w-full text-center">
        Mot de passe oublié ?
      </button>
    </form>
  );
}


function SignUpForm({ loading, setLoading }: { loading: boolean; setLoading: (b: boolean) => void }) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"delivery" | "assistant" | "supplier" | "supervisor">("delivery");
  return (
    <form className="space-y-4 mt-4" onSubmit={async (e) => {
      e.preventDefault();
      setLoading(true);
      const meta: any = { full_name: fullName };
      if (role === "assistant") meta.role = "assistant";
      else if (role === "supplier") meta.role = "supplier";
      else if (role === "supervisor") meta.role = "supervisor";
      const { error } = await supabase.auth.signUp({
        email, password,
        options: { data: meta, emailRedirectTo: window.location.origin },
      });
      setLoading(false);
      if (error) { toast.error(error.message); return; }
      if (email === "alloluxebj@gmail.com") {
        toast.success("Compte administrateur créé. Connectez-vous.");
      } else {
        toast.success("Inscription envoyée. En attente d'approbation par l'administrateur.");
      }
      await supabase.auth.signOut();
    }}>
      <div className="space-y-2"><Label>Nom complet</Label>
        <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
      <div className="space-y-2"><Label>Email</Label>
        <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div className="space-y-2"><Label>Mot de passe</Label>
        <Input type="password" minLength={6} required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
      <div className="space-y-2"><Label>Rôle</Label>
        <Select value={role} onValueChange={(v) => setRole(v as any)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="delivery">Livreur</SelectItem>
            <SelectItem value="assistant">Assistant</SelectItem>
            <SelectItem value="supplier">Fournisseur (boutique)</SelectItem>
            <SelectItem value="supervisor">Superviseur</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Button type="submit" className="w-full rounded-xl" disabled={loading}>{loading ? "..." : "Créer un compte"}</Button>
    </form>
  );
}
