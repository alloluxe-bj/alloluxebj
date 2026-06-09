import { useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ISSUE_REASONS, ISSUE_REASON_LABELS, type IssueReason } from "@/lib/config";

export function IssueReportDialog({
  open, onOpenChange, onSubmit, submitting,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSubmit: (payload: {
    reason: IssueReason;
    price_announced?: number;
    price_client?: number;
    price_final?: number;
  }) => void;
  submitting?: boolean;
}) {
  const [reason, setReason] = useState<IssueReason | "">("");
  const [pa, setPa] = useState("");
  const [pc, setPc] = useState("");
  const [pf, setPf] = useState("");

  const needPrices = reason === "price_disagreement";
  const valid =
    !!reason &&
    (!needPrices || (Number(pa) > 0 && Number(pc) > 0 && Number(pf) > 0));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl">
        <DialogHeader>
          <DialogTitle>Signaler un problème</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Motif</Label>
            <Select value={reason} onValueChange={(v) => setReason(v as IssueReason)}>
              <SelectTrigger><SelectValue placeholder="Sélectionner un motif" /></SelectTrigger>
              <SelectContent>
                {ISSUE_REASONS.map((r) => (
                  <SelectItem key={r} value={r}>{ISSUE_REASON_LABELS[r]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {needPrices && (
            <div className="space-y-2">
              <div className="space-y-1.5">
                <Label>Prix annoncé par moi (FCFA)</Label>
                <Input type="number" inputMode="numeric" value={pa} onChange={(e) => setPa(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Prix proposé par le client (FCFA)</Label>
                <Input type="number" inputMode="numeric" value={pc} onChange={(e) => setPc(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Prix final souhaité par moi (FCFA)</Label>
                <Input type="number" inputMode="numeric" value={pf} onChange={(e) => setPf(e.target.value)} />
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button
            disabled={!valid || submitting}
            onClick={() => onSubmit({
              reason: reason as IssueReason,
              price_announced: needPrices ? Number(pa) : undefined,
              price_client: needPrices ? Number(pc) : undefined,
              price_final: needPrices ? Number(pf) : undefined,
            })}
          >Envoyer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
