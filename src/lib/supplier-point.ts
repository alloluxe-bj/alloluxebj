export type SupplierPointSale = {
  article: string;
  dimension: string;
  color: string;
  date: string;
  client_phone: string;
  amount: number;
  profit: number;
};

export type SupplierDeductionKind =
  | "credit_purchase"
  | "driver_payment"
  | "other";

export type SupplierPointDeduction = {
  id: string;
  title: string;
  amount: number;
  date: string;
  kind?: SupplierDeductionKind;
  quantity?: number | null;
  driver_phone?: string | null;
  note?: string | null;
  created_at?: string;
};

export type SupplierPointReport = {
  start?: string;
  end?: string;
  delivered: SupplierPointSale[];
  pickedUp: SupplierPointSale[];
  deductions?: SupplierPointDeduction[];
};

export function filterSupplierDeductions(
  deductions: SupplierPointDeduction[],
  start?: string,
  end?: string,
): SupplierPointDeduction[] {
  return deductions.filter((deduction) => {
    // La période dépend de la date effective de l'opération,
    // et non de sa date de création.
    if (start && deduction.date < start) return false;
    if (end && deduction.date > end) return false;

    return true;
  });
}

export function getSupplierPointTotals(report: SupplierPointReport) {
  const totalDelivered = report.delivered.reduce(
    (sum, row) => sum + row.profit,
    0,
  );

  const totalPickup = report.pickedUp.reduce(
    (sum, row) => sum + row.profit,
    0,
  );

  const totalDeliveredAmount = report.delivered.reduce(
    (sum, row) => sum + row.amount,
    0,
  );

  const totalPickupAmount = report.pickedUp.reduce(
    (sum, row) => sum + row.amount,
    0,
  );

  const deductions = filterSupplierDeductions(
    report.deductions ?? [],
    report.start,
    report.end,
  );

  const deductionsTotal = deductions.reduce(
    (sum, row) => sum + Number(row.amount),
    0,
  );

  const totalGlobal = totalDelivered + totalPickup;

  return {
    totalDelivered,
    totalPickup,
    totalDeliveredAmount,
    totalPickupAmount,
    totalGlobal,
    deductions,
    deductionsTotal,
    remaining: totalGlobal - deductionsTotal,
  };
}
