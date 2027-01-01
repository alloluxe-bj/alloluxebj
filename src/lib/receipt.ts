
// Client-side professional receipt PDF generator via jsPDF.
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  fmtMoney,
  getArticleLabel,
  SHOP_NAME,
  SHOP_PHONE,
  SHOP_ADDRESS,
  waLink,
} from "./config";
import { getSupplierPointTotals } from "./supplier-point";
import type {
  SupplierPointReport,
  SupplierPointSale,
  SupplierPointDeduction,
} from "./supplier-point";

export type ReceiptItem = {
  article: string;
  dimension: string;
  tv_model?: string | null;
  color?: string | null;
  quantity?: number | null;
  amount: number;
};

export type ReceiptData = {
  id: string;
  sale_number?: string | null;
  created_at: string;
  client_phone: string;
  items: ReceiptItem[];
  total: number;
  walk_in?: boolean;
};

function itemLine(it: ReceiptItem): string {
  const parts = [getArticleLabel(it.article)];
  if (it.dimension) parts.push(it.dimension);
  if (it.tv_model) parts.push(it.tv_model);
  if (it.color) parts.push(it.color);
  return parts.join(" · ");
}

export function generateReceiptPdf(r: ReceiptData) {
  const doc = new jsPDF({ unit: "mm", format: "a5" });
  const pageW = doc.internal.pageSize.getWidth();

  // Header
  doc.setFontSize(22);
  doc.setTextColor(40, 60, 130);
  doc.setFont("helvetica", "bold");
  doc.text(SHOP_NAME, pageW / 2, 18, { align: "center" });

  doc.setFontSize(9);
  doc.setTextColor(90, 90, 90);
  doc.setFont("helvetica", "normal");
  doc.text(`Tél: ${SHOP_PHONE}`, pageW / 2, 24, { align: "center" });
  doc.text(SHOP_ADDRESS, pageW / 2, 29, { align: "center" });

  doc.setDrawColor(40, 60, 130);
  doc.setLineWidth(0.5);
  doc.line(15, 33, pageW - 15, 33);

  // Meta
  const date = new Date(r.created_at).toLocaleString("fr-FR");
  doc.setFontSize(10);
  doc.setTextColor(30, 30, 30);
  doc.text(
    `N° Vente / Reçu : ${r.sale_number || r.id.slice(0, 8).toUpperCase()}`,
    15,
    41,
  );
  doc.text(date, pageW - 15, 41, { align: "right" });
  doc.text(`Client: ${r.client_phone}`, 15, 47);
  if (r.walk_in) doc.text("Retrait boutique", pageW - 15, 47, { align: "right" });

  // Items table
  autoTable(doc, {
    startY: 53,
    head: [["Article", "Qté", "Montant"]],
    body: r.items.map((it) => [
      itemLine(it),
      String(it.quantity ?? 1),
      fmtMoney(it.amount),
    ]),
    foot: [["", "Total", fmtMoney(r.total)]],
    headStyles: {
      fillColor: [40, 60, 130],
      textColor: 255,
      fontStyle: "bold",
      fontSize: 10,
    },
    footStyles: {
      fillColor: [240, 240, 250],
      textColor: 30,
      fontStyle: "bold",
      fontSize: 11,
    },
    bodyStyles: { fontSize: 9, overflow: "linebreak", cellWidth: "wrap" },
    columnStyles: {
      0: { cellWidth: "auto" },
      1: { halign: "center", cellWidth: 14 },
      2: { halign: "right", cellWidth: 30 },
    },
    margin: { left: 15, right: 15 },
    tableWidth: "auto",
  });

  const finalY = (doc as any).lastAutoTable?.finalY ?? 100;

  // "PAYÉ" stamp
  doc.saveGraphicsState();
  doc.setTextColor(220, 38, 38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(36);
  (doc as any).setGState(new (doc as any).GState({ opacity: 0.25 }));
  doc.text("PAYÉ", pageW - 35, finalY + 25, {
    angle: -20,
    align: "center",
  });
  (doc as any).setGState(new (doc as any).GState({ opacity: 1 }));
  doc.restoreGraphicsState();

  // Signature line
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(60, 60, 60);
  doc.setDrawColor(120, 120, 120);
  doc.line(15, finalY + 30, 70, finalY + 30);
  doc.text("Le gérant — AllôLuxe", 15, finalY + 35);

  // Footer
  doc.setFontSize(9);
  doc.setTextColor(120, 120, 120);
  doc.setFont("helvetica", "italic");
  doc.text(
    "Merci pour votre confiance — AllôLuxe",
    pageW / 2,
    finalY + 48,
    { align: "center" },
  );

  const filename = `Facture_AlloLuxe_${r.id.slice(0, 8).toUpperCase()}.pdf`;
  doc.save(filename);
}

// Export 6-day report as PDF.
export function generateReportPdf(
  rows: Array<{
    article: string;
    dimension: string;
    color: string;
    date: string;
    amount: number;
    profit: number;
  }>,
  totalProfit: number,
) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFontSize(18);
  doc.setTextColor(40, 60, 130);
  doc.setFont("helvetica", "bold");
  doc.text(
    "AllôLuxe — Point des 6 derniers jours",
    pageW / 2,
    18,
    { align: "center" },
  );

  doc.setFontSize(10);
  doc.setTextColor(110, 110, 110);
  doc.setFont("helvetica", "normal");
  doc.text(
    `Généré le ${new Date().toLocaleString("fr-FR")}`,
    pageW / 2,
    25,
    { align: "center" },
  );

  autoTable(doc, {
    startY: 32,
    head: [["Article", "Dimension", "Couleur", "Date", "Montant", "Profit"]],
    body: rows.map((r) => [
      getArticleLabel(r.article),
      r.dimension,
      r.color,
      new Date(r.date).toLocaleString("fr-FR"),
      fmtMoney(r.amount),
      fmtMoney(r.profit),
    ]),
    foot: [["", "", "", "", "Total bénéfices", fmtMoney(totalProfit)]],
    headStyles: {
      fillColor: [40, 60, 130],
      textColor: 255,
      fontStyle: "bold",
    },
    footStyles: {
      fillColor: [240, 240, 250],
      textColor: 30,
      fontStyle: "bold",
    },
    bodyStyles: { fontSize: 9, overflow: "linebreak", cellWidth: "wrap" },
    columnStyles: {
      0: { cellWidth: 32 },
      1: { cellWidth: 38 },
      2: { cellWidth: 24 },
      3: { cellWidth: 36 },
      4: { halign: "right", cellWidth: 28 },
      5: { halign: "right", cellWidth: 28 },
    },
    margin: { left: 12, right: 12 },
    tableWidth: "auto",
  });

  const today = new Date().toISOString().slice(0, 10);
  doc.save(`AlloLuxe_Point_${today}.pdf`);
}

