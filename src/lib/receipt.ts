// Client-side professional receipt PDF generator via jsPDF.
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  fmtMoney,
  getArticleLabel,
  SHOP_NAME,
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

// -----------------------------------------------------------------------------
// Reçu client
// -----------------------------------------------------------------------------

export async function generateReceiptPdf(r: ReceiptData): Promise<void> {
  const doc = new jsPDF({ unit: "mm", format: "a5" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const logo = await loadSupplierLogo();

  const navy: [number, number, number] = [23, 59, 120];
  const blue: [number, number, number] = [37, 99, 235];
  const light: [number, number, number] = [243, 246, 251];
  const text: [number, number, number] = [45, 55, 72];
  const muted: [number, number, number] = [115, 125, 140];

  // Fond léger de l'en-tête.
  doc.setFillColor(...light);
  doc.roundedRect(8, 5, pageW - 16, 48, 2, 2, "F");

  // Logo centré.
  if (logo) {
    try {
      const props = doc.getImageProperties(logo.data);
      const maxW = 28;
      const maxH = 19;
      const ratio = props.width / props.height;

      let imageW = maxW;
      let imageH = imageW / ratio;

      if (imageH > maxH) {
        imageH = maxH;
        imageW = imageH * ratio;
      }

      doc.addImage(
        logo.data,
        logo.format,
        (pageW - imageW) / 2,
        6,
        imageW,
        imageH,
      );
    } catch {
      // Le reçu reste générable même si le logo ne peut pas être intégré.
    }
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(19);
  doc.setTextColor(...navy);
  doc.text(SHOP_NAME || "AllôLuxe", pageW / 2, 31, {
    align: "center",
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...muted);
  doc.text("Ameublement et décoration", pageW / 2, 36, {
    align: "center",
  });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...text);
  doc.text("Tél. : 0197483738", pageW / 2, 41, {
    align: "center",
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...muted);

  if (SHOP_ADDRESS) {
    doc.text(SHOP_ADDRESS, pageW / 2, 46, {
      align: "center",
      maxWidth: pageW - 28,
    });
  }

  // Séparation de l'en-tête.
  doc.setDrawColor(...navy);
  doc.setLineWidth(0.6);
  doc.line(12, 57, pageW - 12, 57);

  // Informations de vente.
  const date = new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Africa/Porto-Novo",
  }).format(new Date(r.created_at));

  const receiptNumber =
    r.sale_number || r.id.slice(0, 8).toUpperCase();

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(...navy);
  doc.text("REÇU DE VENTE", 12, 65);

  // Numéro du reçu et date.
  doc.setFillColor(...light);
  doc.roundedRect(12, 69, pageW - 24, 15, 1.5, 1.5, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...text);
  doc.text(`N° : ${receiptNumber}`, 16, 75);

  doc.setFont("helvetica", "normal");
  doc.setTextColor(...muted);
  doc.text(`Date : ${date}`, pageW - 16, 75, {
    align: "right",
  });

  doc.setFont("helvetica", "normal");
  doc.setTextColor(...text);
  doc.text(`Client : ${r.client_phone}`, 16, 80);

  if (r.walk_in) {
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...blue);
    doc.text("Retrait boutique", pageW - 16, 80, {
      align: "right",
    });
  }

  // Tableau des articles.
  autoTable(doc, {
    startY: 90,
    head: [["Article", "Qté", "Montant"]],
    body: r.items.map((it) => [
      itemLine(it),
      String(it.quantity ?? 1),
      fmtMoney(it.amount),
    ]),
    foot: [["", "TOTAL", fmtMoney(r.total)]],
    showHead: "everyPage",
    theme: "grid",
    headStyles: {
      fillColor: navy,
      textColor: 255,
      fontStyle: "bold",
      fontSize: 8,
      cellPadding: 2.8,
      halign: "left",
    },
    footStyles: {
      fillColor: light,
      textColor: navy,
      fontStyle: "bold",
      fontSize: 10,
      cellPadding: 3,
      lineColor: navy,
      lineWidth: 0.35,
    },
    bodyStyles: {
      fontSize: 8,
      textColor: text,
      overflow: "linebreak",
      cellPadding: 2.8,
      valign: "middle",
      lineColor: [225, 230, 238],
      lineWidth: 0.2,
    },
    alternateRowStyles: {
      fillColor: [249, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: "auto" },
      1: { halign: "center", cellWidth: 14 },
      2: { halign: "right", cellWidth: 30 },
    },
    margin: {
      left: 12,
      right: 12,
      bottom: 20,
    },
    tableWidth: "auto",
    rowPageBreak: "avoid",
  });

  let finalY = (doc as any).lastAutoTable?.finalY ?? 100;

  // Prévoir un espace suffisant pour le tampon et la signature.
  // Si le tableau est trop long, les éléments sont placés sur une
  // nouvelle page au lieu de se chevaucher ou de sortir du document.
  if (finalY + 34 > pageH - 17) {
    doc.addPage();
    finalY = 22;
  }

  // Mention PAYÉ.
  const stampY = finalY + 13;

  doc.saveGraphicsState();
  doc.setTextColor(190, 45, 45);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(27);

  try {
    (doc as any).setGState(
      new (doc as any).GState({ opacity: 0.22 }),
    );

    doc.text("PAYÉ", pageW - 30, stampY, {
      angle: -18,
      align: "center",
    });

    (doc as any).setGState(
      new (doc as any).GState({ opacity: 1 }),
    );
  } catch {
    doc.setTextColor(190, 45, 45);
    doc.text("PAYÉ", pageW - 30, stampY, {
      angle: -18,
      align: "center",
    });
  }

  doc.restoreGraphicsState();

  // Signature.
  const signatureY = finalY + 25;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...text);
  doc.setDrawColor(150, 155, 165);
  doc.setLineWidth(0.3);
  doc.line(12, signatureY, 62, signatureY);
  doc.text("Le gérant — AllôLuxe", 12, signatureY + 5);

  // Pied de page.
  doc.setFont("helvetica", "italic");
  doc.setFontSize(8);
  doc.setTextColor(...muted);
  doc.text(
    "Merci pour votre confiance — AllôLuxe",
    pageW / 2,
    pageH - 8,
    { align: "center" },
  );

  // Aucun numéro Mobile Money ni titulaire n'est ajouté au reçu client.
  doc.save(
    `Facture_AlloLuxe_${r.id.slice(0, 8).toUpperCase()}.pdf`,
  );
}

