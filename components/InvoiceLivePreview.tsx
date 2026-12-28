"use client";

import React from "react";
import { Invoice, InvoiceItem, CompanyProfile, InvoiceType, PaymentMethodType, CascadeDiscountStep } from "@/lib/mock-data";
import { formatFCFA, formatDateFR, numberToFrenchWords, computeLineTotals } from "@/lib/money";
import { getInvoiceDocLabels } from "@/lib/invoice-i18n";

interface InvoiceLivePreviewProps {
  invoice: Partial<Invoice>;
  company?: CompanyProfile;
  companyName?: string;
  isCompact?: boolean;
  onUploadStamp?: (dataUrl: string) => void;
  onSelectPaymentMethod?: (method: PaymentMethodType) => void;
  templateId?: string; // "tpl-1" | "tpl-2" | "tpl-3" | "tpl-4"
  accentColor?: string;
  showStamp?: boolean;
  showBankDetails?: boolean;
  showLegalMentions?: boolean;
  customFile?: { name: string; size: string; previewUrl?: string; mime?: string } | null;
}

export default function InvoiceLivePreview({
  invoice,
  company: propCompany,
  companyName,
  isCompact = false,
  templateId,
}: InvoiceLivePreviewProps) {
  // La facture reste toujours en français (espace OHADA) quelle que soit la langue de l'interface
  const L = getInvoiceDocLabels("fr");

  const activeCompany: CompanyProfile = propCompany || invoice.company || {
    id: "comp-empty",
    name: companyName || "Mon Entreprise",
    country: "Niger",
    city: "",
    defaultTaxRate: 19,
    invoiceTemplateId: "tpl-1",
    showStamp: false,
    showStampOnInvoice: false,
  };

  // Uniquement les 4 modèles professionnels standards — design sobre SANS COULEUR (noir & blanc)
  const rawTemplate = templateId || activeCompany.invoiceTemplateId || "tpl-1";
  const currentTemplate = ["tpl-1", "tpl-2", "tpl-3", "tpl-4"].includes(rawTemplate)
    ? rawTemplate
    : "tpl-1";

  const invoiceType: InvoiceType = invoice.invoiceType || "doit";
  const number = invoice.number || "FAC-2026-0001";
  const clientName = invoice.clientName || L.clientRecipient;
  const clientContactPerson = (invoice as any).clientContactPerson || "";
  const clientNif = (invoice as any).clientNif || "";
  const clientPhone = invoice.clientPhone || "";
  const clientEmail = invoice.clientEmail || "";
  const clientCity = invoice.clientCity || "";
  const clientAddress = invoice.clientAddress || "";
  const issueDate = invoice.issueDate || new Date().toISOString().split("T")[0];
  const dueDate = invoice.dueDate || "";
  const object = invoice.object || "";

  // Références Bon de Commande / Marché / Livraison / Avoir / Proforma
  const poNumber = (invoice.poNumber || "").trim();
  const contractNumber = (invoice.contractNumber || "").trim();
  const vendorNumber = (invoice.vendorNumber || "").trim();
  const ltiNumber = (invoice.ltiNumber || "").trim();
  const originalInvoiceRef = (invoice.originalInvoiceRef || "").trim();
  const avoirReason = (invoice.avoirReason || "").trim();
  const proformaValidityDays =
    invoiceType === "proforma" && invoice.proformaValidityDays
      ? invoice.proformaValidityDays
      : undefined;

  const orderRefs: Array<{ label: string; value: string }> = [
    ...(poNumber ? [{ label: L.poRef, value: poNumber }] : []),
    ...(contractNumber ? [{ label: L.contractRef, value: contractNumber }] : []),
    ...(vendorNumber ? [{ label: L.vendorRef, value: vendorNumber }] : []),
    ...(ltiNumber ? [{ label: L.ltiRef, value: ltiNumber }] : []),
    ...(invoiceType === "avoir" && originalInvoiceRef
      ? [{ label: L.origInvoiceRef, value: originalInvoiceRef }]
      : []),
    ...(invoiceType === "avoir" && avoirReason
      ? [{ label: L.avoirReasonRef, value: avoirReason }]
      : []),
    ...(proformaValidityDays
      ? [{ label: L.validityRef, value: `${proformaValidityDays} ${L.daysSuffix}` }]
      : []),
  ];

  const items =
    invoice.items && invoice.items.length > 0
      ? invoice.items
      : [
          {
            id: "demo-1",
            description: "Prestation d'ingénierie & Déploiement technique",
            quantity: 1,
            unitPrice: 7500000,
            totalHT: 7500000,
          },
          {
            id: "demo-2",
            description: "Fourniture d'équipements certifiés OHADA",
            quantity: 2,
            unitPrice: 1500000,
            totalHT: 3000000,
          },
        ];

  // Calcul détaillé par ligne (avec réductions commerciales et financières propres à chaque ligne en cascade)
  const computedLines = items.map((it) => ({
    item: it,
    calc: computeLineTotals(it),
  }));

  const sumLinesNetHT = computedLines.reduce((acc, entry) => acc + entry.calc.lineNetHT, 0);
  const rawSubtotalHT = invoice.subtotalHT ?? sumLinesNetHT;

  const discountPercent = invoice.discountPercent || 0;
  const secondDiscountPercent = invoice.secondDiscountPercent || 0;

  const cascadeSteps: CascadeDiscountStep[] = (() => {
    if (invoice.cascadeDiscounts && invoice.cascadeDiscounts.length > 0) {
      return invoice.cascadeDiscounts;
    }
    const steps: CascadeDiscountStep[] = [];
    let running = rawSubtotalHT;
    if (discountPercent > 0) {
      const a1 =
        invoice.secondDiscountAmount !== undefined && invoice.discountAmount !== undefined
          ? Math.max(0, invoice.discountAmount - invoice.secondDiscountAmount)
          : Math.round((running * discountPercent) / 100);
      running = Math.max(0, running - a1);
      steps.push({ rate: discountPercent, amount: a1, netAfter: running });
    }
    if (secondDiscountPercent > 0) {
      const a2 = invoice.secondDiscountAmount ?? Math.round((running * secondDiscountPercent) / 100);
      running = Math.max(0, running - a2);
      steps.push({ rate: secondDiscountPercent, amount: a2, netAfter: running });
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
      : invoice.netCommercial ?? Math.max(0, rawSubtotalHT - discountAmount);

  const transportAmount = Math.max(0, Math.round(Number(invoice.transportAmount) || 0));
  const baseForEscompte = netCommercial + transportAmount;

  const escomptePercent = invoice.escomptePercent || 0;
  const escompteAmount =
    invoice.escompteAmount ??
    (escomptePercent > 0 ? Math.round((baseForEscompte * escomptePercent) / 100) : 0);
  const netFinancier =
    invoice.netFinancier ?? Math.max(0, baseForEscompte - escompteAmount);

  const advanceAmount = invoice.advanceAmount || 0;
  const taxableHT =
    invoice.taxableHT ?? Math.max(0, netFinancier - advanceAmount);

  const taxRate = invoice.taxRate ?? 19;
  const taxAmount =
    invoice.taxAmount ?? Math.round((taxableHT * taxRate) / 100);

  const totalTTC = invoice.totalTTC ?? taxableHT + taxAmount;
  const consignationAmount = invoice.consignationAmount || 0;
  const precompteRate = invoice.precompteRate || invoice.isbRate || 0;
  const precompteAmount =
    invoice.precompteAmount ??
    invoice.isbAmount ??
    (precompteRate > 0 ? Math.round((totalTTC * precompteRate) / 100) : 0);
  const netToPay =
    invoice.netToPay ??
    Math.max(0, totalTTC - precompteAmount + consignationAmount);

  const wordsAmount = numberToFrenchWords(netToPay || totalTTC);

  const companyInitials =
    activeCompany.shortName ||
    (activeCompany.name || "AM")
      .split(" ")
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase();

  const docTitle =
    invoiceType === "avoir"
      ? L.docAvoir
      : invoiceType === "proforma"
      ? L.docProforma
      : L.docDoit;

  const netLabel =
    invoiceType === "avoir"
      ? L.netAvoir
      : invoiceType === "proforma"
      ? L.netProforma
      : L.netDoit;

  const renderOrderRefsBlock = (variant: "standard" | "minimal" = "standard") => {
    if (orderRefs.length === 0) return null;
    if (variant === "minimal") {
      return (
        <div className="py-2 text-[10px] sm:text-[10.5px] border-b border-dashed border-slate-400 space-y-0.5">
          {orderRefs.map((ref) => (
            <div key={ref.label} className="flex justify-between gap-2">
              <span className="text-slate-600 shrink-0">{ref.label}</span>
              <span className="font-bold text-slate-950 text-right break-all">{ref.value}</span>
            </div>
          ))}
        </div>
      );
    }
    return (
      <div className="p-2.5 sm:p-3 bg-slate-50 rounded-lg border border-slate-200">
        <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-[9.5px] sm:text-[11px]">
          {orderRefs.map((ref) => (
            <div key={ref.label} className="flex flex-wrap items-baseline justify-between sm:justify-start gap-x-1.5 min-w-0">
              <span className="text-slate-500 font-semibold whitespace-nowrap">{ref.label} :</span>
              <span className="font-mono font-bold text-slate-950 break-all">{ref.value}</span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Helper : rendu des lignes d'articles + leurs réductions en cascade directement sous chaque ligne
  const renderTableItemRows = (
    variant: "tpl-1" | "tpl-2" | "tpl-3"
  ) =>
    computedLines.map(({ item: it, calc }, idx) => {
      const hasReds = calc.reductions.length > 0;
      const cellBorder = variant === "tpl-1" ? "border-r border-slate-200" : "";
      const stripeClass =
        variant === "tpl-2"
          ? idx % 2 === 1
            ? "bg-slate-50"
            : "bg-white"
          : variant === "tpl-3"
          ? idx % 2 === 0
            ? "bg-white"
            : "bg-slate-50"
          : "bg-white";
      return (
        <React.Fragment key={it.id}>
          <tr className={stripeClass}>
            <td className={`py-1.5 px-2 ${cellBorder} font-medium text-slate-900 break-words`}>
              {it.description}
            </td>
            <td className={`py-1.5 px-1 text-center ${cellBorder} font-mono text-slate-800`}>
              {it.quantity}
            </td>
            <td className={`py-1.5 px-1.5 text-right ${cellBorder} font-mono text-slate-800 break-words`}>
              {formatFCFA(it.unitPrice)}
            </td>
            <td className="py-1.5 px-2 text-right font-mono font-bold text-slate-950 break-words">
              {formatFCFA(hasReds ? calc.lineBrut : calc.lineNetHT)}
            </td>
          </tr>
          {hasReds &&
            calc.reductions.map((red, rIdx) => (
              <React.Fragment key={`${it.id}-red-${rIdx}`}>
                <tr className="bg-slate-50/70 text-[9.5px] sm:text-[10.5px]">
                  <td
                    colSpan={3}
                    className={`py-1 pl-4 pr-2 ${cellBorder} text-slate-600 italic`}
                  >
                    {red.type === "escompte"
                      ? `${L.cashDiscount} (${red.rate}%)`
                      : `${L.discount} (${red.rate}%)`}
                  </td>
                  <td className="py-1 px-2 text-right font-mono text-slate-700 whitespace-nowrap">
                    - {formatFCFA(red.amount)}
                  </td>
                </tr>
                <tr className="bg-slate-50 text-[9.5px] sm:text-[10.5px]">
                  <td
                    colSpan={3}
                    className={`py-1 pl-4 pr-2 ${cellBorder} font-bold text-slate-900`}
                  >
                    {red.type === "escompte" ? L.netFinancial : L.netCommercial}
                  </td>
                  <td className="py-1 px-2 text-right font-mono font-bold text-slate-950 whitespace-nowrap">
                    {formatFCFA(red.netAfter)}
                  </td>
                </tr>
              </React.Fragment>
            ))}
        </React.Fragment>
      );
    });

  // Lignes du décompte comptable OHADA (ordre exact de référence, sans remise de ligne mélangée au brut)
  const buildFinancialRows = () => {
    const rows: Array<{
      label: string;
      value: string;
      bold?: boolean;
      highlight?: boolean;
      divider?: boolean;
    }> = [];

    rows.push({ label: L.grossHT, value: formatFCFA(rawSubtotalHT) });

    // Remises globales en cascade (1ère, 2ème, 3ème...)
    cascadeSteps.forEach((step, idx) => {
      const isLast = idx === cascadeSteps.length - 1;
      rows.push({
        label: L.discountStepLabel(idx, cascadeSteps.length, step.rate),
        value: `- ${formatFCFA(step.amount)}`,
      });
      rows.push({
        label: isLast ? `${L.netCommercial} :` : L.netCommercialPrefix(idx + 1),
        value: formatFCFA(step.netAfter),
        bold: true,
      });
    });

    if (transportAmount > 0) {
      rows.push({
        label: L.transport,
        value: `+ ${formatFCFA(transportAmount)}`,
      });
    }

    if (escompteAmount > 0) {
      rows.push({
        label: `${L.cashDiscount} (${escomptePercent}%) :`,
        value: `- ${formatFCFA(escompteAmount)}`,
      });
      rows.push({
        label: `${L.netFinancial} :`,
        value: formatFCFA(netFinancier),
        bold: true,
      });
    }

    if (advanceAmount > 0) {
      rows.push({
        label: L.advance,
        value: `- ${formatFCFA(advanceAmount)}`,
      });
    }

    if (discountAmount > 0 || transportAmount > 0 || escompteAmount > 0 || advanceAmount > 0) {
      rows.push({
        label: L.taxableHT,
        value: formatFCFA(taxableHT),
        bold: true,
        divider: true,
      });
    }

    rows.push({
      label: `${L.vat} (${taxRate}%) :`,
      value: taxAmount > 0 ? `+ ${formatFCFA(taxAmount)}` : "0 FCFA",
    });

    rows.push({
      label: L.totalTTC,
      value: formatFCFA(totalTTC),
      bold: true,
      divider: true,
    });

    if (precompteAmount > 0) {
      rows.push({
        label: `${L.withholding} (${precompteRate}%) :`,
        value: `- ${formatFCFA(precompteAmount)}`,
      });
    }

    if (consignationAmount > 0) {
      rows.push({
        label: L.deposit,
        value: `+ ${formatFCFA(consignationAmount)}`,
      });
    }

    return rows;
  };

  const financialRows = buildFinancialRows();

  const renderSignatureZone = () => (
    <div className="text-right w-full sm:w-auto flex flex-col items-end">
      <p className="text-[10px] sm:text-xs font-bold text-slate-900 underline underline-offset-4">
        {L.signatureStamp}
      </p>
      <div className={isCompact ? "h-10 w-32" : "h-14 w-40"} />
    </div>
  );

  // Pied de page discret et professionnel signant l'origine SaaS de la plateforme AMOMD Facture
  const renderSaasFooter = () => (
    <div className="mt-3 pt-2.5 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-1 text-[8.5px] sm:text-[9.5px] text-slate-500">
      <span>
        {L.generatedVia}{" "}
        <strong className="font-bold text-slate-900 tracking-tight">AMOMD Facture</strong>
        {" "}{L.saasTagline}
      </span>
      <span className="font-mono text-[8.5px] text-slate-400">
        {L.poweredBy}
      </span>
    </div>
  );

  const renderLegalMentions = () => (
    <div className={`${isCompact ? "p-2 text-[10px]" : "p-3 text-[11px] sm:text-xs"} bg-slate-50 rounded-lg border border-slate-300`}>
      <p className="text-slate-900 leading-snug break-words">
        <span className="font-bold underline">
          {invoiceType === "avoir"
            ? L.arreteAvoir
            : invoiceType === "proforma"
            ? L.arreteProforma
            : L.arreteDoit}
        </span>{" "}
        <span className="font-semibold capitalize">{wordsAmount}</span>{" "}
        <strong className="font-mono font-bold whitespace-nowrap">
          ({netToPay.toLocaleString("fr-FR")}) FCFA
        </strong>
      </p>
    </div>
  );

  const locationLine = [activeCompany.address, activeCompany.city, activeCompany.country]
    .filter(Boolean)
    .join(", ");

  // =========================================================
  // MODÈLE 2 : MODERNE (Sobre noir & blanc, en-tête foncé, 100% mobile-fit)
  // =========================================================
  if (currentTemplate === "tpl-2") {
    return (
      <div
        id="printable-invoice"
        className="bg-white text-slate-900 border border-slate-300 shadow-sm rounded-xl overflow-hidden font-sans select-none w-full max-w-full box-border"
      >
        {/* Bandeau Supérieur Sobre Noir */}
        <div className="p-3 sm:p-5 bg-slate-900 text-white">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-lg bg-white p-1 flex items-center justify-center shrink-0 border border-slate-200">
                {activeCompany.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={activeCompany.logoUrl} alt="Logo" className="max-h-full max-w-full object-contain" />
                ) : (
                  <span className="font-black text-sm sm:text-base font-mono text-slate-900">
                    {companyInitials}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-lg font-black uppercase tracking-tight text-white truncate">
                  {activeCompany.name}
                </h1>
                {(activeCompany.rccm || activeCompany.nif) && (
                  <p className="text-[9.5px] sm:text-[10px] text-slate-300 font-mono mt-0.5 break-all">
                    {[activeCompany.rccm ? `RCCM : ${activeCompany.rccm}` : "", activeCompany.nif ? `NIF : ${activeCompany.nif}` : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </div>
            </div>

            <div className="bg-white/10 px-3 py-1.5 rounded-lg border border-white/20 text-left sm:text-right shrink-0">
              <span className="text-[8.5px] uppercase font-bold tracking-wider text-slate-300 block">
                {docTitle}
              </span>
              <span className="text-xs sm:text-sm font-black font-mono text-white block">
                {number}
              </span>
              <span className="text-[9px] text-slate-300 block">
                {formatDateFR(issueDate)}
              </span>
            </div>
          </div>
        </div>

        {/* Corps */}
        <div className="p-3 sm:p-6 space-y-3 sm:space-y-4">
          {/* Émetteur & Client */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="p-2.5 sm:p-3.5 bg-slate-50 rounded-lg border-l-4 border-slate-900 space-y-0.5 text-[10px] sm:text-xs">
              <span className="text-[8.5px] uppercase font-bold text-slate-500 block tracking-wider">
                {L.issuer}
              </span>
              <p className="font-extrabold text-slate-900">{activeCompany.name}</p>
              {locationLine && <p className="text-slate-700 break-words">{locationLine}</p>}
              {(activeCompany.phone || activeCompany.email) && (
                <p className="text-slate-700 font-mono break-all">
                  {[activeCompany.phone ? `${L.tel} : ${activeCompany.phone}` : "", activeCompany.email].filter(Boolean).join(" · ")}
                </p>
              )}
            </div>

            <div className="p-2.5 sm:p-3.5 bg-slate-50 rounded-lg border border-slate-200 space-y-0.5 text-[10px] sm:text-xs">
              <span className="text-[8.5px] uppercase font-bold text-slate-500 block tracking-wider">
                {L.clientRecipient}
              </span>
              <p className="font-extrabold text-slate-900 uppercase font-mono break-words">{clientName}</p>
              {clientContactPerson && <p className="text-slate-700">{L.contact} : <strong>{clientContactPerson}</strong></p>}
              {(clientPhone || clientEmail || clientNif) && (
                <p className="text-slate-700 font-mono break-all">
                  {[clientNif ? `NIF : ${clientNif}` : "", clientPhone, clientEmail].filter(Boolean).join(" · ")}
                </p>
              )}
              {(clientAddress || clientCity) && (
                <p className="text-slate-600 break-words">{[clientAddress, clientCity].filter(Boolean).join(", ")}</p>
              )}
              {object && <p className="text-slate-600 italic break-words">{L.subject} : {object}</p>}
            </div>
          </div>

          {renderOrderRefsBlock("standard")}

          {/* Tableau 100% mobile-fit sans coupure horizontale */}
          <div className="rounded-lg overflow-hidden border border-slate-300 w-full">
            <table className="w-full table-fixed text-left border-collapse text-[10px] sm:text-xs">
              <thead>
                <tr className="bg-slate-900 text-white font-bold">
                  <th className="py-1.5 px-2 w-[42%]">{L.designation}</th>
                  <th className="py-1.5 px-1 text-center w-[12%]">{L.qty}</th>
                  <th className="py-1.5 px-1.5 text-right w-[22%]">{L.unitPriceHT}</th>
                  <th className="py-1.5 px-2 text-right w-[24%]">{L.totalHT}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {renderTableItemRows("tpl-2")}
              </tbody>
            </table>
          </div>

          {/* Récapitulatif Total en Cascade */}
          <div className="flex justify-end">
            <div className="w-full sm:w-80 p-3 rounded-lg border border-slate-300 bg-slate-50 text-[10.5px] sm:text-xs space-y-1">
              {financialRows.map((row, i) => (
                <div
                  key={i}
                  className={`flex justify-between gap-2 ${row.divider ? "pt-1 border-t border-slate-300" : ""} ${
                    row.bold ? "font-bold text-slate-950" : "text-slate-700"
                  }`}
                >
                  <span className="break-words">{row.label}</span>
                  <span className="font-mono whitespace-nowrap">{row.value}</span>
                </div>
              ))}
              <div className="flex justify-between items-center pt-2 mt-1.5 border-t-2 border-slate-900 text-xs sm:text-sm font-black text-slate-950">
                <span>{netLabel}</span>
                <span className="font-mono whitespace-nowrap">{formatFCFA(netToPay)}</span>
              </div>
            </div>
          </div>

          {renderLegalMentions()}

          <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between pt-2 border-t border-slate-200 gap-3">
            <div className="text-[9.5px] text-slate-600 space-y-0.5">
              <p>{L.ohadaNotice}</p>
              <p>{L.dueDate} : {dueDate ? formatDateFR(dueDate) : L.atReceipt}</p>
            </div>
            {renderSignatureZone()}
          </div>
          {renderSaasFooter()}
        </div>
      </div>
    );
  }

  // =========================================================
  // MODÈLE 3 : ENTREPRISE (Colonne latérale sobre, 100% mobile-fit)
  // =========================================================
  if (currentTemplate === "tpl-3") {
    return (
      <div
        id="printable-invoice"
        className="printable-grid-tpl3 bg-white text-slate-900 border border-slate-300 shadow-sm rounded-xl overflow-hidden font-sans select-none w-full max-w-full grid grid-cols-1 sm:grid-cols-[190px_1fr] box-border"
      >
        {/* Colonne latérale sombre neutre */}
        <div className="bg-slate-900 text-white p-3 sm:p-4 space-y-3 border-b-2 sm:border-b-0 sm:border-r-2 border-slate-700">
          <div className="flex sm:flex-col items-center sm:items-start gap-2.5">
            <div className="w-11 h-11 rounded-lg bg-white p-1 flex items-center justify-center shrink-0">
              {activeCompany.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={activeCompany.logoUrl} alt="Logo" className="max-h-full max-w-full object-contain" />
              ) : (
                <span className="font-mono font-black text-sm text-slate-900">{companyInitials}</span>
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-xs sm:text-sm font-black uppercase tracking-wide text-white leading-tight break-words">
                {activeCompany.name}
              </h1>
              {activeCompany.tagline && (
                <p className="text-[9.5px] text-slate-300 italic mt-0.5">{activeCompany.tagline}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-1 gap-3 text-[9.5px] sm:text-[10px] text-slate-300">
            <div className="space-y-0.5 min-w-0">
              <span className="text-[8.5px] uppercase font-bold tracking-widest text-white block">
                {L.issuer}
              </span>
              {activeCompany.rccm && <p className="font-mono break-all">RCCM : {activeCompany.rccm}</p>}
              {activeCompany.nif && <p className="font-mono break-all">NIF : {activeCompany.nif}</p>}
              {locationLine && <p className="break-words">{locationLine}</p>}
              {activeCompany.phone && <p className="font-mono">{activeCompany.phone}</p>}
              {activeCompany.email && <p className="break-all">{activeCompany.email}</p>}
            </div>

            <div className="space-y-0.5 min-w-0">
              <span className="text-[8.5px] uppercase font-bold tracking-widest text-white block">
                {L.billedTo}
              </span>
              <p className="text-[11px] font-bold text-white uppercase font-mono break-words">{clientName}</p>
              {clientContactPerson && <p className="break-words">{clientContactPerson}</p>}
              {clientNif && <p className="font-mono">NIF : {clientNif}</p>}
              {(clientPhone || clientEmail) && (
                <p className="font-mono break-all">{[clientPhone, clientEmail].filter(Boolean).join(" · ")}</p>
              )}
              {(clientAddress || clientCity) && (
                <p className="break-words">{[clientAddress, clientCity].filter(Boolean).join(", ")}</p>
              )}
            </div>
          </div>
        </div>

        {/* Contenu principal */}
        <div className="p-3 sm:p-5 space-y-3 min-w-0">
          <div className="flex items-start justify-between gap-2 pb-2 border-b-2 border-slate-900">
            <div className="min-w-0">
              <span className="text-[9px] uppercase tracking-widest font-bold text-slate-500 block">
                {docTitle}
              </span>
              <span className="text-sm sm:text-lg font-black font-mono text-slate-950 break-all">{number}</span>
            </div>
            <div className="text-right text-[9.5px] sm:text-[11px] text-slate-600 shrink-0">
              <p>{L.issuedOn} <strong className="font-mono text-slate-900">{formatDateFR(issueDate)}</strong></p>
              <p>{L.dueDate} : <strong className="font-mono text-slate-900">{dueDate ? formatDateFR(dueDate) : L.atReceipt}</strong></p>
            </div>
          </div>

          {object && (
            <p className="text-[10.5px] sm:text-xs text-slate-800 break-words">
              <span className="font-bold">{L.subject} : </span>
              <span className="italic">{object}</span>
            </p>
          )}

          {renderOrderRefsBlock("standard")}

          <div className="rounded-lg border border-slate-300 overflow-hidden w-full">
            <table className="w-full table-fixed text-left border-collapse text-[10px] sm:text-xs">
              <thead>
                <tr className="bg-slate-900 text-white font-bold">
                  <th className="py-1.5 px-2 w-[42%]">{L.designation}</th>
                  <th className="py-1.5 px-1 text-center w-[12%]">{L.qty}</th>
                  <th className="py-1.5 px-1.5 text-right w-[22%]">{L.unitPriceHT}</th>
                  <th className="py-1.5 px-2 text-right w-[24%]">{L.totalHT}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {renderTableItemRows("tpl-3")}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <div className="w-full sm:w-72 bg-slate-900 text-white p-3 rounded-lg text-[10.5px] sm:text-xs space-y-1">
              {financialRows.map((row, i) => (
                <div
                  key={i}
                  className={`flex justify-between gap-2 ${row.divider ? "pt-1 border-t border-slate-700" : ""} ${
                    row.bold ? "font-bold text-white" : "text-slate-300"
                  }`}
                >
                  <span className="break-words">{row.label}</span>
                  <span className="font-mono whitespace-nowrap">{row.value}</span>
                </div>
              ))}
              <div className="flex justify-between items-center pt-2 mt-1 border-t border-slate-700 text-xs sm:text-sm font-black text-white">
                <span>{netLabel}</span>
                <span className="font-mono whitespace-nowrap">{formatFCFA(netToPay)}</span>
              </div>
            </div>
          </div>

          {renderLegalMentions()}

          <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between pt-2 border-t border-slate-200 gap-3">
            <p className="text-[9.5px] text-slate-600">{L.ohadaNotice}</p>
            {renderSignatureZone()}
          </div>
          {renderSaasFooter()}
        </div>
      </div>
    );
  }

  // =========================================================
  // MODÈLE 4 : ÉPURÉ / MINIMALISTE (Noir & blanc pur, 100% mobile-fit)
  // =========================================================
  if (currentTemplate === "tpl-4") {
    return (
      <div
        id="printable-invoice"
        className="bg-white text-slate-900 border border-dashed border-slate-400 shadow-sm rounded-lg px-3.5 sm:px-5 py-4 sm:py-6 font-mono select-none w-full max-w-md mx-auto box-border"
      >
        {/* En-tête centré */}
        <div className="text-center pb-3 border-b border-dashed border-slate-400">
          {activeCompany.logoUrl && (
            <div className="w-12 h-12 mx-auto mb-1.5 flex items-center justify-center bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={activeCompany.logoUrl} alt="Logo" className="max-h-full max-w-full object-contain" />
            </div>
          )}
          <h1 className="text-sm font-bold uppercase tracking-wide text-slate-950">
            {activeCompany.name}
          </h1>
          {locationLine && <p className="text-[10px] text-slate-600 mt-0.5 break-words">{locationLine}</p>}
          {activeCompany.phone && <p className="text-[10px] text-slate-600">{L.tel} : {activeCompany.phone}</p>}
          {activeCompany.email && <p className="text-[10px] text-slate-600 break-all">{activeCompany.email}</p>}
          {(activeCompany.rccm || activeCompany.nif) && (
            <p className="text-[10px] text-slate-600">
              {[activeCompany.rccm ? `RCCM ${activeCompany.rccm}` : "", activeCompany.nif ? `NIF ${activeCompany.nif}` : ""]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>

        {/* Référence */}
        <div className="py-2.5 text-[10.5px] sm:text-[11px] border-b border-dashed border-slate-400 space-y-0.5">
          <div className="flex justify-between gap-2">
            <span className="text-slate-600">{docTitle}</span>
            <span className="font-bold text-slate-950">{number}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-600">{L.date}</span>
            <span>{formatDateFR(issueDate)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-600">{L.client}</span>
            <span className="font-bold text-right break-words">{clientName}</span>
          </div>
          {object && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-600 shrink-0">{L.subject}</span>
              <span className="text-right break-words">{object}</span>
            </div>
          )}
        </div>

        {renderOrderRefsBlock("minimal")}

        {/* Articles avec réductions commerciales/financières détaillées sous chaque ligne */}
        <div className="py-2.5 border-b border-dashed border-slate-400 space-y-2.5">
          {computedLines.map(({ item: it, calc }) => {
            const hasReds = calc.reductions.length > 0;
            return (
              <div key={it.id} className="text-[10.5px] sm:text-[11px] space-y-0.5">
                <p className="font-bold text-slate-950 leading-tight break-words">{it.description}</p>
                <div className="flex justify-between text-slate-700 gap-2">
                  <span>
                    {it.quantity} x {formatFCFA(it.unitPrice)}
                  </span>
                  <span className="font-bold text-slate-950 whitespace-nowrap">
                    {formatFCFA(hasReds ? calc.lineBrut : calc.lineNetHT)}
                  </span>
                </div>
                {hasReds &&
                  calc.reductions.map((red, rIdx) => (
                    <React.Fragment key={`${it.id}-tpl4-red-${rIdx}`}>
                      <div className="flex justify-between text-[10px] text-slate-600 pl-2 gap-2">
                        <span>
                          {red.type === "escompte"
                            ? `${L.cashDiscount} (${red.rate}%)`
                            : `${L.discount} (${red.rate}%)`}
                        </span>
                        <span className="whitespace-nowrap">- {formatFCFA(red.amount)}</span>
                      </div>
                      <div className="flex justify-between text-[10px] font-bold text-slate-950 pl-2 gap-2">
                        <span>
                          {red.type === "escompte" ? L.netFinancial : L.netCommercial}
                        </span>
                        <span className="whitespace-nowrap">{formatFCFA(red.netAfter)}</span>
                      </div>
                    </React.Fragment>
                  ))}
              </div>
            );
          })}
        </div>

        {/* Totaux complets en cascade (monochrome) */}
        <div className="py-2.5 border-b border-dashed border-slate-400 space-y-1 text-[10.5px] sm:text-[11px]">
          {financialRows.map((row, i) => (
            <div
              key={i}
              className={`flex justify-between gap-2 ${row.divider ? "pt-1 border-t border-dotted border-slate-300" : ""} ${
                row.bold ? "font-bold text-slate-950" : "text-slate-700"
              }`}
            >
              <span className="break-words">{row.label.replace(" :", "")}</span>
              <span className="whitespace-nowrap">{row.value}</span>
            </div>
          ))}
          <div className="flex justify-between pt-2 mt-1 border-t border-dashed border-slate-500 text-xs sm:text-sm font-black text-slate-950">
            <span>{netLabel.replace(" :", "")}</span>
            <span className="whitespace-nowrap">{formatFCFA(netToPay)}</span>
          </div>
        </div>

        {/* Arrêté en toutes lettres SOUS le total */}
        <p className="py-2.5 text-[10px] text-slate-900 leading-snug border-b border-dashed border-slate-400 break-words">
          {invoiceType === "avoir"
            ? L.arreteAvoir
            : invoiceType === "proforma"
            ? L.arreteProforma
            : L.arreteDoit}{" "}
          <span className="font-bold capitalize">{wordsAmount}</span>{" "}
          ({netToPay.toLocaleString("fr-FR")}) FCFA
        </p>

        {/* Pied & Signature */}
        <div className="pt-3 text-center text-[10px] text-slate-700 space-y-2">
          <p className="font-bold text-slate-900 tracking-widest">{L.thankYou}</p>
          <div className="pt-2">
            <p className="text-[10px] font-bold text-slate-900 underline underline-offset-4">
              {L.signatureStamp}
            </p>
            <div className="h-12" />
          </div>
          <div className="pt-2.5 border-t border-dashed border-slate-300 text-[8.5px] text-slate-500 font-sans">
            {L.generatedVia} <strong className="font-bold text-slate-900">AMOMD Facture</strong> {L.saasTagline}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================
  // MODÈLE 1 PAR DÉFAUT : STANDARD (Classique OHADA, noir & blanc, 100% mobile-fit)
  // =========================================================
  return (
    <div
      id="printable-invoice"
      className="bg-white text-slate-900 border border-slate-300 shadow-sm rounded-xl overflow-hidden font-sans select-none w-full max-w-full p-3 sm:p-6 space-y-3 sm:space-y-4 box-border"
    >
      {/* En-tête Classique OHADA */}
      <div className="flex items-start justify-between gap-2 sm:gap-3 pb-3 border-b-2 border-slate-900">
        <div className="shrink-0">
          {activeCompany.logoUrl ? (
            <div className="w-11 h-11 sm:w-16 sm:h-16 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeCompany.logoUrl}
                alt={activeCompany.name}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : (
            <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-lg bg-slate-900 text-white p-1 flex items-center justify-center shrink-0">
              <span className="text-xs sm:text-sm font-black tracking-wider font-mono">
                {companyInitials}
              </span>
            </div>
          )}
        </div>

        <div className="text-center flex-1 min-w-0 px-1">
          <h2 className="text-xs sm:text-base font-extrabold uppercase tracking-tight text-slate-950 leading-tight break-words">
            {activeCompany.name}
          </h2>
          {activeCompany.tagline && (
            <p className="text-[9px] sm:text-[10px] italic text-slate-600 mt-0.5 break-words">
              {activeCompany.tagline}
            </p>
          )}
          {(activeCompany.rccm || activeCompany.nif) && (
            <p className="text-[8.5px] sm:text-[10px] font-mono text-slate-700 font-semibold mt-0.5 break-all">
              {[activeCompany.rccm ? `RCCM : ${activeCompany.rccm}` : "", activeCompany.nif ? `NIF : ${activeCompany.nif}` : ""]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          {(activeCompany.phone || activeCompany.email) && (
            <p className="text-[8.5px] sm:text-[10px] text-slate-800 mt-0.5 break-all">
              {[activeCompany.phone ? `${L.tel} : ${activeCompany.phone}` : "", activeCompany.email].filter(Boolean).join(" · ")}
            </p>
          )}
          {locationLine && (
            <p className="text-[8px] sm:text-[9.5px] text-slate-600 mt-0.5 break-words">{locationLine}</p>
          )}
        </div>

        {/* Cartouche Numéro & Date */}
        <div className="min-w-[96px] w-auto max-w-[140px] sm:min-w-[132px] sm:max-w-[180px] px-2 sm:px-3 py-1.5 sm:py-2 rounded-lg border border-slate-300 bg-slate-50 text-center shrink-0">
          <span className="text-[7.5px] sm:text-[8.5px] font-black uppercase tracking-wider text-slate-600 block">
            {docTitle}
          </span>
          <span className="text-[9.5px] sm:text-[11px] font-mono font-black text-slate-950 block mt-0.5 whitespace-nowrap">
            {number}
          </span>
          <span className="text-[8px] sm:text-[9px] text-slate-600 block mt-0.5 whitespace-nowrap">
            {formatDateFR(issueDate)}
          </span>
        </div>
      </div>

      {/* Cadre Client */}
      <div className="p-2.5 sm:p-3.5 bg-slate-50 rounded-lg border border-slate-300 space-y-1 text-[10px] sm:text-xs">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
          <div className="break-words">
            <span className="font-extrabold text-slate-900 underline underline-offset-4">{L.doitLabel}</span>
            <span className="font-black text-slate-950 uppercase font-mono ml-1.5">{clientName}</span>
            {clientContactPerson && (
              <span className="text-slate-700 block sm:inline sm:ml-2">
                ({L.attn} : <strong>{clientContactPerson}</strong>)
              </span>
            )}
          </div>
          {(clientAddress || clientCity) && (
            <span className="text-slate-600 break-words">
              {[clientAddress, clientCity].filter(Boolean).join(", ")}
            </span>
          )}
        </div>
        {(clientPhone || clientEmail || clientNif) && (
          <div className="text-[9.5px] sm:text-[10px] text-slate-700 flex flex-wrap gap-x-3 gap-y-0.5 font-mono">
            {clientNif && <span>NIF : <strong>{clientNif}</strong></span>}
            {clientPhone && <span>{L.tel} : {clientPhone}</span>}
            {clientEmail && <span className="break-all">{L.email} : {clientEmail}</span>}
          </div>
        )}
        {object && (
          <div className="pt-1 border-t border-slate-200 text-[10px] sm:text-xs break-words">
            <span className="font-bold text-slate-900">{L.subject} : </span>
            <span className="text-slate-800 italic">{object}</span>
          </div>
        )}
      </div>

      {renderOrderRefsBlock("standard")}

      {/* Tableau Standard OHADA — 100% visible sur 360px sans scroll horizontal */}
      <div className="rounded-lg overflow-hidden border border-slate-400 w-full">
        <table className="w-full table-fixed text-left border-collapse text-[10px] sm:text-xs">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-400 text-slate-950 font-extrabold">
              <th className="py-1.5 px-2 border-r border-slate-300 w-[42%]">{L.designation}</th>
              <th className="py-1.5 px-1 text-center border-r border-slate-300 w-[12%]">{L.qty}</th>
              <th className="py-1.5 px-1.5 text-right border-r border-slate-300 w-[22%]">{L.unitPriceHT}</th>
              <th className="py-1.5 px-2 text-right w-[24%]">{L.amountHT}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 bg-white">
            {renderTableItemRows("tpl-1")}
          </tbody>
          <tfoot className="border-t-2 border-slate-400 bg-slate-50 text-[10px] sm:text-xs">
            {financialRows.map((row, i) => (
              <tr key={i} className={row.divider ? "border-t border-slate-300" : ""}>
                <td
                  colSpan={3}
                  className={`py-1 px-2 text-right border-r border-slate-300 ${
                    row.bold ? "font-extrabold text-slate-950" : "font-medium text-slate-700"
                  }`}
                >
                  {row.label}
                </td>
                <td
                  className={`py-1 px-2 text-right font-mono whitespace-nowrap ${
                    row.bold ? "font-extrabold text-slate-950" : "font-semibold text-slate-900"
                  }`}
                >
                  {row.value}
                </td>
              </tr>
            ))}
            <tr className="border-t-2 border-slate-900 bg-slate-900 text-white font-black">
              <td colSpan={3} className="py-2 px-2 text-right border-r border-slate-700 text-[10.5px] sm:text-xs">
                {netLabel}
              </td>
              <td className="py-2 px-2 text-right font-mono text-[11px] sm:text-sm whitespace-nowrap">
                {formatFCFA(netToPay)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Arrêté en toutes lettres EN DESSOUS du tableau */}
      {renderLegalMentions()}

      {/* Pied de page & Signature */}
      <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between pt-2 gap-3">
        <div className="text-[9.5px] text-slate-600 space-y-0.5">
          <p>
            {activeCompany.city ? `${L.issuedIn} ${activeCompany.city}, ` : ""}{L.issuedOn}{" "}
            <strong className="text-slate-900 font-mono">{formatDateFR(issueDate)}</strong>
          </p>
          {dueDate && (
            <p>
              {L.dueDate} : <strong className="text-slate-900 font-mono">{formatDateFR(dueDate)}</strong>
            </p>
          )}
        </div>
        {renderSignatureZone()}
      </div>

      {/* Pied de page SaaS AMOMD Facture */}
      {renderSaasFooter()}
    </div>
  );
}