// Supplier point PDFs.
function ensurePdfSpace(doc: jsPDF, y: number, needed: number): number {
  if (y + needed > doc.internal.pageSize.getHeight() - 15) {
    doc.addPage();
    return 20;
  }
  return y;
}

function formatPointDate(date: string): string {
  if (!date) return "—";
  return new Date(`${date.slice(0, 10)}T12:00:00Z`).toLocaleDateString("fr-FR");
}

function addSupplierSalesTable(
  doc: jsPDF,
  rows: SupplierPointSale[],
  startY: number,
  totalProfit: number,
  totalAmount: number,
): number {
  autoTable(doc, {
    startY,
    head: [[
      "Article",
      "Dimension",
      "Couleur",
      "Date",
      "Client WhatsApp",
      "Montant",
      "Profit",
    ]],
    body: rows.map((r) => [
      getArticleLabel(r.article),
      r.dimension,
      r.color,
      formatPointDate(r.date),
      r.client_phone || "—",
      fmtMoney(r.amount),
      fmtMoney(r.profit),
    ]),
    foot: [[
      "",
      "",
      "",
      "",
      "Total",
      fmtMoney(totalAmount),
      fmtMoney(totalProfit),
    ]],
    headStyles: {
      fillColor: [40, 60, 130],
      textColor: 255,
      fontStyle: "bold",
      fontSize: 8,
    },
    footStyles: {
      fillColor: [240, 240, 250],
      textColor: 30,
      fontStyle: "bold",
      fontSize: 8,
    },
    bodyStyles: { fontSize: 8, overflow: "linebreak", cellWidth: "wrap" },
    columnStyles: {
      0: { cellWidth: 30 },
      1: { cellWidth: 33 },
      2: { cellWidth: 18 },
      3: { cellWidth: 20 },
      4: { cellWidth: 28, textColor: [37, 99, 235] },
      5: { halign: "right", cellWidth: 25 },
      6: { halign: "right", cellWidth: 25 },
    },
    margin: { left: 12, right: 12 },
    tableWidth: "auto",
    didDrawCell: (data) => {
      if (data.section !== "body" || data.column.index !== 4) return;

      const row = rows[data.row.index];
      const phone = row?.client_phone?.trim();

      if (!row || !phone || phone === "—") return;

      doc.link(
        data.cell.x,
        data.cell.y,
        data.cell.width,
        data.cell.height,
        { url: waLink(phone) },
      );
    },
  });

  return ((doc as any).lastAutoTable?.finalY ?? startY) + 8;
}