// -----------------------------------------------------------------------------
// Point des 6 derniers jours
// -----------------------------------------------------------------------------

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
    head: [[
      "Article",
      "Dimension",
      "Couleur",
      "Date",
      "Montant",
      "Profit",
    ]],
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
    bodyStyles: {
      fontSize: 9,
      overflow: "linebreak",
      cellWidth: "wrap",
    },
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

// -----------------------------------------------------------------------------
// Points périodiques fournisseurs
// -----------------------------------------------------------------------------

const PDF_COLORS = {
  navy: [23, 59, 120] as [number, number, number],
  blue: [37, 99, 235] as [number, number, number],
  light: [243, 245, 249] as [number, number, number],
  green: [22, 131, 74] as [number, number, number],
  red: [192, 57, 57] as [number, number, number],
  text: [45, 55, 72] as [number, number, number],
  muted: [115, 125, 140] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
};

const SUPPLIER_LOGO_URL =
  "https://res.cloudinary.com/ryqsipgc/image/upload/Alloluxe_logo.jpg";

const PDF_MARGIN_LEFT = 12;
const PDF_MARGIN_RIGHT = 12;
const PDF_CONTENT_TOP = 43;
const PDF_CONTENT_BOTTOM = 19;

async function loadSupplierLogo(): Promise<{
  data: string;
  format: "JPEG" | "PNG" | "WEBP";
} | null> {
  try {
    const response = await fetch(SUPPLIER_LOGO_URL, {
      mode: "cors",
      cache: "force-cache",
    });

    if (!response.ok) return null;

    const blob = await response.blob();
    if (!blob.type.startsWith("image/")) return null;

    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = () => {
        if (typeof reader.result === "string") {
          resolve(reader.result);
        } else {
          reject(new Error("Impossible de lire le logo."));
        }
      };

      reader.onerror = () =>
        reject(new Error("Erreur de lecture du logo."));

      reader.readAsDataURL(blob);
    });

    let format: "JPEG" | "PNG" | "WEBP" = "JPEG";
    if (blob.type === "image/png") format = "PNG";
    if (blob.type === "image/webp") format = "WEBP";

    return { data, format };
  } catch {
    return null;
  }
}

