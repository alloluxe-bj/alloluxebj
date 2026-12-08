import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getHolidayPromo, setHolidayPromo } from "@/lib/promo.functions";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export function useHolidayPromo() {
  const read = useServerFn(getHolidayPromo);
  return useQuery({ queryKey: ["holiday-promo"], queryFn: () => read(), refetchInterval: 30000, staleTime: 10000 });
}

export function HolidayPromoToggle() {
  const { data, isPending } = useHolidayPromo();
  const write = useServerFn(setHolidayPromo);
  const qc = useQueryClient();
  const mutation = useMutation({
    mutationFn: (active: boolean) => write({ data: { active } }),
    onSuccess: (result) => {
      qc.setQueryData(["holiday-promo"], result);
      qc.invalidateQueries({ queryKey: ["holiday-promo"] });
      toast.success(result.active ? "Promo des fêtes activée" : "Prix habituels rétablis");
    },
    onError: () => toast.error("Impossible de modifier la promotion."),
  });
  return <div className="flex items-center gap-3 py-3">
    <Switch id="holiday-promo" checked={data?.active ?? false} disabled={isPending || mutation.isPending}
      onCheckedChange={(active) => mutation.mutate(active)} />
    <Label htmlFor="holiday-promo">🎄 Promo des fêtes {data?.active ? "activée" : "désactivée"}</Label>
  </div>;
}
