/**
 * Générateur officiel de factures PDF pour AMOMD FACTURE (iziFACTURE)
 * - 100% autonome, zéro dépendance externe, exécution ultra-rapide côté client
 * - Intégration native du vrai LOGO de l'entreprise (PDF /XObject /Image DCTDecode)
 * - Prise en charge des 4 modèles professionnels : Standard (tpl-1), Moderne (tpl-2), Entreprise (tpl-3), Épuré (tpl-4)
 * - Décompte rigoureux en CASCADE SYSCOHADA (jamais additionné)
 * - Mention « Arrêtée la présente facture à la somme de ... » placée SOUS le total
 * - Espace vierge « Signature & Cachet » (sans cachet numérique ni bloc RIB/Mobile)
 */

import { Invoice, CompanyProfile, CascadeDiscountStep } from "./mock-data";

function buildNeutralFallbackCompany(invoice: Invoice): CompanyProfile {
  return {
    id: "comp-empty",
    name: invoice.companyName || "Mon Entreprise",
    country: "Niger",
    city: "",
    defaultTaxRate: 19,
    invoiceTemplateId: invoice.templateId || "tpl-1",
    showStamp: false,
    showStampOnInvoice: false,
  };
}
import { formatFCFA, formatDateFR, numberToFrenchWords, computeLineTotals } from "./money";

export interface PdfLogoImage {
  bytes: Uint8Array;
  width: number;
  height: number;
}

/**
 * Convertit un logo (PNG/JPG/WebP/SVG data URL ou URL) en JPEG binaire via Canvas natif
 * pour l'intégrer directement dans le flux binaire PDF 1.4 sans aucune dépendance externe.
 */
export async function loadLogoAsJpeg(
  logoUrl?: string,
  bgHex: string = "#FFFFFF"
): Promise<PdfLogoImage | null> {
  if (!logoUrl || typeof window === "undefined" || typeof document === "undefined") {
    return null;
  }

  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      const timeout = setTimeout(() => resolve(null), 3500);

      img.onload = () => {
        clearTimeout(timeout);
        try {
          const naturalW = img.naturalWidth || img.width || 120;
          const naturalH = img.naturalHeight || img.height || 120;
          const maxDim = 260;
          const ratio = Math.min(1, maxDim / Math.max(naturalW, naturalH));
          const targetW = Math.max(16, Math.round(naturalW * ratio));
          const targetH = Math.max(16, Math.round(naturalH * ratio));

          const canvas = document.createElement("canvas");
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.fillStyle = bgHex;
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);

          const jpegDataUrl = canvas.toDataURL("image/jpeg", 0.92);
          const base64 = jpegDataUrl.split(",")[1];
          if (!base64) {
            resolve(null);
            return;
          }
          const binaryStr = window.atob(base64);
          const bytes = new Uint8Array(binaryStr.length);
          for (let i = 0; i < binaryStr.length; i++) {
            bytes[i] = binaryStr.charCodeAt(i);
          }
          resolve({ bytes, width: targetW, height: targetH });
        } catch {
          resolve(null);
        }
      };

      img.onerror = () => {
        clearTimeout(timeout);
        resolve(null);
      };

      img.src = logoUrl;
    } catch {
      resolve(null);
    }
  });
}

function escapePdfText(str: string): string {
  if (!str) return "";
  let out = "";
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const code = str.charCodeAt(i);

    if (ch === "(") {
      out += "\\(";
    } else if (ch === ")") {
      out += "\\)";
    } else if (ch === "\\") {
      out += "\\\\";
    } else if (code >= 32 && code <= 126) {
      out += ch;
    } else {
      switch (ch) {
        case "é": out += "\\351"; break;
        case "è": out += "\\350"; break;
        case "ê": out += "\\352"; break;
        case "ë": out += "\\353"; break;
        case "à": out += "\\340"; break;
        case "â": out += "\\342"; break;
        case "ù": out += "\\371"; break;
        case "û": out += "\\373"; break;
        case "î": out += "\\356"; break;
        case "ï": out += "\\357"; break;
        case "ô": out += "\\364"; break;
        case "ç": out += "\\347"; break;
        case "É": out += "\\311"; break;
        case "È": out += "\\310"; break;
        case "Ê": out += "\\312"; break;
        case "À": out += "\\300"; break;
        case "Ç": out += "\\307"; break;
        case "°": out += "\\260"; break;
        case "’": case "‘": case "`": out += "'"; break;
        case "“": case "”": case "«": case "»": out += '\\"'; break;
        case "–": case "—": out += "-"; break;
        case "…": out += "..."; break;
        case "€": out += "\\200"; break;
        case "œ": out += "\\234"; break;
        case "Œ": out += "\\214"; break;
        case "·": out += " - "; break;
        case "➔": out += "->"; break;
        case "\u00A0": case "\u202F": out += " "; break;
        default:
          if (code >= 160 && code <= 255) {
            out += "\\" + code.toString(8).padStart(3, "0");
          } else {
            out += " ";
          }
      }
    }
  }
  return out;
}

function asciiToBytes(str: string): Uint8Array {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    bytes[i] = str.charCodeAt(i) & 0xff;
  }
  return bytes;
}

function concatUint8Arrays(arrays: Uint8Array[]): Uint8Array {
  let totalLen = 0;
  for (const a of arrays) totalLen += a.length;
  const result = new Uint8Array(totalLen);
  let offset = 0;
  for (const a of arrays) {
    result.set(a, offset);
    offset += a.length;
  }
  return result;
}

function hexToPdfRgb(hex?: string): [number, number, number] {
  if (!hex || !hex.startsWith("#")) return [0.02, 0.59, 0.41];
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return [0.02, 0.59, 0.41];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  if ([r, g, b].some((v) => Number.isNaN(v))) return [0.02, 0.59, 0.41];
  return [r, g, b];
}