function formatPointDate(date: string): string {
  if (!date) return "—";

  const value = date.slice(0, 10);
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (!match) return value;

  return `${match[3]}/${match[2]}/${match[1]}`;
}

function formatPointDateLong(date: string): string {
  if (!date) return "—";

  const value = date.slice(0, 10);
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (!match) return value;

  const [, year, month, day] = match;
  const parsed = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    12,
  );

  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Porto-Novo",
  }).format(parsed);
}

function formatGeneratedDate(): string {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Porto-Novo",
  }).format(new Date());
}

// En-tête centré avec logo à gauche et à droite.
function drawSupplierPdfPageChrome(
  doc: jsPDF,
  title: string,
  periodLabel: string,
  generatedLabel: string,
  logo: { data: string; format: "JPEG" | "PNG" | "WEBP" } | null,
) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const pageCount = doc.getNumberOfPages();

  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page);

    if (logo) {
      try {
        const properties = doc.getImageProperties(logo.data);
        const maxW = 22;
        const maxH = 19;
        const ratio = properties.width / properties.height;

        let imageW = maxW;
        let imageH = imageW / ratio;

        if (imageH > maxH) {
          imageH = maxH;
          imageW = imageH * ratio;
        }

        doc.addImage(
          logo.data,
          logo.format,
          PDF_MARGIN_LEFT,
          7,
          imageW,
          imageH,
        );

        doc.addImage(
          logo.data,
          logo.format,
          pageW - PDF_MARGIN_RIGHT - imageW,
          7,
          imageW,
          imageH,
        );
      } catch {
        // Le rapport reste lisible si le logo ne peut pas être intégré.
      }
    }

    // Texte central.
    const centerX = pageW / 2;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(...PDF_COLORS.navy);
    doc.text("AllôLuxe", centerX, 12, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...PDF_COLORS.text);
    doc.text(title, centerX, 19, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...PDF_COLORS.muted);

    if (periodLabel) {
      doc.text(periodLabel, centerX, 25, { align: "center" });
      doc.text(
        `Généré le ${generatedLabel}`,
        centerX,
        30,
        { align: "center" },
      );
    } else {
      doc.text(
        `Généré le ${generatedLabel}`,
        centerX,
        25,
        { align: "center" },
      );
    }

    doc.setDrawColor(...PDF_COLORS.navy);
    doc.setLineWidth(0.45);
    doc.line(
      PDF_MARGIN_LEFT,
      34,
      pageW - PDF_MARGIN_RIGHT,
      34,
    );

    // Pied de page.
    doc.setDrawColor(220, 225, 233);
    doc.setLineWidth(0.25);
    doc.line(
      PDF_MARGIN_LEFT,
      pageH - 13,
      pageW - PDF_MARGIN_RIGHT,
      pageH - 13,
    );

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...PDF_COLORS.muted);

    doc.text(
      "Ameublement et décoration - AllôLuxe",
      PDF_MARGIN_LEFT,
      pageH - 7,
    );

    doc.text(
      `Page ${page} / ${pageCount}`,
      pageW - PDF_MARGIN_RIGHT,
      pageH - 7,
      { align: "right" },
    );
  }
}

function ensurePdfSpace(
  doc: jsPDF,
  y: number,
  needed: number,
): number {
  const pageH = doc.internal.pageSize.getHeight();

  if (y + needed > pageH - PDF_CONTENT_BOTTOM) {
    doc.addPage();
    return PDF_CONTENT_TOP;
  }

  return y;
}

