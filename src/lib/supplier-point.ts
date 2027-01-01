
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
    // La période dépend exclusivement de la date effective de l'opération.
    // created_at est conservé pour l'audit, mais ne détermine pas la période.
    if (start && deduction.date < start) return false;
    if (end && deduction.date > end) return false;

    return true;
  });
}

export function getSupplierPointTotals(report: SupplierPointReport) {
  const totalDelivered = report.delivered.reduce(
    (sum, row) => sum + Number(row.profit || 0),
    0,
  );

  const totalPickup = report.pickedUp.reduce(
    (sum, row) => sum + Number(row.profit || 0),
    0,
  );

  const totalDeliveredAmount = report.delivered.reduce(
    (sum, row) => sum + Number(row.amount || 0),
    0,
  );

  const totalPickupAmount = report.pickedUp.reduce(
    (sum, row) => sum + Number(row.amount || 0),
    0,
  );

  const deductions = filterSupplierDeductions(
    report.deductions ?? [],
    report.start,
    report.end,
  );

  // Les anciennes opérations sans catégorie restent classées dans "other".
  const creditPurchases = deductions.filter(
    (row) => (row.kind ?? "other") === "credit_purchase",
  );

  const driverPayments = deductions.filter(
    (row) => row.kind === "driver_payment",
  );

  const otherDeductions = deductions.filter(
    (row) => (row.kind ?? "other") === "other",
  );

  const sumAmounts = (rows: SupplierPointDeduction[]) =>
    rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);

  const creditPurchasesTotal = sumAmounts(creditPurchases);
  const driverPaymentsTotal = sumAmounts(driverPayments);
  const otherDeductionsTotal = sumAmounts(otherDeductions);

  const deductionsTotal =
    creditPurchasesTotal +
    driverPaymentsTotal +
    otherDeductionsTotal;

  // Montant brut du point fournisseur avant les déductions.
  const totalGlobal = totalDelivered + totalPickup;

  // Montant restant après toutes les déductions de la période.
  const remaining = totalGlobal - deductionsTotal;

  return {
    totalDelivered,
    totalPickup,
    totalDeliveredAmount,
    totalPickupAmount,
    totalGlobal,

    deductions,
    deductionsTotal,

    creditPurchases,
    creditPurchasesTotal,

    driverPayments,
    driverPaymentsTotal,

    otherDeductions,
    otherDeductionsTotal,

    remaining,
  };
}