function wrapText(str: string, maxChars: number): string[] {
  if (!str) return [];
  const words = str.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += " " + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Constructeur binaire PDF 1.4 pur TypeScript (avec support natif XObject Image JPEG)
 */
class PdfDocumentBuilder {
  private pageContent: string[] = [];
  private logoImage: PdfLogoImage | null = null;

  public readonly width = 595.28;
  public readonly height = 841.89;

  public setLogoImage(img: PdfLogoImage | null) {
    this.logoImage = img;
  }

  public hasLogo(): boolean {
    return this.logoImage !== null;
  }

  public setFillColor(r: number, g: number, b: number) {
    this.pageContent.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`);
  }

  public setStrokeColor(r: number, g: number, b: number) {
    this.pageContent.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`);
  }

  public setLineWidth(w: number) {
    this.pageContent.push(`${w.toFixed(2)} w`);
  }

  public setDash(pattern: number[] = []) {
    if (pattern.length === 0) {
      this.pageContent.push("[] 0 d");
    } else {
      this.pageContent.push(`[${pattern.join(" ")}] 0 d`);
    }
  }

  public rect(x: number, y: number, w: number, h: number, style: "fill" | "stroke" | "both" = "fill") {
    const op = style === "fill" ? "f" : style === "stroke" ? "S" : "B";
    this.pageContent.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${op}`);
  }

  public line(x1: number, y1: number, x2: number, y2: number) {
    this.pageContent.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
  }

  /**
   * Dessine le logo en conservant son ratio dans la boîte (x, y, boxW, boxH)
   */
  public drawLogoInBox(x: number, y: number, boxW: number, boxH: number) {
    if (!this.logoImage) return;
    const scale = Math.min(boxW / this.logoImage.width, boxH / this.logoImage.height);
    const drawW = this.logoImage.width * scale;
    const drawH = this.logoImage.height * scale;
    const drawX = x + (boxW - drawW) / 2;
    const drawY = y + (boxH - drawH) / 2;
    this.pageContent.push(
      `q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm /Im1 Do Q`
    );
  }

  public text(
    text: string,
    x: number,
    y: number,
    options: {
      font?: "F1" | "F2" | "F3" | "F4";
      size?: number;
      align?: "left" | "right" | "center";
      approxCharWidth?: number;
    } = {}
  ) {
    const font = options.font || "F1";
    const size = options.size || 10;
    const align = options.align || "left";
    const escaped = escapePdfText(text);

    let drawX = x;
    if (align === "right" || align === "center") {
      const charWidth = options.approxCharWidth || (font === "F4" ? size * 0.6 : size * 0.50);
      const estimatedWidth = text.length * charWidth;
      if (align === "right") {
        drawX = x - estimatedWidth;
      } else {
        drawX = x - estimatedWidth / 2;
      }
    }

    this.pageContent.push(`BT /${font} ${size} Tf ${drawX.toFixed(2)} ${y.toFixed(2)} Td (${escaped}) Tj ET`);
  }

  public buildPdf(): Uint8Array {
    const streamData = this.pageContent.join("\n");
    const streamBytes = asciiToBytes(streamData);
    const hasImg = this.logoImage !== null;

    const xObjectRef = hasImg ? `\n    /XObject << /Im1 10 0 R >>` : "";

    const objectChunks: Uint8Array[] = [
      // 1 0 obj: Catalog
      asciiToBytes(`<<\n  /Type /Catalog\n  /Pages 2 0 R\n>>`),
      // 2 0 obj: Pages
      asciiToBytes(`<<\n  /Type /Pages\n  /Kids [3 0 R]\n  /Count 1\n>>`),
      // 3 0 obj: Page
      asciiToBytes(
        `<<\n  /Type /Page\n  /Parent 2 0 R\n  /MediaBox [0 0 ${this.width} ${this.height}]\n  /Resources <<\n    /Font <<\n      /F1 4 0 R\n      /F2 5 0 R\n      /F3 6 0 R\n      /F4 7 0 R\n    >>${xObjectRef}\n  >>\n  /Contents 8 0 R\n>>`
      ),
      // 4 0 obj: Helvetica
      asciiToBytes(`<<\n  /Type /Font\n  /Subtype /Type1\n  /BaseFont /Helvetica\n  /Encoding /WinAnsiEncoding\n>>`),
      // 5 0 obj: Helvetica-Bold
      asciiToBytes(`<<\n  /Type /Font\n  /Subtype /Type1\n  /BaseFont /Helvetica-Bold\n  /Encoding /WinAnsiEncoding\n>>`),
      // 6 0 obj: Helvetica-Oblique
      asciiToBytes(`<<\n  /Type /Font\n  /Subtype /Type1\n  /BaseFont /Helvetica-Oblique\n  /Encoding /WinAnsiEncoding\n>>`),
      // 7 0 obj: Courier-Bold
      asciiToBytes(`<<\n  /Type /Font\n  /Subtype /Type1\n  /BaseFont /Courier-Bold\n  /Encoding /WinAnsiEncoding\n>>`),
      // 8 0 obj: Content Stream
      concatUint8Arrays([
        asciiToBytes(`<<\n  /Length ${streamBytes.length}\n>>\nstream\n`),
        streamBytes,
        asciiToBytes(`\nendstream`),
      ]),
      // 9 0 obj: Info
      asciiToBytes(
        `<<\n  /Title (Facture AMOMD FACTURE)\n  /Creator (AMOMD FACTURE)\n  /Producer (AMOMD FACTURE Engine)\n>>`
      ),
    ];

    if (hasImg && this.logoImage) {
      // 10 0 obj: Image XObject (JPEG)
      const imgHeader = asciiToBytes(
        `<<\n  /Type /XObject\n  /Subtype /Image\n  /Width ${this.logoImage.width}\n  /Height ${this.logoImage.height}\n  /ColorSpace /DeviceRGB\n  /BitsPerComponent 8\n  /Filter /DCTDecode\n  /Length ${this.logoImage.bytes.length}\n>>\nstream\n`
      );
      objectChunks.push(
        concatUint8Arrays([imgHeader, this.logoImage.bytes, asciiToBytes(`\nendstream`)])
      );
    }

    const parts: Uint8Array[] = [];
    const header = new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, // %PDF-1.4\n
      0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a,                   // binary comment
    ]);
    parts.push(header);

    let currentOffset = header.length;
    const offsets: number[] = [0];

    for (let i = 0; i < objectChunks.length; i++) {
      offsets.push(currentOffset);
      const prefix = asciiToBytes(`${i + 1} 0 obj\n`);
      const suffix = asciiToBytes(`\nendobj\n`);
      parts.push(prefix, objectChunks[i], suffix);
      currentOffset += prefix.length + objectChunks[i].length + suffix.length;
    }

    const startXref = currentOffset;
    let xrefStr = `xref\n0 ${objectChunks.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objectChunks.length; i++) {
      xrefStr += `${offsets[i].toString().padStart(10, "0")} 00000 n \n`;
    }
    const trailerStr = `trailer\n<<\n  /Size ${objectChunks.length + 1}\n  /Root 1 0 R\n  /Info 9 0 R\n>>\nstartxref\n${startXref}\n%%EOF\n`;
    parts.push(asciiToBytes(xrefStr + trailerStr));

    return concatUint8Arrays(parts);
  }
}

interface ResolvedInvoiceFinancials {
  subtotalHT: number;
  cascadeSteps: CascadeDiscountStep[];
  discountAmount: number;
  netCommercial: number;
  transportAmount: number;
  escomptePercent: number;
  escompteAmount: number;
  netFinancier: number;
  advanceAmount: number;
  taxableHT: number;
  taxRate: number;
  taxAmount: number;
  totalTTC: number;
  precompteRate: number;
  precompteAmount: number;
  consignationAmount: number;
  netToPay: number;
  amountInWords: string;
  docTitle: string;
  netLabel: string;
  arretePrefix: string;
}

function resolveFinancials(invoice: Invoice): ResolvedInvoiceFinancials {
  const items = invoice.items && invoice.items.length > 0 ? invoice.items : [];
  const computedLinesSum = items.reduce((sum, it) => sum + computeLineTotals(it).lineNetHT, 0);
  const subtotalHT = invoice.subtotalHT ?? computedLinesSum;

  const cascadeSteps: CascadeDiscountStep[] = (() => {
    if (invoice.cascadeDiscounts && invoice.cascadeDiscounts.length > 0) {
      return invoice.cascadeDiscounts;
    }
    const steps: CascadeDiscountStep[] = [];
    let running = subtotalHT;
    const r1 = invoice.discountPercent || 0;
    const r2 = invoice.secondDiscountPercent || 0;
    if (r1 > 0) {
      const a1 =
        invoice.secondDiscountAmount !== undefined && invoice.discountAmount !== undefined
          ? Math.max(0, invoice.discountAmount - invoice.secondDiscountAmount)
          : Math.round((running * r1) / 100);
      running = Math.max(0, running - a1);
      steps.push({ rate: r1, amount: a1, netAfter: running });
    }
    if (r2 > 0) {
      const a2 = invoice.secondDiscountAmount ?? Math.round((running * r2) / 100);
      running = Math.max(0, running - a2);
      steps.push({ rate: r2, amount: a2, netAfter: running });
    }
    return steps;
  })();

  const discountAmount =
    cascadeSteps.length > 0
      ? cascadeSteps.reduce((sum, s) => sum + s.amount, 0)
      : invoice.discountAmount || 0;
  const netCommercial =
    cascadeSteps.length > 0
      ? cascadeSteps[cascadeSteps.length - 1].netAfter
      : invoice.netCommercial ?? Math.max(0, subtotalHT - discountAmount);

  const transportAmount = Math.max(0, Math.round(Number(invoice.transportAmount) || 0));
  const baseForEscompte = netCommercial + transportAmount;

  const escomptePercent = invoice.escomptePercent || 0;
  const escompteAmount =
    invoice.escompteAmount ??
    (escomptePercent > 0 ? Math.round((baseForEscompte * escomptePercent) / 100) : 0);
  const netFinancier = invoice.netFinancier ?? Math.max(0, baseForEscompte - escompteAmount);
  const advanceAmount = invoice.advanceAmount || 0;
  const taxableHT = invoice.taxableHT ?? Math.max(0, netFinancier - advanceAmount);
  const taxRate = invoice.taxRate ?? 19;
  const taxAmount = invoice.taxAmount ?? Math.round((taxableHT * taxRate) / 100);
  const totalTTC = invoice.totalTTC ?? taxableHT + taxAmount;
  const precompteRate = invoice.precompteRate || invoice.isbRate || 0;
  const precompteAmount =
    invoice.precompteAmount ??
    invoice.isbAmount ??
    (precompteRate > 0 ? Math.round((totalTTC * precompteRate) / 100) : 0);
  const consignationAmount = invoice.consignationAmount || 0;
  const netToPay = invoice.netToPay ?? Math.max(0, totalTTC - precompteAmount + consignationAmount);

  const isAvoir = invoice.invoiceType === "avoir";
  const isProforma = invoice.invoiceType === "proforma";

  return {
    subtotalHT,
    cascadeSteps,
    discountAmount,
    netCommercial,
    transportAmount,
    escomptePercent,
    escompteAmount,
    netFinancier,
    advanceAmount,
    taxableHT,
    taxRate,
    taxAmount,
    totalTTC,
    precompteRate,
    precompteAmount,
    consignationAmount,
    netToPay,
    amountInWords: numberToFrenchWords(netToPay || totalTTC),
    docTitle: isAvoir
      ? "FACTURE D'AVOIR"
      : isProforma
      ? "FACTURE PROFORMA"
      : "FACTURE DE DOIT",
    netLabel: isAvoir ? "NET À DÉDUIRE :" : isProforma ? "TOTAL ESTIMÉ :" : "NET À PAYER :",
    arretePrefix: isAvoir
      ? "Arrêtée la présente facture d'avoir à la somme de :"
      : isProforma
      ? "Arrêtée la présente facture proforma à la somme estimative de :"
      : "Arrêtée la présente facture à la somme de :",
  };
}

