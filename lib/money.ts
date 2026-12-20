import type { Invoice, InvoiceType, CascadeDiscountStep, LineReduction } from "./mock-data";

/**
 * Génère automatiquement le numéro séquentiel officiel de facture pour l'année en cours :
 * - 1ère facture : FAC-001-2026 (ou AV-001-2026 si Avoir, PRO-001-2026 si Proforma)
 * - 2ème facture : FAC-002-2026 (ou AV-002-2026 si Avoir, PRO-002-2026 si Proforma)
 * - Numérotation chronologique continue par année (repart automatiquement à 001 chaque nouvelle année).
 */
export function generateSequentialInvoiceNumber(
  existingInvoices: Invoice[],
  type: InvoiceType = "doit",
  referenceDate?: string
): string {
  const year = (() => {
    if (referenceDate) {
      const m = referenceDate.match(/^(\d{4})/);
      if (m) return Number(m[1]);
    }
    return new Date().getFullYear();
  })();

  const prefix = type === "avoir" ? "AV" : type === "proforma" ? "PRO" : "FAC";

  // Séries STRICTEMENT indépendantes par type de document :
  // - Factures de Doit : FAC-001-2026, FAC-002-2026, ...
  // - Factures Proforma (devis) : PRO-001-2026, PRO-002-2026, ...
  // - Factures d'Avoir : AV-001-2026, AV-002-2026, ...
  let maxSeq = 0;
  let countInTypeAndYear = 0;

  for (const inv of existingInvoices || []) {
    const invType: InvoiceType = inv.invoiceType || "doit";
    if (invType !== type) continue;

    const invYearMatch = (inv.issueDate || "").match(/^(\d{4})/);
    const numYearMatch = (inv.number || "").match(/\b(20\d{2})\b/);
    const invYear = invYearMatch
      ? Number(invYearMatch[1])
      : numYearMatch
      ? Number(numYearMatch[1])
      : year;
    if (invYear !== year) continue;

    countInTypeAndYear++;

    const seqBeforeYear = (inv.number || "").match(
      type === "avoir"
        ? /^(?:AV|AVOIR)-(\d{1,4})-(20\d{2})$/i
        : type === "proforma"
        ? /^PRO-(\d{1,4})-(20\d{2})$/i
        : /^FAC-(\d{1,4})-(20\d{2})$/i
    );
    if (seqBeforeYear && Number(seqBeforeYear[2]) === year) {
      const n = parseInt(seqBeforeYear[1], 10);
      if (!isNaN(n) && n > maxSeq) maxSeq = n;
    } else {
      const seqAfterYear = (inv.number || "").match(
        type === "avoir"
          ? /^(?:AV|AVOIR)-(20\d{2})-(\d{1,4})$/i
          : type === "proforma"
          ? /^PRO-(20\d{2})-(\d{1,4})$/i
          : /^FAC-(20\d{2})-(\d{1,4})$/i
      );
      if (seqAfterYear && Number(seqAfterYear[1]) === year) {
        const n = parseInt(seqAfterYear[2], 10);
        if (!isNaN(n) && n > maxSeq) maxSeq = n;
      }
    }
  }

  const nextSeq = Math.max(maxSeq, countInTypeAndYear) + 1;
  const padded = String(nextSeq).padStart(3, "0");
  return `${prefix}-${padded}-${year}`;
}

/**
 * Calcule le détail en cascade d'une ligne d'article :
 * Brut -> Remise(s) commerciale(s) -> Net commercial / Escompte(s) financier(s) -> Net financier -> Total HT ligne
 */
export interface ComputedLineReduction extends LineReduction {
  amount: number;
  netAfter: number;
}

export interface ComputedLineTotals {
  lineBrut: number;
  reductions: ComputedLineReduction[];
  totalReductionAmount: number;
  lineNetHT: number;
}

export function computeLineTotals(item: {
  quantity: number;
  unitPrice: number;
  discountPercent?: number;
  reductions?: LineReduction[];
}): ComputedLineTotals {
  const lineBrut = Math.round((Number(item.quantity) || 0) * (Number(item.unitPrice) || 0));
  const rawList: LineReduction[] =
    Array.isArray(item.reductions) && item.reductions.length > 0
      ? item.reductions
      : Number(item.discountPercent) > 0
      ? [{ type: "remise", rate: Number(item.discountPercent) }]
      : [];

  let running = lineBrut;
  let totalReductionAmount = 0;
  const computed: ComputedLineReduction[] = [];

  for (const r of rawList) {
    const safeRate = Math.max(0, Math.min(100, Number(r.rate) || 0));
    if (safeRate <= 0) continue;
    const amt = Math.round((running * safeRate) / 100);
    running = Math.max(0, running - amt);
    totalReductionAmount += amt;
    computed.push({
      id: r.id,
      type: r.type === "escompte" ? "escompte" : "remise",
      rate: safeRate,
      amount: amt,
      netAfter: running,
    });
  }

  return {
    lineBrut,
    reductions: computed,
    totalReductionAmount,
    lineNetHT: running,
  };
}

