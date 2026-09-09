// Client-side professional receipt PDF generator via jsPDF.
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { fmtMoney, getArticleLabel, SHOP_NAME, SHOP_PHONE, SHOP_ADDRESS } from "./config";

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
  doc.text(`N° Vente / Reçu : ${r.sale_number || r.id.slice(0, 8).toUpperCase()}`, 15, 41);
  doc.text(date, pageW - 15, 41, { align: "right" });
  doc.text(`Client: ${r.client_phone}`, 15, 47);
  if (r.walk_in) doc.text("Retrait boutique", pageW - 15, 47, { align: "right" });

  // Items table (overflow-safe for long pack descriptions)
  autoTable(doc, {
    startY: 53,
    head: [["Article", "Qté", "Montant"]],
    body: r.items.map((it) => [itemLine(it), String(it.quantity ?? 1), fmtMoney(it.amount)]),
    foot: [["", "Total", fmtMoney(r.total)]],
    headStyles: { fillColor: [40, 60, 130], textColor: 255, fontStyle: "bold", fontSize: 10 },
    footStyles: { fillColor: [240, 240, 250], textColor: 30, fontStyle: "bold", fontSize: 11 },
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

  // "PAYÉ" stamp — rotated red watermark
  doc.saveGraphicsState();
  doc.setTextColor(220, 38, 38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(36);
  (doc as any).setGState(new (doc as any).GState({ opacity: 0.25 }));
  doc.text("PAYÉ", pageW - 35, finalY + 25, { angle: -20, align: "center" });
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

// Export 6-day report as PDF (direct download, no print preview).
export function generateReportPdf(rows: Array<{
  article: string; dimension: string; color: string;
  date: string; amount: number; profit: number;
}>, totalProfit: number) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFontSize(18);
  doc.setTextColor(40, 60, 130);
  doc.setFont("helvetica", "bold");
  doc.text("AllôLuxe — Point des 6 derniers jours", pageW / 2, 18, { align: "center" });

  doc.setFontSize(10);
  doc.setTextColor(110, 110, 110);
  doc.setFont("helvetica", "normal");
  doc.text(`Généré le ${new Date().toLocaleString("fr-FR")}`, pageW / 2, 25, { align: "center" });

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
    headStyles: { fillColor: [40, 60, 130], textColor: 255, fontStyle: "bold" },
    footStyles: { fillColor: [240, 240, 250], textColor: 30, fontStyle: "bold" },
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

// Weekly report PDF — delivered + picked-up sales only.
// Aucune info interne (gains équipe, commissions) — vue fournisseur/admin propre.
export function generateWeeklyReportPdf(report: {
  delivered: Array<{ article: string; dimension: string; color: string; date: string; amount: number; profit: number }>;
  pickedUp: Array<{ article: string; dimension: string; color: string; date: string; amount: number; profit: number }>;
}) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFontSize(18);
  doc.setTextColor(40, 60, 130);
  doc.setFont("helvetica", "bold");
  doc.text("AllôLuxe — Point des 7 derniers jours", pageW / 2, 18, { align: "center" });

  doc.setFontSize(10);
  doc.setTextColor(110, 110, 110);
  doc.setFont("helvetica", "normal");
  doc.text(`Généré le ${new Date().toLocaleString("fr-FR")}`, pageW / 2, 25, { align: "center" });

  let cursorY = 32;
  const totalDelivered = report.delivered.reduce((a, r) => a + r.profit, 0);
  const totalDeliveredAmount = report.delivered.reduce((a, r) => a + r.amount, 0);
  const totalPickup = report.pickedUp.reduce((a, r) => a + r.profit, 0);
  const totalPickupAmount = report.pickedUp.reduce((a, r) => a + r.amount, 0);

  function sectionTitle(label: string) {
    doc.setFontSize(13);
    doc.setTextColor(40, 60, 130);
    doc.setFont("helvetica", "bold");
    doc.text(label, 12, cursorY);
    cursorY += 4;
  }

  function salesTable(rows: typeof report.delivered, totalProfit: number, totalAmount: number) {
    autoTable(doc, {
      startY: cursorY,
      head: [["Article", "Dimension", "Couleur", "Date", "Montant", "Profit"]],
      body: rows.map((r) => [
        getArticleLabel(r.article), r.dimension, r.color,
        new Date(r.date).toLocaleString("fr-FR"),
        fmtMoney(r.amount), fmtMoney(r.profit),
      ]),
      foot: [["", "", "", "Total", fmtMoney(totalAmount), fmtMoney(totalProfit)]],
      headStyles: { fillColor: [40, 60, 130], textColor: 255, fontStyle: "bold" },
      footStyles: { fillColor: [240, 240, 250], textColor: 30, fontStyle: "bold" },
      bodyStyles: { fontSize: 9, overflow: "linebreak", cellWidth: "wrap" },
      columnStyles: {
        0: { cellWidth: 32 }, 1: { cellWidth: 38 }, 2: { cellWidth: 24 },
        3: { cellWidth: 36 }, 4: { halign: "right", cellWidth: 28 }, 5: { halign: "right", cellWidth: 28 },
      },
      margin: { left: 12, right: 12 },
      tableWidth: "auto",
    });
    cursorY = ((doc as any).lastAutoTable?.finalY ?? cursorY) + 8;
  }

  sectionTitle("✅ Ventes livrées");
  if (report.delivered.length) salesTable(report.delivered, totalDelivered, totalDeliveredAmount);
  else { doc.setFontSize(10); doc.setTextColor(150); doc.text("Aucune livraison sur la période.", 12, cursorY); cursorY += 8; }

  sectionTitle("🏪 Ventes retirées");
  if (report.pickedUp.length) salesTable(report.pickedUp, totalPickup, totalPickupAmount);
  else { doc.setFontSize(10); doc.setTextColor(150); doc.text("Aucun retrait sur la période.", 12, cursorY); cursorY += 8; }

  doc.setDrawColor(40, 60, 130); doc.setLineWidth(0.3);
  doc.line(12, cursorY, pageW - 12, cursorY); cursorY += 6;

  const totalGlobal = totalDelivered + totalPickup;
  doc.setFillColor(40, 60, 130);
  doc.rect(12, cursorY - 4, pageW - 24, 9, "F");
  doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(12);
  doc.text("TOTAL GLOBAL", 15, cursorY + 2);
  doc.text(fmtMoney(totalGlobal), pageW - 15, cursorY + 2, { align: "right" });

  const today = new Date().toISOString().slice(0, 10);
  doc.save(`AlloLuxe_Point_${today}.pdf`);
}


// Custom period PDF — additive; identical structure to weekly, with period header.
export function generatePeriodReportPdf(report: {
  start: string;
  end: string;
  delivered: Array<{ article: string; dimension: string; color: string; date: string; amount: number; profit: number }>;
  pickedUp: Array<{ article: string; dimension: string; color: string; date: string; amount: number; profit: number }>;
}) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();

  const startLabel = new Date(report.start).toLocaleDateString("fr-FR");
  const endLabel = new Date(report.end).toLocaleDateString("fr-FR");

  doc.setFontSize(18);
  doc.setTextColor(40, 60, 130);
  doc.setFont("helvetica", "bold");
  doc.text("AllôLuxe — Point personnalisé", pageW / 2, 18, { align: "center" });

  doc.setFontSize(11);
  doc.setTextColor(40, 60, 130);
  doc.text(`Période : ${startLabel} → ${endLabel}`, pageW / 2, 25, { align: "center" });

  doc.setFontSize(9);
  doc.setTextColor(110, 110, 110);
  doc.setFont("helvetica", "normal");
  doc.text(`Généré le ${new Date().toLocaleString("fr-FR")}`, pageW / 2, 30, { align: "center" });

  let cursorY = 37;
  const totalDelivered = report.delivered.reduce((a, r) => a + r.profit, 0);
  const totalDeliveredAmount = report.delivered.reduce((a, r) => a + r.amount, 0);
  const totalPickup = report.pickedUp.reduce((a, r) => a + r.profit, 0);
  const totalPickupAmount = report.pickedUp.reduce((a, r) => a + r.amount, 0);

  const sectionTitle = (label: string) => {
    doc.setFontSize(13); doc.setTextColor(40, 60, 130); doc.setFont("helvetica", "bold");
    doc.text(label, 12, cursorY); cursorY += 4;
  };
  const salesTable = (rows: typeof report.delivered, totalProfit: number, totalAmount: number) => {
    autoTable(doc, {
      startY: cursorY,
      head: [["Article", "Dimension", "Couleur", "Date", "Montant", "Profit"]],
      body: rows.map((r) => [
        getArticleLabel(r.article), r.dimension, r.color,
        new Date(r.date).toLocaleDateString("fr-FR"),
        fmtMoney(r.amount), fmtMoney(r.profit),
      ]),
      foot: [["", "", "", "Total", fmtMoney(totalAmount), fmtMoney(totalProfit)]],
      headStyles: { fillColor: [40, 60, 130], textColor: 255, fontStyle: "bold" },
      footStyles: { fillColor: [240, 240, 250], textColor: 30, fontStyle: "bold" },
      bodyStyles: { fontSize: 9, overflow: "linebreak", cellWidth: "wrap" },
      columnStyles: {
        0: { cellWidth: 32 }, 1: { cellWidth: 38 }, 2: { cellWidth: 24 },
        3: { cellWidth: 36 }, 4: { halign: "right", cellWidth: 28 }, 5: { halign: "right", cellWidth: 28 },
      },
      margin: { left: 12, right: 12 }, tableWidth: "auto",
    });
    cursorY = ((doc as any).lastAutoTable?.finalY ?? cursorY) + 8;
  };

  sectionTitle("✅ Ventes livrées");
  if (report.delivered.length) salesTable(report.delivered, totalDelivered, totalDeliveredAmount);
  else { doc.setFontSize(10); doc.setTextColor(150); doc.text("Aucune livraison sur la période.", 12, cursorY); cursorY += 8; }

  sectionTitle("🏪 Ventes retirées");
  if (report.pickedUp.length) salesTable(report.pickedUp, totalPickup, totalPickupAmount);
  else { doc.setFontSize(10); doc.setTextColor(150); doc.text("Aucun retrait sur la période.", 12, cursorY); cursorY += 8; }

  doc.setDrawColor(40, 60, 130); doc.setLineWidth(0.3);
  doc.line(12, cursorY, pageW - 12, cursorY); cursorY += 6;

  const totalGlobal = totalDelivered + totalPickup;
  doc.setFillColor(40, 60, 130);
  doc.rect(12, cursorY - 4, pageW - 24, 9, "F");
  doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(12);
  doc.text("TOTAL GLOBAL", 15, cursorY + 2);
  doc.text(fmtMoney(totalGlobal), pageW - 15, cursorY + 2, { align: "right" });

  doc.save(`AlloLuxe_Point_${report.start}_${report.end}.pdf`);
}

// Assistant payout receipt (interne — reçu pour l'assistant après paiement).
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

  doc.setFontSize(20); doc.setTextColor(40, 60, 130); doc.setFont("helvetica", "bold");
  doc.text("AllôLuxe — Reçu de paiement", pageW / 2, 18, { align: "center" });

  doc.setFontSize(10); doc.setTextColor(90, 90, 90); doc.setFont("helvetica", "normal");
  doc.text(`Assistant : ${r.assistant_name}`, 15, 30);
  doc.text(
    `Semaine : ${new Date(r.week_start).toLocaleDateString("fr-FR")} → ${new Date(r.week_end).toLocaleDateString("fr-FR")}`,
    15, 36,
  );
  doc.text(`Date de paiement : ${new Date(r.paid_at).toLocaleDateString("fr-FR")}`, 15, 42);

  doc.setDrawColor(40, 60, 130); doc.line(15, 46, pageW - 15, 46);

  let y = 55;
  doc.setFontSize(11); doc.setTextColor(30);
  const line = (label: string, val: string) => {
    doc.setFont("helvetica", "normal"); doc.text(label, 15, y);
    doc.setFont("helvetica", "bold"); doc.text(val, pageW - 15, y, { align: "right" });
    y += 8;
  };
  line("Bénéfice généré (semaine)", fmtMoney(r.profit_total));
  line("Gain brut (40%)", fmtMoney(r.gain_brut));
  line("Prélèvement pub Facebook", `- ${fmtMoney(r.deduction)}`);

  doc.setFillColor(40, 60, 130);
  doc.rect(15, y - 4, pageW - 30, 10, "F");
  doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(13);
  doc.text("Gain net payé", 18, y + 2);
  doc.text(fmtMoney(r.gain_net), pageW - 18, y + 2, { align: "right" });

  y += 20;
  doc.setTextColor(120); doc.setFont("helvetica", "italic"); doc.setFontSize(9);
  doc.text("Merci pour votre travail — AllôLuxe", pageW / 2, y, { align: "center" });

  doc.save(`AlloLuxe_Recu_${r.assistant_name.replace(/\s+/g, "_")}_${r.week_start}.pdf`);
}



