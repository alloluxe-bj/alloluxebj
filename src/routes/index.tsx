import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{"title": "AllôLuxe"}, {"name": "description", "content": "Gestion des ventes et livraisons AllôLuxe."}, {"property": "og:title", "content": "AllôLuxe"}, {"property": "og:description", "content": "Gestion des ventes et livraisons AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/auth" });
    throw redirect({ to: "/app" });
  },
  component: () => null,
});
