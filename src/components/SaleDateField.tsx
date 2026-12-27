import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useId } from "react";

export function SaleDateField({ value, onChange }: { value: string; onChange: (date: string) => void }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Date de vente (antidatage possible)</Label>
      <Input id={id} type="date" value={value} onChange={(event) => onChange(event.target.value)} />
      <p className="text-[11px] text-muted-foreground">
        Choisissez la date réelle de la vente, même passée. Sans date, la vente est datée d’aujourd’hui.
        Elle sera classée à la date choisie, indépendamment de sa date de saisie.
      </p>
    </div>
  );
}