function buildMonochromeSummaryRows(fin: ResolvedInvoiceFinancials): Array<{ label: string; value: string; bold?: boolean }> {
  const rows: Array<{ label: string; value: string; bold?: boolean }> = [];

  rows.push({ label: "Brut HT :", value: formatFCFA(fin.subtotalHT) });

  fin.cascadeSteps.forEach((step, idx) => {
    const isLast = idx === fin.cascadeSteps.length - 1;
    const discLabel =
      fin.cascadeSteps.length === 1
        ? `Remise (${step.rate}%) :`
        : `${idx + 1}${idx === 0 ? "ère" : "ème"} Remise (${step.rate}%) :`;
    rows.push({ label: discLabel, value: `- ${formatFCFA(step.amount)}` });
    rows.push({
      label: isLast ? "Net commercial :" : `${idx + 1}er Net commercial :`,
      value: formatFCFA(step.netAfter),
      bold: true,
    });
  });

  if (fin.transportAmount > 0) {
    rows.push({ label: "Transport :", value: `+ ${formatFCFA(fin.transportAmount)}` });
  }

  if (fin.escompteAmount > 0) {
    rows.push({ label: `Escompte (${fin.escomptePercent}%) :`, value: `- ${formatFCFA(fin.escompteAmount)}` });
    rows.push({ label: "Net financier :", value: formatFCFA(fin.netFinancier), bold: true });
  }

  if (fin.advanceAmount > 0) {
    rows.push({ label: "Avance :", value: `- ${formatFCFA(fin.advanceAmount)}` });
  }

  if (fin.discountAmount > 0 || fin.transportAmount > 0 || fin.escompteAmount > 0 || fin.advanceAmount > 0) {
    rows.push({ label: "Montant HT :", value: formatFCFA(fin.taxableHT), bold: true });
  }

  rows.push({
    label: `TVA (${fin.taxRate}%) :`,
    value: fin.taxAmount > 0 ? `+ ${formatFCFA(fin.taxAmount)}` : "0 FCFA",
  });

  rows.push({ label: "Montant TTC :", value: formatFCFA(fin.totalTTC), bold: true });

  if (fin.precompteAmount > 0) {
    rows.push({ label: `Précompte (${fin.precompteRate}%) :`, value: `- ${formatFCFA(fin.precompteAmount)}` });
  }

  if (fin.consignationAmount > 0) {
    rows.push({ label: "Consignation :", value: `+ ${formatFCFA(fin.consignationAmount)}` });
  }

  return rows;
}

/**
 * Dessine le bloc financier complet en cascade — 100% MONOCHROME (sans couleur)
 */
function drawFinancialSummaryBlock(
  pdf: PdfDocumentBuilder,
  fin: ResolvedInvoiceFinancials,
  startY: number,
  xLeft: number,
  xRight: number,
  _accent: [number, number, number],
  darkTheme: boolean = false
): number {
  const lines = buildMonochromeSummaryRows(fin);

  const rowH = 12.5;
  const netBoxH = 24;
  const boxH = lines.length * rowH + netBoxH + 14;
  const boxBottomY = startY - boxH;

  if (darkTheme) {
    pdf.setFillColor(0.09, 0.10, 0.12);
    pdf.rect(xLeft - 8, boxBottomY, xRight - xLeft + 16, boxH, "fill");
  } else {
    pdf.setFillColor(0.97, 0.97, 0.98);
    pdf.rect(xLeft - 8, boxBottomY, xRight - xLeft + 16, boxH, "fill");
    pdf.setStrokeColor(0.78, 0.80, 0.84);
    pdf.setLineWidth(0.7);
    pdf.rect(xLeft - 8, boxBottomY, xRight - xLeft + 16, boxH, "stroke");
  }

  let y = startY - 12;
  for (const row of lines) {
    if (darkTheme) {
      pdf.setFillColor(row.bold ? 1 : 0.82, row.bold ? 1 : 0.83, row.bold ? 1 : 0.86);
    } else {
      pdf.setFillColor(row.bold ? 0.06 : 0.28, row.bold ? 0.07 : 0.30, row.bold ? 0.09 : 0.34);
    }
    pdf.text(row.label, xLeft, y, { font: row.bold ? "F2" : "F1", size: 8 });
    pdf.text(row.value, xRight, y, { font: "F4", size: 8.2, align: "right" });
    y -= rowH;
  }

  // Bandeau NET À PAYER — Noir sobre & texte blanc
  const netY = boxBottomY + 4;
  if (darkTheme) {
    pdf.setStrokeColor(0.32, 0.34, 0.38);
    pdf.setLineWidth(0.7);
    pdf.line(xLeft - 4, netY + netBoxH - 2, xRight + 4, netY + netBoxH - 2);
    pdf.setFillColor(1, 1, 1);
    pdf.text(fin.netLabel, xLeft, netY + 7, { font: "F2", size: 8.8 });
    pdf.text(formatFCFA(fin.netToPay), xRight, netY + 7, { font: "F4", size: 10.5, align: "right" });
  } else {
    pdf.setFillColor(0.09, 0.10, 0.12);
    pdf.rect(xLeft - 8, boxBottomY, xRight - xLeft + 16, netBoxH, "fill");
    pdf.setFillColor(1, 1, 1);
    pdf.text(fin.netLabel, xLeft, boxBottomY + 8, { font: "F2", size: 8.8 });
    pdf.text(formatFCFA(fin.netToPay), xRight, boxBottomY + 8, { font: "F4", size: 10.5, align: "right" });
  }

  return boxBottomY;
}

/**
 * Dessine l'arrêté de somme en toutes lettres EN DESSOUS du total + espace Signature & Cachet
 */
function drawArreteAndSignature(
  pdf: PdfDocumentBuilder,
  fin: ResolvedInvoiceFinancials,
  belowTotalsY: number,
  leftX: number,
  rightX: number
) {
  const width = rightX - leftX;
  const capitalizedWords =
    fin.amountInWords.charAt(0).toUpperCase() + fin.amountInWords.slice(1);
  const fullPhrase = `${capitalizedWords} (${fin.netToPay.toLocaleString("fr-FR")}) FCFA`;
  const maxChars = Math.max(40, Math.floor(width / 4.8));
  const wrappedLines = wrapText(fullPhrase, maxChars);

  const boxH = 18 + wrappedLines.length * 11;
  const arreteTopY = Math.max(belowTotalsY - 14, 108 + boxH);
  const arreteBottomY = arreteTopY - boxH;

  pdf.setFillColor(0.97, 0.98, 0.99);
  pdf.rect(leftX, arreteBottomY, width, boxH, "fill");
  pdf.setStrokeColor(0.84, 0.87, 0.91);
  pdf.setLineWidth(0.7);
  pdf.rect(leftX, arreteBottomY, width, boxH, "stroke");

  pdf.setFillColor(0.25, 0.30, 0.38);
  pdf.text(fin.arretePrefix, leftX + 10, arreteTopY - 12, { font: "F2", size: 8 });

  pdf.setFillColor(0.06, 0.09, 0.16);
  wrappedLines.forEach((line, i) => {
    pdf.text(line, leftX + 10, arreteTopY - 24 - i * 11, { font: "F3", size: 8.8 });
  });

  // Zone vierge Signature & Cachet (bas droite)
  const sigY = Math.max(arreteBottomY - 22, 74);
  pdf.setFillColor(0.10, 0.14, 0.20);
  pdf.text("Signature & Cachet", rightX - 6, sigY, { font: "F2", size: 8.5, align: "right" });
  pdf.setStrokeColor(0.72, 0.76, 0.82);
  pdf.setLineWidth(0.6);
  pdf.line(rightX - 120, sigY - 4, rightX - 6, sigY - 4);
}