// Tableau commun pour les opérations de déduction.
function addDeductionTable(
  doc: jsPDF,
  rows: SupplierPointDeduction[],
  startY: number,
  category: "credit_purchase" | "driver_payment" | "other",
): number {
  if (!rows.length) return startY;

  let head: string[];
  let body: (string | number)[][];
  let columnStyles: Record<number, Record<string, unknown>>;
  let phoneColumnIndex = -1;

  if (category === "credit_purchase") {
    head = ["Date", "Désignation de l'article", "Qté", "Observation", "Montant"];

    body = rows.map((row) => [
      formatPointDate(row.date),
      row.title || "—",
      row.quantity != null ? String(row.quantity) : "—",
      row.note || "—",
      `- ${fmtMoney(Number(row.amount || 0))}`,
    ]);

    columnStyles = {
      0: { cellWidth: 25 },
      1: { cellWidth: 55 },
      2: { halign: "center", cellWidth: 15 },
      3: { cellWidth: 55 },
      4: { halign: "right", cellWidth: 32 },
    };
  } else if (category === "driver_payment") {
    head = ["Date", "Motif / Désignation", "N° livreur", "Observation", "Montant"];
    phoneColumnIndex = 2;

    body = rows.map((row) => [
      formatPointDate(row.date),
      row.title || "—",
      row.driver_phone || "—",
      row.note || "—",
      `- ${fmtMoney(Number(row.amount || 0))}`,
    ]);

    columnStyles = {
      0: { cellWidth: 25 },
      1: { cellWidth: 43 },
      2: { cellWidth: 35, textColor: [37, 99, 235] },
      3: { cellWidth: 47 },
      4: { halign: "right", cellWidth: 32 },
    };
  } else {
    head = ["Date", "Désignation", "Observation", "Montant"];

    body = rows.map((row) => [
      formatPointDate(row.date),
      row.title || "—",
      row.note || "—",
      `- ${fmtMoney(Number(row.amount || 0))}`,
    ]);

    columnStyles = {
      0: { cellWidth: 28 },
      1: { cellWidth: 65 },
      2: { cellWidth: 57 },
      3: { halign: "right", cellWidth: 32 },
    };
  }

  autoTable(doc, {
    startY,
    head: [head],
    body,
    headStyles: {
      fillColor: [40, 60, 130],
      textColor: 255,
      fontStyle: "bold",
      fontSize: 8,
    },
    bodyStyles: {
      fontSize: 8,
      overflow: "linebreak",
      cellWidth: "wrap",
      valign: "middle",
    },
    columnStyles,
    margin: { left: 12, right: 12 },
    tableWidth: "auto",
    didDrawCell: (data) => {
      if (
        category !== "driver_payment" ||
        data.section !== "body" ||
        data.column.index !== phoneColumnIndex
      ) {
        return;
      }

      const row = rows[data.row.index];
      const phone = row?.driver_phone?.trim();

      if (!phone || phone === "—") return;

      doc.link(
        data.cell.x,
        data.cell.y,
        data.cell.width,
        data.cell.height,
        { url: waLink(phone) },
      );
    },
  });

  return ((doc as any).lastAutoTable?.finalY ?? startY) + 8;
}