/**
 * Utilitaires financiers pour iziFACTURE
 * - Règle stricte : montants entiers (pas de flottants pour éviter les erreurs d'arrondi)
 * - Devise par défaut : FCFA (XOF/XAF)
 * - Taux de TVA standard UEMOA / Niger : 18% / 19%
 */

export function formatFCFA(amount: number | bigint): string {
  const numericAmount = typeof amount === "bigint" ? Number(amount) : Math.round(amount);
  return `${numericAmount.toLocaleString("fr-FR")} FCFA`;
}

export function formatShortFCFA(amount: number): string {
  if (amount >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(1).replace(".", ",")} M FCFA`;
  }
  if (amount >= 1_000) {
    return `${(amount / 1_000).toFixed(0)} k FCFA`;
  }
  return `${amount} FCFA`;
}

export interface TaxCalculation {
  rawSubtotalHT: number; // Montant brut des lignes HT (après éventuelles réductions propres à chaque ligne)
  discountPercent: number; // 1ère Remise commerciale %
  discountAmount: number; // Montant total des remises commerciales en cascade (FCFA)
  firstDiscountAmount: number; // Montant de la 1ère remise seule (FCFA)
  secondDiscountPercent?: number; // 2ème Remise en cascade %
  secondDiscountAmount?: number; // Montant 2ème Remise FCFA (sur 1er Net Commercial)
  netCommercial1?: number; // 1er Net commercial intermédiaire
  cascadeDiscounts: CascadeDiscountStep[]; // Toutes les remises commerciales en cascade (jamais additionnées)
  netCommercial: number; // Net commercial final = Brut - Remise(s) en cascade
  transportAmount: number; // Transport / frais de port HT ajoutés après le Net Commercial (FCFA)
  escomptePercent: number; // Escompte de règlement %
  escompteAmount: number; // Escompte FCFA (sur Net Commercial + Transport)
  netFinancier: number; // Net Financier = Net Commercial + Transport - Escompte
  advanceAmount: number; // Acompte / Avance déduite en FCFA (déduite APRÈS TTC selon OHADA/DGI)
  subtotalHT: number; // Montant HT imposable = Net Financier
  taxRate: number; // Taux de TVA (ex: 18% ou 19%)
  taxAmount: number; // Montant TVA
  totalTTC: number; // Montant TTC = HT + TVA
  precompteRate: number; // Précompte fiscal % (ex: 2%) sur TTC
  precompteAmount: number; // Montant précompte
  isbRate: number; // Alias pour compatibilité
  isbAmount: number; // Alias pour compatibilité
  consignationAmount: number;
  netToPay: number; // Net à payer = TTC - Précompte + Consignation
}

export function calculateTotals(
  items: Array<{
    quantity: number;
    unitPrice: number;
    discountPercent?: number;
    reductions?: LineReduction[];
    taxRate?: number;
  }>,
  globalDiscountPercent: number = 0,
  defaultTaxRate: number = 19,
  escomptePercent: number = 0,
  advanceAmount: number = 0,
  precompteRate: number = 0,
  consignationAmount: number = 0,
  secondDiscountPercent: number = 0,
  extraCascadeDiscountRates: number[] = [],
  transportAmount: number = 0
): TaxCalculation {
  // Calcul des lignes (avec éventuelles réductions commerciales/financières propres à chaque ligne en cascade)
  let rawSubtotalHT = 0;
  for (const item of items) {
    const computedLine = computeLineTotals(item);
    rawSubtotalHT += computedLine.lineNetHT;
  }

  // 1. Réductions commerciales globales en CASCADE (Norme comptable SYSCOHADA / OHADA)
  const allRates: number[] = [];
  const r1 = Math.max(0, Math.min(100, Number(globalDiscountPercent) || 0));
  const r2 = Math.max(0, Math.min(100, Number(secondDiscountPercent) || 0));
  if (r1 > 0) allRates.push(r1);
  if (r2 > 0) allRates.push(r2);
  for (const extra of extraCascadeDiscountRates) {
    const rx = Math.max(0, Math.min(100, Number(extra) || 0));
    if (rx > 0) allRates.push(rx);
  }

  let runningNet = rawSubtotalHT;
  const cascadeDiscounts: CascadeDiscountStep[] = [];
  let totalDiscountAmount = 0;

  for (const rate of allRates) {
    const stepAmount = Math.round((runningNet * rate) / 100);
    runningNet = Math.max(0, runningNet - stepAmount);
    totalDiscountAmount += stepAmount;
    cascadeDiscounts.push({
      rate,
      amount: stepAmount,
      netAfter: runningNet,
    });
  }

  const firstStep = cascadeDiscounts[0];
  const secondStep = cascadeDiscounts[1];
  const netCommercial = runningNet;

  // 2. Transport / Frais de port HT (ajouté après Net commercial, avant Escompte — conforme au décompte OHADA)
  const safeTransport = Math.max(0, Math.round(Number(transportAmount) || 0));
  const baseForEscompte = netCommercial + safeTransport;

  // 3. Réduction financière : Escompte de règlement (calculé sur Net Commercial + Transport)
  const safeEscomptePercent = Math.max(0, Math.min(100, Number(escomptePercent) || 0));
  const escompteAmount =
    safeEscomptePercent > 0 ? Math.round((baseForEscompte * safeEscomptePercent) / 100) : 0;
  const netFinancier = Math.max(0, baseForEscompte - escompteAmount);

  // 4. Base HT imposable (SYSCOHADA / DGI : l'avance/acompte ne réduit JAMAIS la base TVA)
  const safeAdvance = Math.max(0, Math.round(Number(advanceAmount) || 0));
  const subtotalHT = netFinancier;

  // 5. TVA sur Montant HT imposable -> Montant TTC
  const safeTaxRate = Math.max(0, Number(defaultTaxRate) || 0);
  const taxAmount = safeTaxRate > 0 ? Math.round((subtotalHT * safeTaxRate) / 100) : 0;
  const totalTTC = subtotalHT + taxAmount;

  // 6. Précompte fiscal (ex : 2% ISB sur Montant TTC selon le décompte OHADA)
  const safePrecompteRate = Math.max(0, Math.min(100, Number(precompteRate) || 0));
  const precompteAmount =
    safePrecompteRate > 0 ? Math.round((totalTTC * safePrecompteRate) / 100) : 0;

  // 7. Consignation, Avance déduite APRÈS TTC & Net à payer réel
  const safeConsignation = Math.round(Number(consignationAmount) || 0);
  const netToPay = Math.max(0, totalTTC - precompteAmount + safeConsignation - safeAdvance);

  return {
    rawSubtotalHT,
    discountPercent: firstStep?.rate || 0,
    discountAmount: totalDiscountAmount,
    firstDiscountAmount: firstStep?.amount || 0,
    secondDiscountPercent: secondStep?.rate,
    secondDiscountAmount: secondStep?.amount,
    netCommercial1: secondStep ? firstStep?.netAfter : undefined,
    cascadeDiscounts,
    netCommercial,
    transportAmount: safeTransport,
    escomptePercent: safeEscomptePercent,
    escompteAmount,
    netFinancier,
    advanceAmount: safeAdvance,
    subtotalHT,
    taxRate: safeTaxRate,
    taxAmount,
    totalTTC,
    precompteRate: safePrecompteRate,
    precompteAmount,
    isbRate: safePrecompteRate,
    isbAmount: precompteAmount,
    consignationAmount: safeConsignation,
    netToPay,
  };
}

/**
 * Formatage de date au format jour/mois/année (ex: 12/10/2026)
 */
export function formatDateFR(dateInput: string | Date): string {
  if (!dateInput) return "";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (isNaN(date.getTime())) return String(dateInput);
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Convertit un montant en FCFA en toutes lettres (Norme comptable OHADA / Niger)
 * Ex: 161721 -> "cent soixante et un mille sept cent vingt et un"
 */
export function numberToFrenchWords(num: number): string {
  const n = Math.round(Math.abs(num));
  if (n === 0) return "zéro";

  const units = ["", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf"];
  const teens = [
    "dix",
    "onze",
    "douze",
    "treize",
    "quatorze",
    "quinze",
    "seize",
    "dix-sept",
    "dix-huit",
    "dix-neuf",
  ];
  const tens = [
    "",
    "dix",
    "vingt",
    "trente",
    "quarante",
    "cinquante",
    "soixante",
    "soixante-dix",
    "quatre-vingt",
    "quatre-vingt-dix",
  ];

  function convertBelow100(val: number): string {
    if (val < 10) return units[val];
    if (val >= 10 && val < 20) return teens[val - 10];
    const tenDigit = Math.floor(val / 10);
    const unitDigit = val % 10;

    if (tenDigit === 7) {
      if (unitDigit === 1) return "soixante et onze";
      return `soixante-${teens[unitDigit]}`;
    }
    if (tenDigit === 8) {
      if (unitDigit === 0) return "quatre-vingts";
      return `quatre-vingt-${units[unitDigit]}`;
    }
    if (tenDigit === 9) {
      return `quatre-vingt-${teens[unitDigit]}`;
    }

    if (unitDigit === 0) return tens[tenDigit];
    if (unitDigit === 1) return `${tens[tenDigit]} et un`;
    return `${tens[tenDigit]}-${units[unitDigit]}`;
  }

  function convertBelow1000(val: number): string {
    if (val < 100) return convertBelow100(val);
    const hundredDigit = Math.floor(val / 100);
    const rem = val % 100;
    let res = "";

    if (hundredDigit === 1) {
      res = "cent";
    } else {
      res = `${units[hundredDigit]} cent${rem === 0 ? "s" : ""}`;
    }

    if (rem > 0) {
      res += ` ${convertBelow100(rem)}`;
    }
    return res;
  }

  if (n < 1000) return convertBelow1000(n);

  const billions = Math.floor(n / 1_000_000_000);
  const millions = Math.floor((n % 1_000_000_000) / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1_000);
  const remainder = n % 1000;

  let parts: string[] = [];

  if (billions > 0) {
    if (billions === 1) parts.push("un milliard");
    else parts.push(`${convertBelow1000(billions)} milliards`);
  }

  if (millions > 0) {
    if (millions === 1) parts.push("un million");
    else parts.push(`${convertBelow1000(millions)} millions`);
  }

  if (thousands > 0) {
    if (thousands === 1) parts.push("mille");
    else parts.push(`${convertBelow1000(thousands)} mille`);
  }

  if (remainder > 0) {
    parts.push(convertBelow1000(remainder));
  }

  return parts.join(" ");
}

/**
 * Convertit un montant en toutes lettres en anglais
 * Ex: 161721 -> "one hundred sixty-one thousand seven hundred twenty-one"
 */
export function numberToEnglishWords(num: number): string {
  const n = Math.round(Math.abs(num));
  if (n === 0) return "zero";

  const units = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
  const teens = [
    "ten",
    "eleven",
    "twelve",
    "thirteen",
    "fourteen",
    "fifteen",
    "sixteen",
    "seventeen",
    "eighteen",
    "nineteen",
  ];
  const tens = [
    "",
    "ten",
    "twenty",
    "thirty",
    "forty",
    "fifty",
    "sixty",
    "seventy",
    "eighty",
    "ninety",
  ];

  function convertBelow100(val: number): string {
    if (val < 10) return units[val];
    if (val >= 10 && val < 20) return teens[val - 10];
    const tenDigit = Math.floor(val / 10);
    const unitDigit = val % 10;
    return `${tens[tenDigit]}${unitDigit > 0 ? `-${units[unitDigit]}` : ""}`;
  }

  function convertBelow1000(val: number): string {
    if (val < 100) return convertBelow100(val);
    const hundredDigit = Math.floor(val / 100);
    const rem = val % 100;
    let res = `${units[hundredDigit]} hundred`;
    if (rem > 0) res += ` ${convertBelow100(rem)}`;
    return res;
  }

  if (n < 1000) return convertBelow1000(n);

  const billions = Math.floor(n / 1_000_000_000);
  const millions = Math.floor((n % 1_000_000_000) / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1_000);
  const remainder = n % 1000;

  let parts: string[] = [];

  if (billions > 0) {
    parts.push(`${convertBelow1000(billions)} billion`);
  }
  if (millions > 0) {
    parts.push(`${convertBelow1000(millions)} million`);
  }
  if (thousands > 0) {
    parts.push(`${convertBelow1000(thousands)} thousand`);
  }
  if (remainder > 0) {
    parts.push(convertBelow1000(remainder));
  }

  return parts.join(" ");
}

/**
 * Formatage de date multilingue
 */
export function formatLocalizedDate(dateInput: string | Date, lang: "fr" | "en" = "fr"): string {
  if (!dateInput) return "";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (isNaN(date.getTime())) return String(dateInput);

  if (lang === "en") {
    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Structure de résultat pour le rapprochement de factures par montant cumulé
 */
export interface InvoiceAmountCombination {
  invoices: Invoice[];
  total: number;
  label?: string;
  labelKey?: "all" | "paid" | "pending" | "closest";
  isApproximate?: boolean;
  difference?: number;
}

/**
 * Extrait un montant numérique propre d'une requête de recherche (ex: "1 500 000", "1500000", "٦١٤١٠٢٢", "1.5M", "700k")
 */
export function parseSearchAmount(query: string): number | null {
  if (!query) return null;
  const clean = query
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toLowerCase()
    .trim();

  // Pattern "X million(s)" ou "X.Y million(s)" ou "X,Y M"
  const millionMatch = clean.match(/(\d+(?:[.,]\d+)?)\s*(?:m|million|millions)/i);
  if (millionMatch) {
    const val = parseFloat(millionMatch[1].replace(",", "."));
    if (!isNaN(val) && val > 0) return Math.round(val * 1_000_000);
  }

  // Pattern "X k" ou "X k fcfa"
  const kMatch = clean.match(/(\d+)\s*k(?:\s*fcfa|\s*f|\b)/i);
  if (kMatch) {
    const val = parseInt(kMatch[1], 10);
    if (!isNaN(val) && val > 0) return val * 1000;
  }

  // Chiffres uniquement (au moins 3 chiffres pour éviter les faux positifs)
  const digitsOnly = clean.replace(/[^0-9]/g, "");
  if (digitsOnly.length >= 3) {
    const parsed = parseInt(digitsOnly, 10);
    if (!isNaN(parsed) && parsed > 0) return parsed;
  }

  return null;
}

/**
 * Trouve automatiquement les combinaisons d'un NOMBRE QUELCONQUE de factures (2, 3, 4, 5... jusqu'à TOUTES les factures)
 * dont la somme égale le montant recherché (tolérance d'arrondi ±2 FCFA).
 * Utilise TOUJOURS le montant réel actuel (`netToPay ?? totalTTC`) — jamais un ancien `paidAmount` obsolète.
 */
export function findInvoiceCombinations(
  invoices: Invoice[],
  targetAmount: number,
  maxResults: number = 6
): InvoiceAmountCombination[] {
  if (!targetAmount || targetAmount <= 0 || !invoices || invoices.length < 2) return [];

  const TOLERANCE = 2;
  const results: InvoiceAmountCombination[] = [];
  const seenCombos = new Set<string>();

  const addCombination = (
    comboInvoices: Invoice[],
    total: number,
    labelKey?: "all" | "paid" | "pending" | "closest",
    isApproximate = false,
    difference = 0
  ) => {
    const key = comboInvoices
      .map((i) => i.id)
      .sort()
      .join("|");
    if (seenCombos.has(key)) return;
    seenCombos.add(key);
    results.push({
      invoices: comboInvoices,
      total: Math.round(total),
      labelKey,
      isApproximate,
      difference: Math.round(difference),
    });
  };

  // Montant réel actuel de la facture (netToPay prioritaire, jamais un ancien paidAmount figé)
  const getPrimaryAmount = (inv: Invoice): number => {
    return Math.round(Number(inv.netToPay ?? inv.totalTTC ?? 0));
  };

  // Filtrer uniquement les factures avec un montant > 0
  const validEntries = invoices
    .map((inv) => ({ inv, amt: getPrimaryAmount(inv) }))
    .filter((e) => e.amt > 0);

  if (validEntries.length < 2) return [];

  // 1. Vérification instantanée : somme de TOUTES les factures réunies
  const sumAll = validEntries.reduce((acc, e) => acc + e.amt, 0);
  if (Math.abs(sumAll - targetAmount) <= TOLERANCE) {
    addCombination(
      validEntries.map((e) => e.inv),
      sumAll,
      "all"
    );
  }

  // 2. Vérification instantanée : toutes les factures payées / toutes les factures en attente
  const paidEntries = validEntries.filter((e) => e.inv.status === "payee");
  if (paidEntries.length >= 2) {
    const sumPaid = paidEntries.reduce((acc, e) => acc + e.amt, 0);
    if (Math.abs(sumPaid - targetAmount) <= TOLERANCE) {
      addCombination(
        paidEntries.map((e) => e.inv),
        sumPaid,
        "paid"
      );
    }
  }

  const pendingEntries = validEntries.filter((e) => e.inv.status === "envoyee");
  if (pendingEntries.length >= 2) {
    const sumPending = pendingEntries.reduce((acc, e) => acc + e.amt, 0);
    if (Math.abs(sumPending - targetAmount) <= TOLERANCE) {
      addCombination(
        pendingEntries.map((e) => e.inv),
        sumPending,
        "pending"
      );
    }
  }

  // 3. Recherche exacte universelle (branch-and-bound subset sum) pour 2, 3, 4, 5, ..., N factures !
  // Trier par montant décroissant pour élaguer ultra-rapidement les branches impossibles
  const candidates = validEntries
    .filter((e) => e.amt <= targetAmount + TOLERANCE)
    .sort((a, b) => b.amt - a.amt);

  const m = candidates.length;
  const suffixSums = new Array<number>(m + 1).fill(0);
  for (let i = m - 1; i >= 0; i--) {
    suffixSums[i] = suffixSums[i + 1] + candidates[i].amt;
  }

  let visitedNodes = 0;
  const MAX_NODES = 30000;
  const currentPath: Invoice[] = [];

  const dfsExact = (idx: number, currentSum: number) => {
    if (results.length >= maxResults || visitedNodes >= MAX_NODES) return;
    visitedNodes++;

    if (currentPath.length >= 2 && Math.abs(currentSum - targetAmount) <= TOLERANCE) {
      addCombination([...currentPath], currentSum);
      return;
    }

    if (idx >= m) return;
    // Élagage : impossible d'atteindre targetAmount même en prenant tout le reste
    if (currentSum + suffixSums[idx] < targetAmount - TOLERANCE) return;

    for (let i = idx; i < m; i++) {
      if (results.length >= maxResults || visitedNodes >= MAX_NODES) return;
      const nextSum = currentSum + candidates[i].amt;
      if (nextSum > targetAmount + TOLERANCE) continue;
      if (currentSum + suffixSums[i] < targetAmount - TOLERANCE) break;

      currentPath.push(candidates[i].inv);
      dfsExact(i + 1, nextSum);
      currentPath.pop();
    }
  };

  if (results.length < maxResults && m >= 2) {
    dfsExact(0, 0);
  }

  // 4. Si aucune combinaison exacte n'existe : trouver le regroupement le plus proche (de 2 à N factures)
  if (results.length === 0) {
    const maxAcceptableDiff = Math.max(10000, Math.round(targetAmount * 0.05));
    let closestCombo: Invoice[] | null = null;
    let closestDiff = Infinity;
    let closestSum = 0;

    // Vérifier d'abord la somme de toutes les factures
    const diffAll = Math.abs(sumAll - targetAmount);
    if (diffAll <= maxAcceptableDiff) {
      closestDiff = diffAll;
      closestSum = sumAll;
      closestCombo = validEntries.map((e) => e.inv);
    }

    // Exploration bornée pour le sous-ensemble le plus proche (2..N factures)
    let approxNodes = 0;
    const MAX_APPROX_NODES = 12000;
    const approxPath: Invoice[] = [];
    const upperBound = targetAmount + maxAcceptableDiff;

    const dfsClosest = (idx: number, currentSum: number) => {
      if (approxNodes >= MAX_APPROX_NODES) return;
      approxNodes++;

      if (approxPath.length >= 2) {
        const diff = Math.abs(currentSum - targetAmount);
        if (diff <= maxAcceptableDiff && diff < closestDiff) {
          closestDiff = diff;
          closestSum = currentSum;
          closestCombo = [...approxPath];
        }
      }

      if (idx >= m) return;
      if (currentSum + suffixSums[idx] < targetAmount - maxAcceptableDiff) return;

      for (let i = idx; i < m; i++) {
        if (approxNodes >= MAX_APPROX_NODES) return;
        const nextSum = currentSum + candidates[i].amt;
        if (nextSum > upperBound) continue;
        approxPath.push(candidates[i].inv);
        dfsClosest(i + 1, nextSum);
        approxPath.pop();
      }
    };

    if (m >= 2) {
      dfsClosest(0, 0);
    }

    if (closestCombo && closestCombo.length >= 2) {
      addCombination(closestCombo, closestSum, "closest", true, closestDiff);
    }
  }

  return results;
}