function drawFooter(pdf: PdfDocumentBuilder, leftX: number, rightX: number) {
  const footerY = 26;
  pdf.setStrokeColor(0.84, 0.86, 0.90);
  pdf.setLineWidth(0.6);
  pdf.line(leftX, footerY + 13, rightX, footerY + 13);
  pdf.setFillColor(0.38, 0.42, 0.49);
  pdf.text(
    "Facture générée via AMOMD Facture - Plateforme SaaS de facturation professionnelle",
    leftX,
    footerY + 3,
    { font: "F1", size: 7.5 }
  );
  pdf.setFillColor(0.09, 0.10, 0.12);
  pdf.text(
    "AMOMD FACTURE",
    rightX,
    footerY + 3,
    { font: "F2", size: 7.5, align: "right" }
  );
}

function drawMonogramOrLogo(
  pdf: PdfDocumentBuilder,
  company: CompanyProfile,
  x: number,
  y: number,
  size: number,
  accent: [number, number, number]
) {
  const [accR, accG, accB] = accent;
  if (pdf.hasLogo()) {
    pdf.setFillColor(1, 1, 1);
    pdf.rect(x, y, size, size, "fill");
    pdf.setStrokeColor(0.86, 0.89, 0.93);
    pdf.setLineWidth(0.6);
    pdf.rect(x, y, size, size, "stroke");
    pdf.drawLogoInBox(x + 3, y + 3, size - 6, size - 6);
  } else {
    pdf.setFillColor(accR, accG, accB);
    pdf.rect(x, y, size, size, "fill");
    pdf.setFillColor(1, 1, 1);
    const initial = (company.shortName || company.name || "AM").substring(0, 2).toUpperCase();
    pdf.text(initial, x + size / 2, y + size / 2 - 4, { font: "F2", size: 12, align: "center" });
  }
}

function collectOrderRefs(invoice: Invoice): Array<{ label: string; value: string }> {
  const refs: Array<{ label: string; value: string }> = [];
  if (invoice.poNumber?.trim()) refs.push({ label: "N° Bon de Commande (PO)", value: invoice.poNumber.trim() });
  if (invoice.contractNumber?.trim()) refs.push({ label: "N° Contrat / Marché", value: invoice.contractNumber.trim() });
  if (invoice.vendorNumber?.trim()) refs.push({ label: "N° Fournisseur (Vendor ID)", value: invoice.vendorNumber.trim() });
  if (invoice.ltiNumber?.trim()) refs.push({ label: "Réf. LTI / Livraison", value: invoice.ltiNumber.trim() });
  if (invoice.invoiceType === "avoir" && invoice.originalInvoiceRef?.trim()) {
    refs.push({ label: "Facture d'origine", value: invoice.originalInvoiceRef.trim() });
  }
  if (invoice.invoiceType === "avoir" && invoice.avoirReason?.trim()) {
    refs.push({ label: "Motif", value: invoice.avoirReason.trim() });
  }
  if (invoice.invoiceType === "proforma" && invoice.proformaValidityDays) {
    refs.push({ label: "Validité", value: `${invoice.proformaValidityDays} jours` });
  }
  return refs;
}

function drawOrderRefsBox(
  pdf: PdfDocumentBuilder,
  invoice: Invoice,
  topY: number,
  leftX: number,
  rightX: number
): number {
  const refs = collectOrderRefs(invoice);
  if (refs.length === 0) return topY;

  const fullW = rightX - leftX;
  const rows = Math.ceil(refs.length / 2);
  const rowH = 12.5;
  const boxH = rows * rowH + 10;
  const boxBottomY = topY - boxH;

  pdf.setFillColor(0.97, 0.98, 0.99);
  pdf.rect(leftX, boxBottomY, fullW, boxH, "fill");
  pdf.setStrokeColor(0.84, 0.87, 0.91);
  pdf.setLineWidth(0.6);
  pdf.rect(leftX, boxBottomY, fullW, boxH, "stroke");

  const halfW = fullW / 2;
  refs.forEach((ref, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = leftX + 8 + col * halfW;
    const y = topY - 12 - row * rowH;
    pdf.setFillColor(0.38, 0.43, 0.50);
    const labelText = `${ref.label} : `;
    pdf.text(labelText, x, y, { font: "F2", size: 7.4 });
    const valueOffset = Math.min(halfW - 40, labelText.length * 3.9);
    pdf.setFillColor(0.06, 0.09, 0.16);
    pdf.text(ref.value.slice(0, 28), x + valueOffset, y, { font: "F4", size: 7.6 });
  });

  return boxBottomY - 10;
}

/**
 * Génère le binaire PDF officiel d'une facture selon le modèle choisi (tpl-1 | tpl-2 | tpl-3 | tpl-4)
 */