function drawSupplierSectionTitle(
  doc: jsPDF,
  label: string,
  y: number,
): number {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...PDF_COLORS.navy);
  doc.text(label, PDF_MARGIN_LEFT, y);

  doc.setDrawColor(...PDF_COLORS.blue);
  doc.setLineWidth(0.5);
  doc.line(
    PDF_MARGIN_LEFT,
    y + 2,
    PDF_MARGIN_LEFT + 22,
    y + 2,
  );

  return y + 7;
}

function getSupplierTablePageOptions(
  doc: jsPDF,
  sectionLabel: string,
) {
  return {
    margin: {
      top: PDF_CONTENT_TOP,
      bottom: PDF_CONTENT_BOTTOM,
      left: PDF_MARGIN_LEFT,
      right: PDF_MARGIN_RIGHT,
    },
    willDrawPage: (data: any) => {
      if (data.pageNumber > 1) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.setTextColor(...PDF_COLORS.navy);
        doc.text(
          `${sectionLabel} (suite)`,
          PDF_MARGIN_LEFT,
          40,
        );
      }
    },
  };
}

function addSupplierSalesTable(
  doc: jsPDF,
  rows: SupplierPointSale[],
  startY: number,
  totalProfit: number,
  totalAmount: number,
  sectionLabel: string,
): number {
  autoTable(doc, {
    startY,
    ...getSupplierTablePageOptions(doc, sectionLabel),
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
    showHead: "everyPage",
    headStyles: {
      fillColor: PDF_COLORS.navy,
      textColor: PDF_COLORS.white,
      fontStyle: "bold",
      fontSize: 8,
      cellPadding: 2.5,
    },
    footStyles: {
      fillColor: PDF_COLORS.light,
      textColor: PDF_COLORS.navy,
      fontStyle: "bold",
      fontSize: 8,
    },
    alternateRowStyles: { fillColor: [249, 250, 252] },
    bodyStyles: {
      fontSize: 7.5,
      textColor: PDF_COLORS.text,
      overflow: "linebreak",
      cellWidth: "wrap",
      valign: "middle",
      cellPadding: 2.2,
      lineColor: [230, 233, 239],
      lineWidth: 0.15,
    },
    columnStyles: {
      0: { cellWidth: 30 },
      1: { cellWidth: 30 },
      2: { cellWidth: 17 },
      3: { cellWidth: 20 },
      4: { cellWidth: 29, textColor: PDF_COLORS.blue },
      5: { halign: "right", cellWidth: 25 },
      6: { halign: "right", cellWidth: 25 },
    },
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

  return ((doc as any).lastAutoTable?.finalY ?? startY) + 9;
}

function addDeductionTable(
  doc: jsPDF,
  rows: SupplierPointDeduction[],
  startY: number,
  category: "credit_purchase" | "driver_payment" | "other",
  sectionLabel: string,
): number {
  if (!rows.length) return startY;

  let head: string[];
  let body: (string | number)[][];
  let columnStyles: Record<number, Record<string, unknown>>;
  let phoneColumnIndex = -1;

  if (category === "credit_purchase") {
    head = [
      "Date",
      "Désignation de l'article",
      "Qté",
      "Observation",
      "Montant",
    ];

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
      4: {
        halign: "right",
        cellWidth: 32,
        textColor: PDF_COLORS.red,
      },
    };
  } else if (category === "driver_payment") {
    head = [
      "Date",
      "Motif / Désignation",
      "N° livreur",
      "Observation",
      "Montant",
    ];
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
      2: { cellWidth: 35, textColor: PDF_COLORS.blue },
      3: { cellWidth: 47 },
      4: {
        halign: "right",
        cellWidth: 32,
        textColor: PDF_COLORS.red,
      },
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
      3: {
        halign: "right",
        cellWidth: 32,
        textColor: PDF_COLORS.red,
      },
    };
  }

  autoTable(doc, {
    startY,
    ...getSupplierTablePageOptions(doc, sectionLabel),
    head: [head],
    body,
    showHead: "everyPage",
    headStyles: {
      fillColor: PDF_COLORS.navy,
      textColor: PDF_COLORS.white,
      fontStyle: "bold",
      fontSize: 8,
      cellPadding: 2.5,
    },
    alternateRowStyles: { fillColor: [249, 250, 252] },
    bodyStyles: {
      fontSize: 7.5,
      textColor: PDF_COLORS.text,
      overflow: "linebreak",
      cellWidth: "wrap",
      valign: "middle",
      cellPadding: 2.2,
      lineColor: [230, 233, 239],
      lineWidth: 0.15,
    },
    columnStyles,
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

  return ((doc as any).lastAutoTable?.finalY ?? startY) + 9;
}

// -----------------------------------------------------------------------------
// Construction du point fournisseur
// -----------------------------------------------------------------------------

export async function createSupplierPointPdf(
  report: SupplierPointReport,
  title: string,
): Promise<jsPDF> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();

  const totals = getSupplierPointTotals(report);
  const hasPeriod = Boolean(report.start && report.end);
  const isPeriodic = title === "Point périodique";

  const logo = await loadSupplierLogo();
  const generatedLabel = formatGeneratedDate();

  const periodLabel =
    hasPeriod && report.start && report.end
      ? `Période : ${formatPointDateLong(report.start)} — ${formatPointDateLong(report.end)}`
      : "";

  let cursorY = PDF_CONTENT_TOP + 5;

  const sectionTitle = (label: string) => {
    cursorY = ensurePdfSpace(doc, cursorY, 27);
    cursorY = drawSupplierSectionTitle(doc, label, cursorY);
  };

  const emptyMessage = (message: string) => {
    cursorY = ensurePdfSpace(doc, cursorY, 12);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...PDF_COLORS.muted);
    doc.text(message, PDF_MARGIN_LEFT, cursorY);
    cursorY += 10;
  };

  // Ventes livrées.
  sectionTitle("Ventes livrées");

  if (report.delivered.length) {
    cursorY = addSupplierSalesTable(
      doc,
      report.delivered,
      cursorY,
      totals.totalDelivered,
      totals.totalDeliveredAmount,
      "Ventes livrées",
    );
  } else {
    emptyMessage("Aucune livraison sur la période.");
  }

  // Ventes retirées.
  sectionTitle("Ventes retirées");

  if (report.pickedUp.length) {
    cursorY = addSupplierSalesTable(
      doc,
      report.pickedUp,
      cursorY,
      totals.totalPickup,
      totals.totalPickupAmount,
      "Ventes retirées",
    );
  } else {
    emptyMessage("Aucun retrait sur la période.");
  }

  // Articles pris à crédit.
  sectionTitle("Articles pris à crédit");

  if (totals.creditPurchases.length) {
    cursorY = addDeductionTable(
      doc,
      totals.creditPurchases,
      cursorY,
      "credit_purchase",
      "Articles pris à crédit",
    );
  } else {
    emptyMessage("Aucun article pris à crédit sur cette période.");
  }

  // Avances aux livreurs.
  sectionTitle("Avances d'argent aux livreurs");

  if (totals.driverPayments.length) {
    cursorY = addDeductionTable(
      doc,
      totals.driverPayments,
      cursorY,
      "driver_payment",
      "Avances d'argent aux livreurs",
    );
  } else {
    emptyMessage("Aucune avance aux livreurs sur cette période.");
  }

  // Autres déductions.
  sectionTitle("Autres déductions");

  if (totals.otherDeductions.length) {
    cursorY = addDeductionTable(
      doc,
      totals.otherDeductions,
      cursorY,
      "other",
      "Autres déductions",
    );
  } else {
    emptyMessage("Aucune autre déduction sur cette période.");
  }

  // Synthèse financière.
  cursorY = ensurePdfSpace(doc, cursorY, 70);

  doc.setDrawColor(...PDF_COLORS.navy);
  doc.setLineWidth(0.45);
  doc.line(
    PDF_MARGIN_LEFT,
    cursorY,
    pageW - PDF_MARGIN_RIGHT,
    cursorY,
  );
  cursorY += 9;

  // Montant brut.
  doc.setFillColor(...PDF_COLORS.light);
  doc.roundedRect(
    PDF_MARGIN_LEFT,
    cursorY - 5,
    pageW - PDF_MARGIN_LEFT - PDF_MARGIN_RIGHT,
    12,
    1.5,
    1.5,
    "F",
  );

  doc.setTextColor(...PDF_COLORS.navy);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("MONTANT BRUT DU POINT", 16, cursorY + 2.5);
  doc.text(
    fmtMoney(totals.totalGlobal),
    pageW - 16,
    cursorY + 2.5,
    { align: "right" },
  );

  cursorY += 17;

  // Détail des déductions.
  const summaryLine = (label: string, amount: number) => {
    cursorY = ensurePdfSpace(doc, cursorY, 11);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...PDF_COLORS.text);
    doc.text(label, 16, cursorY);

    doc.setFont("helvetica", "bold");
    doc.setTextColor(...PDF_COLORS.red);
    doc.text(
      `- ${fmtMoney(amount)}`,
      pageW - 16,
      cursorY,
      { align: "right" },
    );

    cursorY += 8;
  };

  summaryLine(
    "Total articles pris à crédit",
    totals.creditPurchasesTotal,
  );
  summaryLine(
    "Total avances aux livreurs",
    totals.driverPaymentsTotal,
  );
  summaryLine(
    "Total autres déductions",
    totals.otherDeductionsTotal,
  );

  cursorY = ensurePdfSpace(doc, cursorY, 22);

  doc.setDrawColor(190, 197, 208);
  doc.setLineWidth(0.3);
  doc.line(16, cursorY - 2, pageW - 16, cursorY - 2);

  cursorY += 6;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...PDF_COLORS.text);
  doc.text("TOTAL DES DÉDUCTIONS", 16, cursorY);

  doc.setTextColor(...PDF_COLORS.red);
  doc.text(
    `- ${fmtMoney(totals.deductionsTotal)}`,
    pageW - 16,
    cursorY,
    { align: "right" },
  );

  cursorY += 13;

  // Net à recevoir.
  // Les coordonnées Mobile Money sont réservées au point périodique.
  cursorY = ensurePdfSpace(
    doc,
    cursorY,
    isPeriodic ? 39 : 22,
  );

  doc.setFillColor(...PDF_COLORS.navy);
  doc.roundedRect(
    PDF_MARGIN_LEFT,
    cursorY - 5,
    pageW - PDF_MARGIN_LEFT - PDF_MARGIN_RIGHT,
    14,
    1.5,
    1.5,
    "F",
  );

  doc.setTextColor(...PDF_COLORS.white);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("NET À RECEVOIR", 16, cursorY + 3.5);
  doc.text(
    fmtMoney(totals.remaining),
    pageW - 16,
    cursorY + 3.5,
    { align: "right" },
  );

  cursorY += 17;

  // Coordonnées bancaires / Mobile Money uniquement pour le point périodique.
  if (isPeriodic) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...PDF_COLORS.navy);
    doc.text("Mobile Money : 0157273720", 16, cursorY);

    cursorY += 5;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...PDF_COLORS.text);
    doc.text(
      "Titulaire : TOSSOU Sessi Wilfried Doria",
      16,
      cursorY,
    );
  }

  // En-têtes et pieds de page, avec pagination.
  drawSupplierPdfPageChrome(
    doc,
    title,
    periodLabel,
    generatedLabel,
    logo,
  );

  return doc;
}

// -----------------------------------------------------------------------------
// Export des points hebdomadaires et périodiques
// -----------------------------------------------------------------------------

export async function generateWeeklyReportPdf(
  report: SupplierPointReport,
): Promise<void> {
  const doc = await createSupplierPointPdf(
    report,
    "Point des 7 derniers jours",
  );

  const today = new Date().toISOString().slice(0, 10);
  doc.save(`AlloLuxe_Point_${today}.pdf`);
}

export async function generatePeriodReportPdf(
  report: SupplierPointReport & { start: string; end: string },
): Promise<void> {
  const doc = await createSupplierPointPdf(
    report,
    "Point périodique",
  );

  doc.save(`AlloLuxe_Point_${report.start}_${report.end}.pdf`);
}

// -----------------------------------------------------------------------------
// Reçu de paiement des assistants — inchangé dans son fonctionnement
// -----------------------------------------------------------------------------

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
