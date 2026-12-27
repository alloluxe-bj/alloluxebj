/** Calendar validation without allowing Date to silently roll invalid days forward. */
export function isValidSaleDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function getSaleBusinessDate(sale: { sale_date?: string | null; created_at?: string | null }): string {
  return sale.sale_date || sale.created_at?.slice(0, 10) || "";
}