export function generateInvoicePdfBytes(
  invoice: Invoice,
  companyProfile?: CompanyProfile,
  logoImage?: PdfLogoImage | null
): Uint8Array {
  const pdf = new PdfDocumentBuilder();
  pdf.setLogoImage(logoImage || null);

  const company = companyProfile || invoice.company || buildNeutralFallbackCompany(invoice);
  const rawTpl = invoice.templateId || company.invoiceTemplateId || "tpl-1";
  const templateId = ["tpl-1", "tpl-2", "tpl-3", "tpl-4"].includes(rawTpl) ? rawTpl : "tpl-1";
  // Design sobre 100% monochrome (noir & blanc professionnel sans couleur)
  const accent: [number, number, number] = [0.09, 0.10, 0.12];
  const [accR, accG, accB] = accent;
  const fin = resolveFinancials(invoice);

  const items =
    invoice.items && invoice.items.length > 0
      ? invoice.items
      : [{ id: "1", description: "Prestation de services", quantity: 1, unitPrice: fin.subtotalHT, totalHT: fin.subtotalHT }];

  const legalLine = [
    company.rccm ? `RCCM : ${company.rccm}` : "",
    company.nif ? `NIF : ${company.nif}` : "",
  ]
    .filter(Boolean)
    .join("  |  ");
  const locationLine = [company.address, company.city, company.country].filter(Boolean).join(", ");
  const contactLine = [
    company.phone ? `Tél : ${company.phone}` : "",
    company.email || "",
  ]
    .filter(Boolean)
    .join("  |  ");

  // =========================================================================
  // MODÈLE 4 : ÉPURÉ / MINIMALISTE (Carte centrée avec bordures pointillées)
  // =========================================================================
  if (templateId === "tpl-4") {
    const leftX = 110;
    const rightX = 485;
    const cardW = rightX - leftX;
    const centerX = leftX + cardW / 2;

    // Cadre pointillé extérieur
    pdf.setStrokeColor(0.68, 0.72, 0.78);
    pdf.setLineWidth(0.9);
    pdf.setDash([4, 3]);
    pdf.rect(leftX - 16, 48, cardW + 32, 756, "stroke");
    pdf.setDash([]);

    let y = 786;

    // Logo centré si uploadé (avec marge propre)
    if (pdf.hasLogo()) {
      pdf.setFillColor(1, 1, 1);
      pdf.rect(centerX - 28, y - 44, 56, 44, "fill");
      pdf.drawLogoInBox(centerX - 26, y - 42, 52, 40);
      y -= 58;
    }

    // Nom & coordonnées centrés
    pdf.setFillColor(0.06, 0.09, 0.16);
    pdf.text((company.name || "Mon Entreprise").toUpperCase(), centerX, y, {
      font: "F2",
      size: 13,
      align: "center",
    });
    y -= 13;

    pdf.setFillColor(0.38, 0.44, 0.52);
    if (locationLine) {
      pdf.text(locationLine.slice(0, 62), centerX, y, { font: "F1", size: 8, align: "center" });
      y -= 11;
    }
    if (contactLine) {
      pdf.text(contactLine.slice(0, 62), centerX, y, { font: "F1", size: 8, align: "center" });
      y -= 11;
    }
    if (legalLine) {
      pdf.text(legalLine.slice(0, 62), centerX, y, { font: "F1", size: 8, align: "center" });
      y -= 11;
    }

    // Séparateur pointillé
    y -= 4;
    pdf.setStrokeColor(0.60, 0.65, 0.72);
    pdf.setDash([3, 3]);
    pdf.line(leftX, y, rightX, y);
    pdf.setDash([]);
    y -= 16;

    // Référence / Date / Client
    const refRows: Array<[string, string, boolean]> = [
      [invoice.invoiceType === "avoir" ? "AVOIR" : invoice.invoiceType === "proforma" ? "PROFORMA" : "FACTURE", invoice.number, true],
      ["Date", formatDateFR(invoice.issueDate), false],
      ["Client", invoice.clientName || "Client", true],
    ];
    if (invoice.object) refRows.push(["Objet", invoice.object.slice(0, 44), false]);
    for (const ref of collectOrderRefs(invoice)) {
      refRows.push([ref.label, ref.value.slice(0, 32), true]);
    }

    for (const [k, v, bold] of refRows) {
      pdf.setFillColor(0.42, 0.48, 0.56);
      pdf.text(k, leftX, y, { font: "F1", size: 8.5 });
      pdf.setFillColor(0.06, 0.09, 0.16);
      pdf.text(v, rightX, y, { font: bold ? "F2" : "F1", size: 8.5, align: "right" });
      y -= 13;
    }

    // Séparateur pointillé
    pdf.setStrokeColor(0.60, 0.65, 0.72);
    pdf.setDash([3, 3]);
    pdf.line(leftX, y + 3, rightX, y + 3);
    pdf.setDash([]);
    y -= 14;

    // Articles avec réductions commerciales/financières en cascade sous chaque ligne
    for (const it of items) {
      const calc = computeLineTotals(it);
      const hasReds = calc.reductions.length > 0;
      pdf.setFillColor(0.06, 0.09, 0.16);
      pdf.text((it.description || "Prestation").slice(0, 56), leftX, y, { font: "F2", size: 8.5 });
      y -= 11;
      const qtyDetail = `${it.quantity} x ${formatFCFA(it.unitPrice)}`;
      pdf.setFillColor(0.40, 0.45, 0.54);
      pdf.text(qtyDetail, leftX, y, { font: "F1", size: 8 });
      pdf.setFillColor(0.06, 0.09, 0.16);
      pdf.text(formatFCFA(hasReds ? calc.lineBrut : calc.lineNetHT), rightX, y, { font: "F4", size: 8.5, align: "right" });
      y -= 12;
      if (hasReds) {
        for (const red of calc.reductions) {
          pdf.setFillColor(0.38, 0.42, 0.48);
          pdf.text(
            red.type === "escompte" ? `  Escompte (${red.rate}%)` : `  Remise (${red.rate}%)`,
            leftX,
            y,
            { font: "F3", size: 7.6 }
          );
          pdf.text(`- ${formatFCFA(red.amount)}`, rightX, y, { font: "F4", size: 7.6, align: "right" });
          y -= 10.5;
          pdf.setFillColor(0.06, 0.09, 0.16);
          pdf.text(
            red.type === "escompte" ? "  Net financier" : "  Net commercial",
            leftX,
            y,
            { font: "F2", size: 7.6 }
          );
          pdf.text(formatFCFA(red.netAfter), rightX, y, { font: "F4", size: 7.6, align: "right" });
          y -= 11;
        }
      }
      y -= 3;
    }

    // Séparateur pointillé
    pdf.setStrokeColor(0.60, 0.65, 0.72);
    pdf.setDash([3, 3]);
    pdf.line(leftX, y + 4, rightX, y + 4);
    pdf.setDash([]);
    y -= 14;

    // Totaux complets en cascade — 100% MONOCHROME (avec remises lignes + remises cascade)
    const miniRows = buildMonochromeSummaryRows(fin);
    for (const row of miniRows) {
      pdf.setFillColor(row.bold ? 0.06 : 0.30, row.bold ? 0.07 : 0.32, row.bold ? 0.09 : 0.36);
      pdf.text(row.label.replace(" :", ""), leftX, y, { font: row.bold ? "F2" : "F1", size: 8.4 });
      pdf.text(row.value, rightX, y, { font: "F4", size: 8.4, align: "right" });
      y -= 12.5;
    }

    // Grand TOTAL sobre noir
    y -= 2;
    pdf.setStrokeColor(0.55, 0.58, 0.62);
    pdf.setDash([3, 3]);
    pdf.line(leftX, y + 10, rightX, y + 10);
    pdf.setDash([]);
    pdf.setFillColor(0.06, 0.07, 0.09);
    pdf.text(fin.netLabel.replace(" :", ""), leftX, y - 4, { font: "F2", size: 11 });
    pdf.text(formatFCFA(fin.netToPay), rightX, y - 4, { font: "F4", size: 11, align: "right" });
    y -= 20;

    // Arrêté en toutes lettres SOUS le total
    pdf.setStrokeColor(0.60, 0.65, 0.72);
    pdf.setDash([3, 3]);
    pdf.line(leftX, y + 8, rightX, y + 8);
    pdf.setDash([]);

    const capWords = fin.amountInWords.charAt(0).toUpperCase() + fin.amountInWords.slice(1);
    const wrapped = wrapText(`${fin.arretePrefix} ${capWords} (${fin.netToPay.toLocaleString("fr-FR")}) FCFA`, 62);
    pdf.setFillColor(0.18, 0.22, 0.30);
    wrapped.forEach((line) => {
      pdf.text(line, leftX, y - 6, { font: "F3", size: 8.2 });
      y -= 11;
    });

    y -= 10;
    pdf.setStrokeColor(0.60, 0.65, 0.72);
    pdf.setDash([3, 3]);
    pdf.line(leftX, y + 6, rightX, y + 6);
    pdf.setDash([]);

    // Pied de ticket & espace Signature & Cachet
    pdf.setFillColor(0.12, 0.16, 0.22);
    pdf.text("*** MERCI DE VOTRE CONFIANCE ***", centerX, y - 10, { font: "F2", size: 8.5, align: "center" });
    pdf.text("Signature & Cachet", centerX, y - 28, { font: "F2", size: 8.5, align: "center" });
    pdf.setStrokeColor(0.72, 0.76, 0.82);
    pdf.line(centerX - 55, y - 32, centerX + 55, y - 32);

    return pdf.buildPdf();
  }

  // =========================================================================
  // MODÈLE 3 : ENTREPRISE (Colonne latérale sombre à gauche)
  // =========================================================================
  if (templateId === "tpl-3") {
    const sideW = 168;
    const mainX = sideW + 18;
    const rightX = 562;
    const mainW = rightX - mainX;

    // Colonne latérale sombre pleine hauteur
    pdf.setFillColor(0.06, 0.09, 0.16);
    pdf.rect(0, 0, sideW, pdf.height, "fill");
    pdf.setFillColor(accR, accG, accB);
    pdf.rect(sideW, 0, 4, pdf.height, "fill");

    // Logo sur carte blanche dans la sidebar
    drawMonogramOrLogo(pdf, company, 22, 766, 46, accent);

    // Nom entreprise dans la sidebar
    let sy = 746;
    pdf.setFillColor(1, 1, 1);
    const compNameLines = wrapText((company.name || "Mon Entreprise").toUpperCase(), 20);
    compNameLines.forEach((line) => {
      pdf.text(line, 22, sy, { font: "F2", size: 10.5 });
      sy -= 13;
    });

    sy -= 12;
    pdf.setFillColor(1, 1, 1);
    pdf.text("ÉMETTEUR", 22, sy, { font: "F2", size: 7.5 });
    sy -= 12;

    pdf.setFillColor(0.78, 0.80, 0.84);
    const emitterLines: string[] = [];
    if (company.rccm) emitterLines.push(`RCCM : ${company.rccm}`);
    if (company.nif) emitterLines.push(`NIF : ${company.nif}`);
    if (company.address) emitterLines.push(...wrapText(company.address, 26));
    if (company.city || company.country) emitterLines.push([company.city, company.country].filter(Boolean).join(", "));
    if (company.phone) emitterLines.push(`Tél : ${company.phone}`);
    if (company.email) emitterLines.push(...wrapText(company.email, 26));
    emitterLines.forEach((l) => {
      pdf.text(l, 22, sy, { font: "F1", size: 7.8 });
      sy -= 11;
    });

    sy -= 14;
    pdf.setFillColor(1, 1, 1);
    pdf.text("FACTURÉ À", 22, sy, { font: "F2", size: 7.5 });
    sy -= 13;

    pdf.setFillColor(1, 1, 1);
    wrapText((invoice.clientName || "CLIENT").toUpperCase(), 22).forEach((l) => {
      pdf.text(l, 22, sy, { font: "F2", size: 9 });
      sy -= 12;
    });

    pdf.setFillColor(0.75, 0.79, 0.85);
    const clientLines: string[] = [];
    if (invoice.clientCity || invoice.clientAddress) {
      clientLines.push(...wrapText([invoice.clientAddress, invoice.clientCity].filter(Boolean).join(", "), 26));
    }
    if (invoice.clientPhone) clientLines.push(`Tél : ${invoice.clientPhone}`);
    if (invoice.clientEmail) clientLines.push(...wrapText(invoice.clientEmail, 26));
    clientLines.forEach((l) => {
      pdf.text(l, 22, sy, { font: "F1", size: 7.8 });
      sy -= 11;
    });

    // Colonne principale à droite
    let y = 796;
    pdf.setFillColor(0.45, 0.50, 0.58);
    pdf.text(fin.docTitle, mainX, y, { font: "F2", size: 8 });
    pdf.setFillColor(0.06, 0.09, 0.16);
    pdf.text(invoice.number, mainX, y - 16, { font: "F4", size: 15 });

    pdf.setFillColor(0.35, 0.40, 0.48);
    pdf.text(`Émise le : ${formatDateFR(invoice.issueDate)}`, rightX, y - 2, { font: "F1", size: 8, align: "right" });
    pdf.text(`Échéance : ${formatDateFR(invoice.dueDate)}`, rightX, y - 14, { font: "F1", size: 8, align: "right" });

    y -= 26;
    pdf.setStrokeColor(0.06, 0.09, 0.16);
    pdf.setLineWidth(1.4);
    pdf.line(mainX, y, rightX, y);
    y -= 16;

    if (invoice.object) {
      pdf.setFillColor(0.20, 0.25, 0.32);
      pdf.text(`Objet : ${invoice.object.slice(0, 62)}`, mainX, y, { font: "F3", size: 8.5 });
      y -= 14;
    }

    y = drawOrderRefsBox(pdf, invoice, y + 4, mainX, rightX);

    // Tableau articles (colonne principale)
    const tableTopY = y;
    pdf.setFillColor(0.06, 0.09, 0.16);
    pdf.rect(mainX, tableTopY - 18, mainW, 18, "fill");
    pdf.setFillColor(1, 1, 1);
    pdf.text("DÉSIGNATION", mainX + 8, tableTopY - 12, { font: "F2", size: 7.8 });
    pdf.text("QTÉ", mainX + 210, tableTopY - 12, { font: "F2", size: 7.8, align: "center" });
    pdf.text("P.U. HT", mainX + 286, tableTopY - 12, { font: "F2", size: 7.8, align: "right" });
    pdf.text("TOTAL HT", rightX - 6, tableTopY - 12, { font: "F2", size: 7.8, align: "right" });

    let rowY = tableTopY - 18;
    items.forEach((item, idx) => {
      const calc = computeLineTotals(item);
      const hasReds = calc.reductions.length > 0;
      const rowH = 20;
      rowY -= rowH;

      if (idx % 2 === 1) {
        pdf.setFillColor(0.97, 0.98, 0.99);
        pdf.rect(mainX, rowY, mainW, rowH, "fill");
      }
      pdf.setStrokeColor(0.88, 0.91, 0.94);
      pdf.setLineWidth(0.5);
      pdf.line(mainX, rowY, rightX, rowY);

      pdf.setFillColor(0.08, 0.12, 0.18);
      const desc = (item.description || "Prestation").slice(0, 36);
      pdf.text(desc, mainX + 8, rowY + 6, { font: "F2", size: 8 });

      pdf.setFillColor(0.20, 0.25, 0.32);
      pdf.text(String(item.quantity), mainX + 210, rowY + 6, { font: "F4", size: 8, align: "center" });
      pdf.text(formatFCFA(item.unitPrice).replace(" FCFA", ""), mainX + 286, rowY + 6, { font: "F4", size: 8, align: "right" });
      pdf.setFillColor(0.06, 0.09, 0.16);
      pdf.text(formatFCFA(hasReds ? calc.lineBrut : calc.lineNetHT), rightX - 6, rowY + 6, { font: "F4", size: 8, align: "right" });

      if (hasReds) {
        for (const red of calc.reductions) {
          rowY -= 14;
          pdf.setFillColor(0.97, 0.98, 0.99);
          pdf.rect(mainX, rowY, mainW, 14, "fill");
          pdf.setFillColor(0.35, 0.38, 0.42);
          pdf.text(
            red.type === "escompte" ? `Escompte (${red.rate}%)` : `Remise (${red.rate}%)`,
            mainX + 18,
            rowY + 4,
            { font: "F3", size: 7.4 }
          );
          pdf.text(`- ${formatFCFA(red.amount)}`, rightX - 6, rowY + 4, { font: "F4", size: 7.4, align: "right" });

          rowY -= 14;
          pdf.setFillColor(0.95, 0.96, 0.97);
          pdf.rect(mainX, rowY, mainW, 14, "fill");
          pdf.setStrokeColor(0.88, 0.91, 0.94);
          pdf.line(mainX, rowY, rightX, rowY);
          pdf.setFillColor(0.06, 0.09, 0.16);
          pdf.text(
            red.type === "escompte" ? "Net financier" : "Net commercial",
            mainX + 18,
            rowY + 4,
            { font: "F2", size: 7.4 }
          );
          pdf.text(formatFCFA(red.netAfter), rightX - 6, rowY + 4, { font: "F4", size: 7.4, align: "right" });
        }
      }
    });

    pdf.setStrokeColor(0.80, 0.84, 0.90);
    pdf.rect(mainX, rowY, mainW, tableTopY - rowY, "stroke");

    // Totaux (carte sombre)
    const belowTotalsY = drawFinancialSummaryBlock(pdf, fin, rowY - 14, mainX + 148, rightX - 8, accent, true);

    // Arrêté en toutes lettres SOUS les totaux + Signature
    drawArreteAndSignature(pdf, fin, belowTotalsY, mainX, rightX);
    drawFooter(pdf, mainX, rightX);

    return pdf.buildPdf();
  }

  // =========================================================================
  // MODÈLE 2 : MODERNE (Bandeau supérieur coloré + 2 cartes Émetteur/Client)
  // =========================================================================
  if (templateId === "tpl-2") {
    const leftX = 36;
    const rightX = 559;
    const fullW = rightX - leftX;

    // Grand bandeau supérieur coloré
    const bannerH = 92;
    const bannerY = pdf.height - bannerH;
    pdf.setFillColor(accR, accG, accB);
    pdf.rect(0, bannerY, pdf.width, bannerH, "fill");

    // Logo sur carte blanche
    drawMonogramOrLogo(pdf, company, leftX, bannerY + 21, 50, accent);

    // Nom entreprise en blanc
    pdf.setFillColor(1, 1, 1);
    pdf.text((company.name || "Mon Entreprise").toUpperCase(), leftX + 62, bannerY + 54, { font: "F2", size: 14 });
    if (legalLine) {
      pdf.setFillColor(0.92, 0.95, 0.96);
      pdf.text(legalLine, leftX + 62, bannerY + 38, { font: "F1", size: 8 });
    }
    if (company.tagline) {
      pdf.setFillColor(0.92, 0.95, 0.96);
      pdf.text(company.tagline.slice(0, 52), leftX + 62, bannerY + 26, { font: "F3", size: 8 });
    }

    // Cartouche facture à droite du bandeau
    const metaW = 175;
    const metaX = rightX - metaW;
    pdf.setFillColor(0.06, 0.09, 0.16);
    pdf.rect(metaX, bannerY + 16, metaW, 60, "fill");
    pdf.setFillColor(0.85, 0.89, 0.94);
    pdf.text(fin.docTitle, metaX + 12, bannerY + 62, { font: "F2", size: 7.8 });
    pdf.setFillColor(1, 1, 1);
    pdf.text(invoice.number, metaX + 12, bannerY + 46, { font: "F4", size: 12 });
    pdf.setFillColor(0.78, 0.83, 0.88);
    pdf.text(`Émise le : ${formatDateFR(invoice.issueDate)}`, metaX + 12, bannerY + 32, { font: "F1", size: 7.5 });
    pdf.text(`Échéance : ${formatDateFR(invoice.dueDate)}`, metaX + 12, bannerY + 22, { font: "F1", size: 7.5 });

    // Deux cartes côte à côte : ÉMETTEUR et CLIENT
    const cardsTopY = bannerY - 16;
    const cardH = 62;
    const cardW = (fullW - 14) / 2;
    const cardsBottomY = cardsTopY - cardH;

    // Carte Émetteur
    pdf.setFillColor(0.97, 0.98, 0.99);
    pdf.rect(leftX, cardsBottomY, cardW, cardH, "fill");
    pdf.setFillColor(accR, accG, accB);
    pdf.rect(leftX, cardsBottomY, 3.5, cardH, "fill");

    pdf.setFillColor(0.45, 0.50, 0.58);
    pdf.text("ÉMETTEUR", leftX + 12, cardsTopY - 12, { font: "F2", size: 7.5 });
    pdf.setFillColor(0.06, 0.09, 0.16);
    pdf.text((company.name || "Mon Entreprise").slice(0, 38), leftX + 12, cardsTopY - 25, { font: "F2", size: 9.5 });
    pdf.setFillColor(0.35, 0.40, 0.48);
    if (locationLine) {
      pdf.text(locationLine.slice(0, 44), leftX + 12, cardsTopY - 37, { font: "F1", size: 7.8 });
    }
    if (contactLine) {
      pdf.text(contactLine.slice(0, 44), leftX + 12, cardsTopY - 48, { font: "F1", size: 7.8 });
    }

    // Carte Client
    const rightCardX = leftX + cardW + 14;
    pdf.setFillColor(0.97, 0.98, 0.99);
    pdf.rect(rightCardX, cardsBottomY, cardW, cardH, "fill");
    pdf.setStrokeColor(0.86, 0.89, 0.93);
    pdf.setLineWidth(0.7);
    pdf.rect(rightCardX, cardsBottomY, cardW, cardH, "stroke");

    pdf.setFillColor(0.45, 0.50, 0.58);
    pdf.text("CLIENT DESTINATAIRE", rightCardX + 12, cardsTopY - 12, { font: "F2", size: 7.5 });
    pdf.setFillColor(0.06, 0.09, 0.16);
    pdf.text((invoice.clientName || "CLIENT").slice(0, 38), rightCardX + 12, cardsTopY - 25, { font: "F2", size: 9.5 });
    pdf.setFillColor(0.35, 0.40, 0.48);
    const cLoc = [invoice.clientAddress, invoice.clientCity].filter(Boolean).join(", ");
    if (cLoc) pdf.text(cLoc.slice(0, 44), rightCardX + 12, cardsTopY - 37, { font: "F1", size: 7.8 });
    const cContact = [invoice.clientPhone ? `Tél : ${invoice.clientPhone}` : "", invoice.clientEmail || ""].filter(Boolean).join(" · ");
    if (cContact) pdf.text(cContact.slice(0, 44), rightCardX + 12, cardsTopY - 48, { font: "F1", size: 7.8 });

    let currentY = cardsBottomY - 14;
    if (invoice.object) {
      pdf.setFillColor(0.20, 0.25, 0.32);
      pdf.text(`Objet : ${invoice.object.slice(0, 82)}`, leftX, currentY, { font: "F3", size: 8.5 });
      currentY -= 12;
    }

    currentY = drawOrderRefsBox(pdf, invoice, currentY + 4, leftX, rightX);

    // Tableau à en-tête coloré (accentColor)
    const tableTopY = currentY - 2;
    pdf.setFillColor(accR, accG, accB);
    pdf.rect(leftX, tableTopY - 19, fullW, 19, "fill");

    pdf.setFillColor(1, 1, 1);
    pdf.text("DÉSIGNATION DES PRESTATIONS", leftX + 10, tableTopY - 12.5, { font: "F2", size: 8 });
    pdf.text("QTÉ", 330, tableTopY - 12.5, { font: "F2", size: 8, align: "center" });
    pdf.text("PRIX UNIT. HT", 435, tableTopY - 12.5, { font: "F2", size: 8, align: "right" });
    pdf.text("MONTANT HT", rightX - 10, tableTopY - 12.5, { font: "F2", size: 8, align: "right" });

    let rowY = tableTopY - 19;
    items.forEach((item, idx) => {
      const calc = computeLineTotals(item);
      const hasReds = calc.reductions.length > 0;
      const rowH = 20;
      rowY -= rowH;

      if (idx % 2 === 1) {
        pdf.setFillColor(0.97, 0.98, 0.99);
        pdf.rect(leftX, rowY, fullW, rowH, "fill");
      }
      pdf.setStrokeColor(0.90, 0.92, 0.95);
      pdf.setLineWidth(0.5);
      pdf.line(leftX, rowY, rightX, rowY);

      pdf.setFillColor(0.10, 0.14, 0.20);
      pdf.text((item.description || "Prestation").slice(0, 52), leftX + 10, rowY + 6, { font: "F1", size: 8.5 });
      pdf.setFillColor(0.22, 0.27, 0.34);
      pdf.text(String(item.quantity), 330, rowY + 6, { font: "F4", size: 8.5, align: "center" });
      pdf.text(formatFCFA(item.unitPrice).replace(" FCFA", ""), 435, rowY + 6, { font: "F4", size: 8.5, align: "right" });
      pdf.setFillColor(0.06, 0.09, 0.16);
      pdf.text(formatFCFA(hasReds ? calc.lineBrut : calc.lineNetHT), rightX - 10, rowY + 6, { font: "F4", size: 8.5, align: "right" });

      if (hasReds) {
        for (const red of calc.reductions) {
          rowY -= 14;
          pdf.setFillColor(0.97, 0.98, 0.99);
          pdf.rect(leftX, rowY, fullW, 14, "fill");
          pdf.setFillColor(0.35, 0.38, 0.42);
          pdf.text(
            red.type === "escompte" ? `Escompte (${red.rate}%)` : `Remise (${red.rate}%)`,
            leftX + 22,
            rowY + 4,
            { font: "F3", size: 7.6 }
          );
          pdf.text(`- ${formatFCFA(red.amount)}`, rightX - 10, rowY + 4, { font: "F4", size: 7.6, align: "right" });

          rowY -= 14;
          pdf.setFillColor(0.95, 0.96, 0.97);
          pdf.rect(leftX, rowY, fullW, 14, "fill");
          pdf.setStrokeColor(0.90, 0.92, 0.95);
          pdf.line(leftX, rowY, rightX, rowY);
          pdf.setFillColor(0.06, 0.09, 0.16);
          pdf.text(
            red.type === "escompte" ? "Net financier" : "Net commercial",
            leftX + 22,
            rowY + 4,
            { font: "F2", size: 7.6 }
          );
          pdf.text(formatFCFA(red.netAfter), rightX - 10, rowY + 4, { font: "F4", size: 7.6, align: "right" });
        }
      }
    });

    pdf.setStrokeColor(0.85, 0.88, 0.92);
    pdf.rect(leftX, rowY, fullW, tableTopY - rowY, "stroke");

    // Totaux en cascade à droite
    const belowTotalsY = drawFinancialSummaryBlock(pdf, fin, rowY - 14, 326, rightX - 8, accent, false);

    // Arrêté SOUS les totaux + Signature
    drawArreteAndSignature(pdf, fin, belowTotalsY, leftX, rightX);
    drawFooter(pdf, leftX, rightX);

    return pdf.buildPdf();
  }

  // =========================================================================
  // MODÈLE 1 PAR DÉFAUT : STANDARD (Classique OHADA)
  // =========================================================================
  const leftX = 36;
  const rightX = 559;
  const fullW = rightX - leftX;

  // Bande supérieure aux couleurs de l'entreprise
  pdf.setFillColor(accR, accG, accB);
  pdf.rect(0, 834, pdf.width, 8, "fill");

  const startY = 808;

  // Logo officiel (ou monogramme si aucun logo)
  drawMonogramOrLogo(pdf, company, leftX, startY - 38, 42, accent);

  // Nom entreprise & Mentions légales
  pdf.setFillColor(0.06, 0.09, 0.16);
  pdf.text(company.name || "Mon Entreprise", 86, startY - 6, { font: "F2", size: 13 });

  pdf.setFillColor(0.38, 0.44, 0.52);
  let metaLineY = startY - 18;
  if (legalLine) {
    pdf.text(legalLine, 86, metaLineY, { font: "F1", size: 8 });
    metaLineY -= 10;
  }
  const fullContact = [locationLine, contactLine].filter(Boolean).join("  -  ");
  if (fullContact) {
    pdf.text(fullContact.slice(0, 62), 86, metaLineY, { font: "F1", size: 8 });
  }

  // Carte Métadonnées Facture (en haut à droite)
  const metaBoxX = 358;
  const metaBoxW = rightX - metaBoxX;
  const metaBoxY = startY - 44;
  const metaBoxH = 50;

  pdf.setFillColor(0.97, 0.98, 0.99);
  pdf.rect(metaBoxX, metaBoxY, metaBoxW, metaBoxH, "fill");
  pdf.setStrokeColor(0.86, 0.89, 0.93);
  pdf.setLineWidth(0.8);
  pdf.rect(metaBoxX, metaBoxY, metaBoxW, metaBoxH, "stroke");

  pdf.setFillColor(accR, accG, accB);
  pdf.text(fin.docTitle, metaBoxX + 12, metaBoxY + 36, { font: "F2", size: 8.5 });

  pdf.setFillColor(0.06, 0.09, 0.16);
  pdf.text(invoice.number, metaBoxX + 12, metaBoxY + 22, { font: "F4", size: 11.5 });

  pdf.setFillColor(0.38, 0.44, 0.52);
  pdf.text(`Émise le : ${formatDateFR(invoice.issueDate)}`, metaBoxX + 12, metaBoxY + 10, { font: "F1", size: 7.5 });
  pdf.text(`Échéance : ${formatDateFR(invoice.dueDate)}`, metaBoxX + 106, metaBoxY + 10, { font: "F1", size: 7.5 });

  // Bloc Destinataire (Client)
  const clientBoxY = 708;
  const clientBoxH = 46;
  pdf.setFillColor(1, 1, 1);
  pdf.rect(leftX, clientBoxY, fullW, clientBoxH, "fill");
  pdf.setStrokeColor(0.88, 0.90, 0.94);
  pdf.rect(leftX, clientBoxY, fullW, clientBoxH, "stroke");

  pdf.setFillColor(accR, accG, accB);
  pdf.text("CLIENT DESTINATAIRE (DOIT)", leftX + 10, clientBoxY + 33, { font: "F2", size: 7.5 });

  pdf.setFillColor(0.06, 0.09, 0.16);
  pdf.text(invoice.clientName || "CLIENT", leftX + 10, clientBoxY + 18, { font: "F2", size: 11 });

  pdf.setFillColor(0.38, 0.44, 0.52);
  const clientDetails = [
    [invoice.clientAddress, invoice.clientCity].filter(Boolean).join(", "),
    invoice.clientPhone ? `Tél : ${invoice.clientPhone}` : "",
    invoice.clientEmail || "",
  ]
    .filter(Boolean)
    .join("   |   ");
  if (clientDetails) {
    pdf.text(clientDetails.slice(0, 95), leftX + 10, clientBoxY + 7, { font: "F1", size: 8 });
  }

  let currentY = clientBoxY - 14;
  if (invoice.object) {
    pdf.setFillColor(0.2, 0.25, 0.32);
    pdf.text(`Objet / Désignation : ${invoice.object.slice(0, 82)}`, leftX, currentY, { font: "F3", size: 8.5 });
    currentY -= 12;
  }

  currentY = drawOrderRefsBox(pdf, invoice, currentY + 4, leftX, rightX);

  // Tableau des lignes
  const tableTopY = currentY - 4;
  const colX = {
    desc: leftX + 10,
    qty: 330,
    unitPrice: 432,
    totalHT: rightX - 10,
  };

  pdf.setFillColor(0.06, 0.09, 0.16);
  pdf.rect(leftX, tableTopY - 18, fullW, 18, "fill");

  pdf.setFillColor(1, 1, 1);
  pdf.text("DÉSIGNATION / PRESTATION", colX.desc, tableTopY - 12, { font: "F2", size: 8 });
  pdf.text("QTÉ", colX.qty, tableTopY - 12, { font: "F2", size: 8, align: "center" });
  pdf.text("P.U. HT (FCFA)", colX.unitPrice, tableTopY - 12, { font: "F2", size: 8, align: "right" });
  pdf.text("TOTAL HT (FCFA)", colX.totalHT, tableTopY - 12, { font: "F2", size: 8, align: "right" });

  let rowY = tableTopY - 18;
  items.forEach((item, index) => {
    const calc = computeLineTotals(item);
    const hasReds = calc.reductions.length > 0;
    const rowH = 20;
    rowY -= rowH;

    if (index % 2 === 0) {
      pdf.setFillColor(0.98, 0.99, 1.0);
      pdf.rect(leftX, rowY, fullW, rowH, "fill");
    }

    pdf.setStrokeColor(0.91, 0.93, 0.96);
    pdf.setLineWidth(0.5);
    pdf.line(leftX, rowY, rightX, rowY);

    pdf.setFillColor(0.12, 0.16, 0.22);
    const truncatedDesc = (item.description || "Prestation").length > 52
      ? item.description.substring(0, 49) + "..."
      : item.description || "Prestation";
    pdf.text(truncatedDesc, colX.desc, rowY + 6, { font: "F1", size: 8.5 });

    pdf.setFillColor(0.2, 0.25, 0.3);
    pdf.text(String(item.quantity), colX.qty, rowY + 6, { font: "F4", size: 8.5, align: "center" });
    pdf.text(formatFCFA(item.unitPrice).replace(" FCFA", ""), colX.unitPrice, rowY + 6, { font: "F4", size: 8.5, align: "right" });

    pdf.setFillColor(0.06, 0.09, 0.16);
    pdf.text(formatFCFA(hasReds ? calc.lineBrut : calc.lineNetHT), colX.totalHT, rowY + 6, { font: "F4", size: 8.5, align: "right" });

    if (hasReds) {
      for (const red of calc.reductions) {
        rowY -= 14;
        pdf.setFillColor(0.97, 0.98, 0.99);
        pdf.rect(leftX, rowY, fullW, 14, "fill");
        pdf.setFillColor(0.35, 0.38, 0.42);
        pdf.text(
          red.type === "escompte" ? `Escompte (${red.rate}%)` : `Remise (${red.rate}%)`,
          colX.desc + 12,
          rowY + 4,
          { font: "F3", size: 7.6 }
        );
        pdf.text(`- ${formatFCFA(red.amount)}`, colX.totalHT, rowY + 4, { font: "F4", size: 7.6, align: "right" });

        rowY -= 14;
        pdf.setFillColor(0.95, 0.96, 0.97);
        pdf.rect(leftX, rowY, fullW, 14, "fill");
        pdf.setStrokeColor(0.91, 0.93, 0.96);
        pdf.line(leftX, rowY, rightX, rowY);
        pdf.setFillColor(0.06, 0.09, 0.16);
        pdf.text(
          red.type === "escompte" ? "Net financier" : "Net commercial",
          colX.desc + 12,
          rowY + 4,
          { font: "F2", size: 7.6 }
        );
        pdf.text(formatFCFA(red.netAfter), colX.totalHT, rowY + 4, { font: "F4", size: 7.6, align: "right" });
      }
    }
  });

  pdf.setStrokeColor(0.85, 0.88, 0.92);
  pdf.rect(leftX, rowY, fullW, tableTopY - rowY, "stroke");

  // Récapitulatif financier complet en cascade à droite
  const belowTotalsY = drawFinancialSummaryBlock(pdf, fin, rowY - 14, 326, rightX - 8, accent, false);

  // Arrêté de somme en toutes lettres EN DESSOUS du total + Signature & Cachet
  drawArreteAndSignature(pdf, fin, belowTotalsY, leftX, rightX);
  drawFooter(pdf, leftX, rightX);

  return pdf.buildPdf();
}