export function createSupplierPointPdf(
  report: SupplierPointReport,
  title: string,
): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const totals = getSupplierPointTotals(report);
  const hasPeriod = Boolean(report.start && report.end);

  // Document header
  doc.setFontSize(18);
  doc.setTextColor(40, 60, 130);
  doc.setFont("helvetica", "bold");
  doc.text(title, pageW / 2, 18, { align: "center" });

  if (hasPeriod && report.start && report.end) {
    doc.setFontSize(11);
    doc.text(
      `Période : ${formatPointDate(report.start)} → ${formatPointDate(report.end)}`,
      pageW / 2,
      25,
      { align: "center" },
    );
  }

  doc.setFontSize(9);
  doc.setTextColor(110, 110, 110);
  doc.setFont("helvetica", "normal");
  doc.text(
    `Généré le ${new Date().toLocaleString("fr-FR")}`,
    pageW / 2,
    hasPeriod ? 30 : 25,
    { align: "center" },
  );

  let cursorY = hasPeriod ? 37 : 32;

  const sectionTitle = (label: string) => {
    cursorY = ensurePdfSpace(doc, cursorY, 18);
    doc.setFontSize(13);
    doc.setTextColor(40, 60, 130);
    doc.setFont("helvetica", "bold");
    doc.text(label, 12, cursorY);
    cursorY += 4;
  };

  // Delivered sales
  sectionTitle("Ventes livrées");

  if (report.delivered.length) {
    cursorY = addSupplierSalesTable(
      doc,
      report.delivered,
      cursorY,
      totals.totalDelivered,
      totals.totalDeliveredAmount,
    );
  } else {
    doc.setFontSize(10);
    doc.setTextColor(150);
    doc.text("Aucune livraison sur la période.", 12, cursorY);
    cursorY += 8;
  }

  // Picked-up sales
  sectionTitle("Ventes retirées");

  if (report.pickedUp.length) {
    cursorY = addSupplierSalesTable(
      doc,
      report.pickedUp,
      cursorY,
      totals.totalPickup,
      totals.totalPickupAmount,
    );
  } else {
    doc.setFontSize(10);
    doc.setTextColor(150);
    doc.text("Aucun retrait sur la période.", 12, cursorY);
    cursorY += 8;
  }

  // Credit purchases
  sectionTitle("Articles pris à crédit");

  if (totals.creditPurchases.length) {
    cursorY = addDeductionTable(
      doc,
      totals.creditPurchases,
      cursorY,
      "credit_purchase",
    );
  } else {
    doc.setFontSize(10);
    doc.setTextColor(150);
    doc.text("Aucun article pris à crédit sur cette période.", 12, cursorY);
    cursorY += 8;
  }

  // Driver payments
  sectionTitle("Avances d'argent aux livreurs");

  if (totals.driverPayments.length) {
    cursorY = addDeductionTable(
      doc,
      totals.driverPayments,
      cursorY,
      "driver_payment",
    );
  } else {
    doc.setFontSize(10);
    doc.setTextColor(150);
    doc.text("Aucune avance aux livreurs sur cette période.", 12, cursorY);
    cursorY += 8;
  }

  // Other legacy deductions
  sectionTitle("Autres déductions");

  if (totals.otherDeductions.length) {
    cursorY = addDeductionTable(
      doc,
      totals.otherDeductions,
      cursorY,
      "other",
    );
  } else {
    doc.setFontSize(10);
    doc.setTextColor(150);
    doc.text("Aucune autre déduction sur cette période.", 12, cursorY);
    cursorY += 8;
  }

  // Financial summary
  cursorY = ensurePdfSpace(doc, cursorY, 65);

  doc.setDrawColor(40, 60, 130);
  doc.setLineWidth(0.3);
  doc.line(12, cursorY, pageW - 12, cursorY);
  cursorY += 8;

  // Gross amount
  doc.setFillColor(240, 240, 250);
  doc.rect(12, cursorY - 5, pageW - 24, 10, "F");
  doc.setTextColor(30, 30, 30);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("MONTANT BRUT DU POINT", 15, cursorY + 2);
  doc.text(
    fmtMoney(totals.totalGlobal),
    pageW - 15,
    cursorY + 2,
    { align: "right" },
  );
  cursorY += 15;

  // Category totals
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(50, 50, 50);

  const summaryLine = (label: string, amount: number) => {
    cursorY = ensurePdfSpace(doc, cursorY, 10);
    doc.text(label, 15, cursorY);
    doc.text(
      `- ${fmtMoney(amount)}`,
      pageW - 15,
      cursorY,
      { align: "right" },
    );
    cursorY += 8;
  };

  summaryLine("Total articles pris à crédit", totals.creditPurchasesTotal);
  summaryLine("Total avances aux livreurs", totals.driverPaymentsTotal);
  summaryLine("Total autres déductions", totals.otherDeductionsTotal);

  cursorY = ensurePdfSpace(doc, cursorY, 18);

  doc.setDrawColor(160, 160, 160);
  doc.line(15, cursorY - 2, pageW - 15, cursorY - 2);
  cursorY += 5;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("TOTAL DES DÉDUCTIONS", 15, cursorY);
  doc.text(
    `- ${fmtMoney(totals.deductionsTotal)}`,
    pageW - 15,
    cursorY,
    { align: "right" },
  );
  cursorY += 12;

  // Net amount payable
  cursorY = ensurePdfSpace(doc, cursorY, 18);

  doc.setFillColor(40, 60, 130);
  doc.rect(12, cursorY - 5, pageW - 24, 12, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("NET À RECEVOIR", 15, cursorY + 3);
  doc.text(
    fmtMoney(totals.remaining),
    pageW - 15,
    cursorY + 3,
    { align: "right" },
  );

  return doc;
}

