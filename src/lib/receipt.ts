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
  doc.text(`Reçu N° ${r.id.slice(0, 8).toUpperCase()}`, 15, 41);
  doc.text(date, pageW - 15, 41, { align: "right" });
  doc.text(`Client: ${r.client_phone}`, 15, 47);
  if (r.walk_in) doc.text("Retrait boutique", pageW - 15, 47, { align: "right" });

  // Items table
  autoTable(doc, {
    startY: 53,
    head: [["Article", "Qté", "Montant"]],
    body: r.items.map((it) => [itemLine(it), String(it.quantity ?? 1), fmtMoney(it.amount)]),
    foot: [["", "Total", fmtMoney(r.total)]],
    headStyles: { fillColor: [40, 60, 130], textColor: 255, fontStyle: "bold", fontSize: 10 },
    footStyles: { fillColor: [240, 240, 250], textColor: 30, fontStyle: "bold", fontSize: 11 },
    bodyStyles: { fontSize: 10 },
    columnStyles: { 1: { halign: "center", cellWidth: 15 }, 2: { halign: "right", cellWidth: 32 } },
    margin: { left: 15, right: 15 },
  });

  // Footer
  const finalY = (doc as any).lastAutoTable?.finalY ?? 100;
  doc.setFontSize(9);
  doc.setTextColor(120, 120, 120);
  doc.setFont("helvetica", "italic");
  doc.text(
    "Merci pour votre confiance — AllôLuxe",
    pageW / 2,
    finalY + 15,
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
    bodyStyles: { fontSize: 9 },
    margin: { left: 12, right: 12 },
  });

  const today = new Date().toISOString().slice(0, 10);
  doc.save(`AlloLuxe_Point_${today}.pdf`);
}