export function generateInvoicePdfBlob(
  invoice: Invoice,
  companyProfile?: CompanyProfile,
  logoImage?: PdfLogoImage | null
): Blob {
  const bytes = generateInvoicePdfBytes(invoice, companyProfile, logoImage);
  return new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
}

export async function generateInvoicePdfBlobAsync(
  invoice: Invoice,
  companyProfile?: CompanyProfile
): Promise<Blob> {
  const company = companyProfile || invoice.company || buildNeutralFallbackCompany(invoice);
  const logoImg = await loadLogoAsJpeg(company.logoUrl);
  return generateInvoicePdfBlob(invoice, company, logoImg);
}

export function generateInvoicePdfFile(
  invoice: Invoice,
  companyProfile?: CompanyProfile,
  logoImage?: PdfLogoImage | null
): File {
  const blob = generateInvoicePdfBlob(invoice, companyProfile, logoImage);
  const cleanNumber = invoice.number.replace(/[^a-zA-Z0-9_-]/g, "_");
  const fileName = `Facture_${cleanNumber}.pdf`;
  return new File([blob], fileName, { type: "application/pdf" });
}

export async function generateInvoicePdfFileAsync(
  invoice: Invoice,
  companyProfile?: CompanyProfile
): Promise<File> {
  const company = companyProfile || invoice.company || buildNeutralFallbackCompany(invoice);
  const logoImg = await loadLogoAsJpeg(company.logoUrl);
  return generateInvoicePdfFile(invoice, company, logoImg);
}

/**
 * Déclenche le téléchargement immédiat du fichier PDF (avec logo réel & modèle exact choisi)
 */
export async function downloadInvoicePdf(
  invoice: Invoice,
  companyProfile?: CompanyProfile
): Promise<void> {
  if (typeof window === "undefined") return;
  const company = companyProfile || invoice.company || buildNeutralFallbackCompany(invoice);
  const blob = await generateInvoicePdfBlobAsync(invoice, company);
  const cleanNumber = invoice.number.replace(/[^a-zA-Z0-9_-]/g, "_");
  const fileName = `Facture_${cleanNumber}.pdf`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
