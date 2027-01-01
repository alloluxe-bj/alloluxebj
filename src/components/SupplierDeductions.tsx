
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Trash2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fmtMoney } from "@/lib/config";
import { filterSupplierDeductions } from "@/lib/supplier-point";
import type {
  SupplierPointDeduction,
  SupplierDeductionKind,
} from "@/lib/supplier-point";
import {
  createSupplierDeduction,
  listSupplierDeductions,
  softDeleteSupplierDeduction,
} from "@/lib/supplier-deductions.functions";

function getBeninDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Porto-Novo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function getKindLabel(kind?: SupplierDeductionKind) {
  switch (kind ?? "other") {
    case "credit_purchase":
      return "Article pris à crédit";
    case "driver_payment":
      return "Avance au livreur";
    default:
      return "Autre déduction";
  }
}

function getWhatsappNumber(phone?: string | null) {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  return digits.length === 8 ? `229${digits}` : digits;
}

export function SupplierDeductions({
  start,
  end,
}: {
  start: string;
  end: string;
}) {
  const [kind, setKind] = useState<SupplierDeductionKind>("credit_purchase");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [quantity, setQuantity] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(getBeninDate());

  const queryClient = useQueryClient();
  const listFn = useServerFn(listSupplierDeductions);
  const createFn = useServerFn(createSupplierDeduction);
  const deleteFn = useServerFn(softDeleteSupplierDeduction);

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["supplier-deductions"],
    queryFn: () => listFn(),
    staleTime: 30_000,
  });

  const periodItems = useMemo(
    () =>
      filterSupplierDeductions(
        items as SupplierPointDeduction[],
        start,
        end,
      ),
    [items, start, end],
  );

  const creditTotal = periodItems
    .filter((item) => (item.kind ?? "other") === "credit_purchase")
    .reduce((sum, item) => sum + Number(item.amount), 0);

  const driverTotal = periodItems
    .filter((item) => item.kind === "driver_payment")
    .reduce((sum, item) => sum + Number(item.amount), 0);

  const otherTotal = periodItems
    .filter((item) => (item.kind ?? "other") === "other")
    .reduce((sum, item) => sum + Number(item.amount), 0);

  const periodTotal = creditTotal + driverTotal + otherTotal;

  const resetForm = () => {
    setTitle("");
    setAmount("");
    setQuantity("");
    setDriverPhone("");
    setNote("");
    setDate(getBeninDate());
  };

  const create = useMutation({
    mutationFn: () =>
      createFn({
        data: {
          title: title.trim(),
          amount: Number(amount),
          date,
          kind,
          quantity:
            kind === "credit_purchase" ? Number(quantity) : null,
          driver_phone:
            kind === "driver_payment" ? driverPhone.trim() : null,
          note: note.trim() || null,
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["supplier-deductions"],
      });
      resetForm();
      toast.success("Prélèvement enregistré avec succès");
    },
    onError: (error: any) => {
      toast.error(error.message || "Impossible d'enregistrer l'opération");
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["supplier-deductions"],
      });
      toast.success("Opération retirée du point fournisseur");
    },
    onError: (error: any) => toast.error(error.message),
  });

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!title.trim()) {
      toast.error("Veuillez renseigner la désignation.");
      return;
    }

    if (!Number.isInteger(Number(amount)) || Number(amount) <= 0) {
      toast.error("Veuillez saisir un montant positif en FCFA.");
      return;
    }

    if (kind === "credit_purchase") {
      if (!Number.isInteger(Number(quantity)) || Number(quantity) <= 0) {
        toast.error("La quantité d'articles doit être supérieure à zéro.");
        return;
      }
    }

    if (kind === "driver_payment") {
      const digits = driverPhone.replace(/\D/g, "");
      if (digits.length < 8 || digits.length > 15) {
        toast.error("Veuillez saisir un numéro de livreur valide.");
        return;
      }
    }

    create.mutate();
  };

  return (
    <Card className="p-5 rounded-2xl">
      <div className="mb-4">
        <h3 className="font-semibold text-base">
          Prélèvements à déduire du point fournisseur
        </h3>
        <p className="text-xs text-muted-foreground mt-1">
          Enregistrez séparément les articles pris à crédit et les avances
          d'argent accordées aux livreurs. Seules les opérations dont la date
          effective appartient à la période sélectionnée sont comptabilisées.
        </p>
      </div>

      <form
        className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6"
        onSubmit={handleSubmit}
      >
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="supplier-deduction-kind">
            Type de prélèvement
          </Label>
          <select
            id="supplier-deduction-kind"
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            value={kind}
            onChange={(event) =>
              setKind(event.target.value as SupplierDeductionKind)
            }
          >
            <option value="credit_purchase">Article pris à crédit</option>
            <option value="driver_payment">Avance d'argent au livreur</option>
            <option value="other">Autre déduction</option>
          </select>
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="supplier-deduction-title">
            {kind === "credit_purchase"
              ? "Désignation de l'article"
              : kind === "driver_payment"
                ? "Motif de l'avance"
                : "Désignation"}
          </Label>
          <Input
            id="supplier-deduction-title"
            required
            maxLength={160}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={
              kind === "credit_purchase"
                ? "Ex. Pose TV 1m20, guéridon..."
                : kind === "driver_payment"
                  ? "Ex. Avance sur livraison..."
                  : "Préciser la déduction..."
            }
          />
        </div>

        {kind === "credit_purchase" && (
          <div className="space-y-1.5">
            <Label htmlFor="supplier-deduction-quantity">
              Quantité
            </Label>
            <Input
              id="supplier-deduction-quantity"
              type="number"
              min="1"
              step="1"
              required
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder="Ex. 2"
            />
          </div>
        )}

        {kind === "driver_payment" && (
          <div className="space-y-1.5">
            <Label htmlFor="supplier-deduction-driver-phone">
              Numéro du livreur
            </Label>
            <Input
              id="supplier-deduction-driver-phone"
              type="tel"
              required
              maxLength={30}
              value={driverPhone}
              onChange={(event) => setDriverPhone(event.target.value)}
              placeholder="Ex. 01XXXXXXXX"
            />
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="supplier-deduction-amount">
            Montant à déduire (FCFA)
          </Label>
          <Input
            id="supplier-deduction-amount"
            type="number"
            min="1"
            step="1"
            required
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="Ex. 18000"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="supplier-deduction-date">
            Date effective de l'opération
          </Label>
          <Input
            id="supplier-deduction-date"
            type="date"
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="supplier-deduction-note">
            Observation (facultatif)
          </Label>
          <textarea
            id="supplier-deduction-note"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Informations complémentaires..."
            className="flex min-h-[70px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        </div>

        <Button
          type="submit"
          className="rounded-xl sm:col-span-2"
          disabled={create.isPending}
        >
          <Plus className="w-4 h-4 mr-1" />
          {create.isPending ? "Enregistrement…" : "Enregistrer le prélèvement"}
        </Button>
      </form>

      <div className="space-y-3 mb-5">
        <h4 className="text-sm font-semibold">
          Récapitulatif des déductions sur la période
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="rounded-xl bg-muted/40 p-3">
            <p className="text-xs text-muted-foreground">
              Articles pris à crédit
            </p>
            <p className="font-bold text-loss">
              − {fmtMoney(creditTotal)}
            </p>
          </div>

          <div className="rounded-xl bg-muted/40 p-3">
            <p className="text-xs text-muted-foreground">
              Avances aux livreurs
            </p>
            <p className="font-bold text-loss">
              − {fmtMoney(driverTotal)}
            </p>
          </div>

          {otherTotal > 0 && (
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">
                Autres déductions
              </p>
              <p className="font-bold text-loss">
                − {fmtMoney(otherTotal)}
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border p-3">
          <p className="text-sm font-semibold">
            Total des prélèvements
          </p>
          <p className="font-bold text-loss">
            − {fmtMoney(periodTotal)}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <h4 className="text-sm font-semibold mb-2">
          Historique des opérations de la période
        </h4>

        {isLoading && (
          <p className="text-sm text-muted-foreground text-center py-3">
            Chargement des opérations…
          </p>
        )}

        {periodItems.map((item) => {
          const itemKind = item.kind ?? "other";
          const whatsappNumber = getWhatsappNumber(item.driver_phone);

          return (
            <div
              key={item.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-xl bg-muted/40 p-3"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-muted-foreground mb-1">
                  {getKindLabel(itemKind)}
                </div>

                <div className="text-sm font-medium break-words">
                  {item.title}
                </div>

                {itemKind === "credit_purchase" && item.quantity != null && (
                  <div className="text-xs text-muted-foreground mt-1">
                    Quantité : {item.quantity}
                  </div>
                )}

                {itemKind === "driver_payment" && item.driver_phone && (
                  <a
                    href={`https://wa.me/${whatsappNumber}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-primary hover:underline mt-1"
                  >
                    <MessageCircle className="w-3 h-3" />
                    {item.driver_phone}
                  </a>
                )}

                {item.note && (
                  <p className="text-xs text-muted-foreground mt-1 break-words">
                    {item.note}
                  </p>
                )}

                <div className="text-xs text-muted-foreground mt-1">
                  {new Date(`${item.date}T12:00:00`).toLocaleDateString(
                    "fr-FR",
                    { timeZone: "Africa/Porto-Novo" },
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold whitespace-nowrap">
                  − {fmtMoney(Number(item.amount))}
                </span>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-destructive hover:bg-destructive/10"
                  aria-label={`Supprimer ${item.title}`}
                  disabled={remove.isPending}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Voulez-vous vraiment retirer cette opération du point fournisseur ?",
                      )
                    ) {
                      remove.mutate(item.id);
                    }
                  }}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </div>
          );
        })}

        {!isLoading && periodItems.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-3">
            Aucune opération enregistrée sur cette période.
          </p>
        )}
      </div>
    </Card>
  );
}
