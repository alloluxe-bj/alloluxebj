import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ImagePlus, X, Loader2 } from "lucide-react";
import { toast } from "sonner";

const BUCKET = "article-images";

/** Affiche une image d'article stockée (chemin privé) via une URL signée. */
export function ArticleImage({ path, className }: { path: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
      if (alive) setUrl(data?.signedUrl ?? null);
    })();
    return () => { alive = false; };
  }, [path]);
  if (!url) return <div className={`bg-muted rounded-lg animate-pulse ${className ?? "w-16 h-16"}`} />;
  return <img src={url} alt="Couleur de l'article" loading="lazy" className={className ?? "w-16 h-16 rounded-lg object-cover"} />;
}

export function ColorImageInput({
  value, onChange,
}: { value?: string | null; onChange: (path: string | null) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function handleFile(file: File) {
    if (!file.type.startsWith("image/")) { toast.error("Fichier image requis."); return; }
    if (file.size > 8 * 1024 * 1024) { toast.error("Image trop lourde (max 8 Mo)."); return; }
    setBusy(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) throw new Error("Session expirée.");
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().slice(0, 5);
      const path = `${uid}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
        contentType: file.type, upsert: false,
      });
      if (error) throw error;
      onChange(path);
    } catch (e: any) {
      toast.error(e.message || "Échec de l'envoi de la photo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <input
        ref={inputRef} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ""; }}
      />
      {value ? (
        <div className="relative">
          <ArticleImage path={value} className="w-14 h-14 rounded-lg object-cover border" />
          <button
            type="button" aria-label="Retirer la photo"
            className="absolute -top-1.5 -right-1.5 bg-destructive text-destructive-foreground rounded-full p-0.5"
            onClick={() => onChange(null)}
          ><X className="w-3 h-3" /></button>
        </div>
      ) : (
        <Button type="button" variant="outline" size="sm" className="rounded-xl"
          disabled={busy} onClick={() => inputRef.current?.click()}>
          {busy ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <ImagePlus className="w-4 h-4 mr-1" />}
          {busy ? "Envoi…" : "Photo couleur"}
        </Button>
      )}
    </div>
  );
}