export function generateWeeklyReportPdf(report: SupplierPointReport) {
  const doc = createSupplierPointPdf(
    report,
    "AllôLuxe — Point des 7 derniers jours",
  );
  const today = new Date().toISOString().slice(0, 10);
  doc.save(`AlloLuxe_Point_${today}.pdf`);
}

export function generatePeriodReportPdf(
  report: SupplierPointReport & { start: string; end: string },
) {
  const doc = createSupplierPointPdf(
    report,
    "AllôLuxe — Point personnalisé",
  );
  doc.save(`AlloLuxe_Point_${report.start}_${report.end}.pdf`);
}

// Assistant payout receipt (interne).
export function generatePayoutReceiptPdf(r: {
  assistant_name: string;
  week_start: string;
  week_end: string;
  profit_total: number;
  gain_brut: number;
  deduction: number;
  gain_net: number;
  paid_at: string;
}) {
  const doc = new jsPDF({ unit: "mm", format: "a5" });
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFontSize(20);
  doc.setTextColor(40, 60, 130);
  doc.setFont("helvetica", "bold");
  doc.text(
    "AllôLuxe — Reçu de paiement",
    pageW / 2,
    18,
    { align: "center" },
  );

  doc.setFontSize(10);
  doc.setTextColor(90, 90, 90);
  doc.setFont("helvetica", "normal");
  doc.text(`Assistant : ${r.assistant_name}`, 15, 30);
  doc.text(
    `Semaine : ${new Date(r.week_start).toLocaleDateString("fr-FR")} → ${new Date(r.week_end).toLocaleDateString("fr-FR")}`,
    15,
    36,
  );
  doc.text(
    `Date de paiement : ${new Date(r.paid_at).toLocaleDateString("fr-FR")}`,
    15,
    42,
  );

  doc.setDrawColor(40, 60, 130);
  doc.line(15, 46, pageW - 15, 46);

  let y = 55;
  doc.setFontSize(11);
  doc.setTextColor(30);

  const line = (label: string, val: string) => {
    doc.setFont("helvetica", "normal");
    doc.text(label, 15, y);
    doc.setFont("helvetica", "bold");
    doc.text(val, pageW - 15, y, { align: "right" });
    y += 8;
  };

  line("Bénéfice généré (semaine)", fmtMoney(r.profit_total));
  line("Gain brut (40%)", fmtMoney(r.gain_brut));
  line("Prélèvement pub Facebook", `- ${fmtMoney(r.deduction)}`);

  doc.setFillColor(40, 60, 130);
  doc.rect(15, y - 4, pageW - 30, 10, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Gain net payé", 18, y + 2);
  doc.text(
    fmtMoney(r.gain_net),
    pageW - 18,
    y + 2,
    { align: "right" },
  );

  y += 20;
  doc.setTextColor(120);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(9);
  doc.text(
    "Merci pour votre travail — AllôLuxe",
    pageW / 2,
    y,
    { align: "center" },
  );

  doc.save(
    `AlloLuxe_Recu_${r.assistant_name.replace(/\s+/g, "_")}_${r.week_start}.pdf`,
  );
}
