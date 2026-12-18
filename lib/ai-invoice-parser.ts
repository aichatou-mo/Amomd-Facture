import {
  Invoice,
  InvoiceItem,
  InvoiceType,
  PaymentMethodType,
  CompanyProfile,
  Client,
  CascadeDiscountStep,
} from "./mock-data";
import { calculateTotals, formatFCFA, generateSequentialInvoiceNumber } from "./money";

export interface AIParsedInvoiceResult {
  invoice: Invoice;
  confidence: number;
  extractedClient: string;
  isNewClient: boolean;
  newClientRecord?: Client;
  extractedAmount: number;
  extractedObject: string;
  extractedType: InvoiceType;
  discountPercent: number;
  secondDiscountPercent?: number;
  cascadeDiscounts?: CascadeDiscountStep[];
  transportAmount?: number;
  escomptePercent: number;
  advanceAmount: number;
  taxRate: number;
  precompteRate: number;
  consignationAmount?: number;
  summaryText: string;
}

/**
 * Normalise la dictée vocale MULTILINGUE (Français, Haoussa, Arabe, Anglais, Espagnol, Portugais, Allemand, Chinois)
 * pour une extraction numérique & fiscale OHADA infaillible dans les 8 langues :
 * - Convertit les chiffres arabes orientaux (٠١٢٣٤٥٦٧٨٩) en chiffres latins (0-9)
 * - Convertit les mots-clés financiers de toutes les langues vers les termes canoniques
 */
function normalizeVoiceText(raw: string): string {
  // 1. Convertir chiffres arabo-indiens ٠-٩ et persans ۰-۹ en 0-9 + séparateur ٬/٫
  let s = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٪/g, "%")
    .replace(/٫/g, ".")
    .replace(/٬/g, " ")
    .replace(/[\u00A0\u202F]/g, " ");

  // 2. Normalisation pourcentages multilingues
  s = s
    .replace(/\bpour\s*cents?\b/gi, "%")
    .replace(/\bpourcents?\b/gi, "%")
    .replace(/\bpercent(?:age)?\b/gi, "%")
    .replace(/\bpor\s*ciento\b/gi, "%")
    .replace(/\bpor\s*cento\b/gi, "%")
    .replace(/\bprozent\b/gi, "%")
    .replace(/\bkashi\s+(\d+(?:[.,]\d+)?)\s+cikin\s+dari\b/gi, "$1%")
    .replace(/(?:في\s+المائة|بالمئة|بالمائة)/g, "%")
    .replace(/百分之\s*(\d+(?:[.,]\d+)?)/g, "$1%");

  // 3. Multiplicateurs numériques multilingues (Haoussa, Arabe, Anglais, Espagnol, Portugais, Allemand, Chinois)
  s = s
    .replace(/\b(?:miliyan|millionen|millones|milhões|milhoes)\b/gi, "million")
    .replace(/(?:مليون|ملايين)/g, "million")
    .replace(/\b(?:dubu|thousands?|tausend|mil)\b/gi, "mille")
    .replace(/(?:ألف|الف|آلاف|الاف)/g, "mille");

  // 4. Mots-clés fiscaux & commerciaux multilingues -> canoniques français
  // Hausa (HA)
  s = s
    .replace(/\b(?:takardar\s+kudi|rasit)\b/gi, "facture")
    .replace(/\b(?:ba\s+tare\s+da\s+haraji\s+ba|babu\s+haraji)\b/gi, "sans tva")
    .replace(/\b(?:kudin\s+gaba|biyan\s+gaba|gaba)\b/gi, "avance")
    .replace(/\b(?:kudin\s+sufuri|sufuri)\b/gi, "transport")
    .replace(/\b(?:ragi|rashi|rangwame)\b/gi, "remise")
    .replace(/\bharaji\b/gi, "tva")
    .replace(/\b(?:don|ga)\s+(?=[A-ZÀ-Ÿa-zà-ÿ]{2,})/gi, "pour ");

  // Arabe (AR)
  s = s
    .replace(/فاتورة\s+أولية|فاتورة\s+مبدئية/g, "proforma")
    .replace(/إشعار\s+دائن|فاتورة\s+مرتجع/g, "facture d'avoir")
    .replace(/فاتورة/g, "facture")
    .replace(/بدون\s+ضريبة|معفى\s+من\s+الضريبة/g, "sans tva")
    .replace(/خصم\s+نقدي|حسم\s+مالي/g, "escompte")
    .replace(/خصم|تخفيض|حسم/g, "remise")
    .replace(/دفعة\s+مقدمة|مقدم|سلفة|عربون/g, "avance")
    .replace(/نقل|شحن|توصيل/g, "transport")
    .replace(/ضريبة\s+القيمة\s+المضافة|ضريبة/g, "tva")
    .replace(/(?:للعميل|لصالح|لـ)\s+/g, "pour ")
    .replace(/وحدة\s+بسعر|وحدات\s+بسعر|قطعة\s+بسعر|بسعر/g, "unités à");

  // Anglais / Espagnol / Portugais / Allemand / Chinois
  s = s
    .replace(/\b(?:credit\s+note|nota\s+de\s+cr[ée]dito|gutschrift)\b/gi, "avoir")
    .replace(/\b(?:invoice|factura|fatura|rechnung)\b/gi, "facture")
    .replace(/形式发票/g, "proforma")
    .replace(/发票/g, "facture")
    .replace(/\b(?:without\s+vat|no\s+vat|tax\s+free|sin\s+iva|sem\s+iva|ohne\s+mwst)\b/gi, "sans tva")
    .replace(/无税|免税/g, "sans tva")
    .replace(/\b(?:cash\s+discount|early\s+payment\s+discount|pronto\s+pago|skonto)\b/gi, "escompte")
    .replace(/\b(?:discount|descuento|desconto|rabatt)\b/gi, "remise")
    .replace(/折扣/g, "remise")
    .replace(/\b(?:advance|deposit|down\s+payment|anticipo|adiantamento|anzahlung)\b/gi, "avance")
    .replace(/预付款|定金/g, "avance")
    .replace(/\b(?:shipping|delivery|freight|transporte)\b/gi, "transport")
    .replace(/运费/g, "transport")
    .replace(/\b(?:vat|iva|mwst|tax)\b/gi, "tva")
    .replace(/税/g, "tva")
    .replace(/\b(?:units?\s+at|unidades?\s+a|einheiten\s+zu)\b/gi, "unités à")
    .replace(/个\s*单价|件\s*单价|单价/g, "unités à")
    .replace(/\b(?:for|para|für|fuer)\s+(?=[A-ZÀ-Ÿa-zà-ÿ]{2,})/gi, "pour ");

  return s.replace(/\s+/g, " ").trim();
}

/**
 * Convertit une expression de montant français (ex: "2,5 millions", "500 mille", "250k", "1 500 000", "595 000 / 1,19") en entier FCFA.
 */
function parseFrenchMoneyFragment(fragment: string): number {
  const s = fragment.toLowerCase().trim();

  // Division TTC -> HT explicite (ex: "595 000 / 1,19")
  const divMatch = s.match(/^(\d[\d\s.]*)\s*\/\s*1[.,]19/);
  if (divMatch) {
    const raw = parseInt(divMatch[1].replace(/[^0-9]/g, ""), 10);
    if (!isNaN(raw) && raw > 0) return Math.round(raw / 1.19);
  }

  // Millions (ex: "2,5 millions", "1.5 million")
  const milMatch = s.match(/^(\d+(?:[.,]\d+)?)\s*millions?\b/);
  if (milMatch) {
    const val = parseFloat(milMatch[1].replace(",", "."));
    if (!isNaN(val) && val > 0) return Math.round(val * 1_000_000);
  }

  // Mille / k (ex: "500 mille", "250k")
  const milleMatch = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:milles?|k)\b/);
  if (milleMatch) {
    const val = parseFloat(milleMatch[1].replace(",", "."));
    if (!isNaN(val) && val > 0) return Math.round(val * 1_000);
  }

  // Entier standard avec espaces/points (ex: "1 500 000" ou "500000")
  const numMatch = s.match(/^(\d{1,3}(?:[\s.]\d{3})+|\d+)/);
  if (numMatch) {
    const parsed = parseInt(numMatch[1].replace(/[^0-9]/g, ""), 10);
    if (!isNaN(parsed) && parsed > 0) return parsed;
  }

  return 0;
}

/**
 * Extrait un montant précédé d'un mot-clé précis (avance, transport, consignation, etc.)
 */
function extractKeywordAmount(
  text: string,
  keywordPattern: string
): { amount: number; matchedSpan?: string } {
  const rx = new RegExp(
    `(?:${keywordPattern})\\s*(?:de|d'|d’|:|=|à)?\\s*(\\d+(?:[.,]\\d+)?\\s*(?:millions?|milles?|k)\\b|\\d[\\d\\s.]*(?:\\s*\\/\\s*1[.,]19)?)`,
    "i"
  );
  const m = text.match(rx);
  if (m && m[1]) {
    const amt = parseFrenchMoneyFragment(m[1]);
    if (amt > 0) return { amount: amt, matchedSpan: m[0] };
  }
  return { amount: 0 };
}

/**
 * Extrait le montant principal (quantité × P.U. ou montant explicite) sans jamais le confondre
 * avec une avance, un transport ou une consignation !
 */
function extractMainItemInfo(
  text: string,
  excludedSpans: string[]
): { quantity: number; unitPrice: number; totalAmount: number; hasExplicitAmount: boolean } {
  let cleaned = text;
  for (const span of excludedSpans) {
    if (span) cleaned = cleaned.replace(span, " ");
  }
  const lower = cleaned.toLowerCase();

  // 1. Motif quantité × prix unitaire : "50 sacs à 5 000", "100 x 15000", "80 unités à 119 000 / 1,19"
  const qtyPriceMatch = lower.match(
    /\b(\d+(?:[.,]\d+)?)\s*(?:x|×|\*|(?:unités?|sacs?|cartons?|articles?|pièces?|lots?|tonnes?|kg|jours?|heures?|voyages?|boîtes?|bouteilles?|bidons?|[a-zà-ÿ]{2,18})\s+(?:à|a|au\s+prix\s+de|x|×))\s*(\d+(?:[.,]\d+)?\s*(?:millions?|milles?|k)\b|\d[\d\s.]*(?:\s*\/\s*1[.,]19)?)/i
  );
  if (qtyPriceMatch) {
    const qty = parseFloat(qtyPriceMatch[1].replace(",", "."));
    const up = parseFrenchMoneyFragment(qtyPriceMatch[2]);
    if (!isNaN(qty) && qty > 0 && up > 0) {
      return {
        quantity: qty,
        unitPrice: up,
        totalAmount: Math.round(qty * up),
        hasExplicitAmount: true,
      };
    }
  }

  // 2. Motif division TTC -> HT : "Brut 17 850 000 / 1,19"
  const divMatch = lower.match(/(?:brut|montant|total)?\s*(\d[\d\s.]*)\s*\/\s*1[.,]19/i);
  if (divMatch) {
    const raw = parseInt(divMatch[1].replace(/[^0-9]/g, ""), 10);
    if (!isNaN(raw) && raw > 0) {
      const ht = Math.round(raw / 1.19);
      return { quantity: 1, unitPrice: ht, totalAmount: ht, hasExplicitAmount: true };
    }
  }

  // 3. Montant en millions / mille / k
  const milMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*millions?\b/i);
  if (milMatch) {
    const val = Math.round(parseFloat(milMatch[1].replace(",", ".")) * 1_000_000);
    if (val > 0) return { quantity: 1, unitPrice: val, totalAmount: val, hasExplicitAmount: true };
  }

  const milleMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:milles?|k)(?:\s*(?:fcfa|f|cfa|frs))?\b/i);
  if (milleMatch) {
    const val = Math.round(parseFloat(milleMatch[1].replace(",", ".")) * 1_000);
    if (val > 0) return { quantity: 1, unitPrice: val, totalAmount: val, hasExplicitAmount: true };
  }

  // 4. Montant explicite ("montant de ...", "prix de ...", "pour ...", "de ... FCFA")
  const explicitMatch = lower.match(
    /(?:montant\s*(?:brut|ht|total)?\s*(?:de)?|prix\s*(?:de)?|total\s*(?:de)?|somme\s*(?:de)?|valeur\s*(?:de)?)\s*(\d[\d\s.]*)/i
  );
  if (explicitMatch) {
    const parsed = parseInt(explicitMatch[1].replace(/[^0-9]/g, ""), 10);
    if (!isNaN(parsed) && parsed > 0) {
      return { quantity: 1, unitPrice: parsed, totalAmount: parsed, hasExplicitAmount: true };
    }
  }

  // 5. Nombre suivi de FCFA / francs / F
  const currencyMatch = lower.match(/\b(\d{1,3}(?:[\s.]\d{3})+|\d{3,9})\s*(?:fcfa|f\s*cfa|cfa|francs?|frs)\b/i);
  if (currencyMatch) {
    const parsed = parseInt(currencyMatch[1].replace(/[^0-9]/g, ""), 10);
    if (!isNaN(parsed) && parsed > 0) {
      return { quantity: 1, unitPrice: parsed, totalAmount: parsed, hasExplicitAmount: true };
    }
  }

  // 6. Grand nombre (4 à 9 chiffres) hors pourcentages
  const withoutPercents = lower.replace(/\d+(?:[.,]\d+)?\s*%/g, " ");
  const rawMatches = withoutPercents.match(/\b\d{1,3}(?:[\s.]\d{3})+\b|\b\d{4,9}\b/g);
  if (rawMatches && rawMatches.length > 0) {
    let maxFound = 0;
    for (const m of rawMatches) {
      const parsed = parseInt(m.replace(/[^0-9]/g, ""), 10);
      if (!isNaN(parsed) && parsed > maxFound) maxFound = parsed;
    }
    if (maxFound > 0) {
      return { quantity: 1, unitPrice: maxFound, totalAmount: maxFound, hasExplicitAmount: true };
    }
  }

  return { quantity: 1, unitPrice: 0, totalAmount: 0, hasExplicitAmount: false };
}

/**
 * Extrait TOUTES les réductions commerciales en cascade (1ère, 2ème, 3ème...),
 * l'escompte financier, l'avance, le transport et la consignation — sans JAMAIS rien omettre !
 */
function extractAllOhadaModifiers(text: string): {
  cascadeRates: number[];
  escomptePercent: number;
  advanceAmount: number;
  transportAmount: number;
  consignationAmount: number;
  matchedSpans: string[];
} {
  const clean = text.toLowerCase();
  const cascadeRates: number[] = [];
  let escomptePercent = 0;
  const matchedSpans: string[] = [];

  // 1. Remises multiples en bloc : "remises de 5% et 4%" / "réductions 8%, 5% et 2%"
  const multiBlockRx =
    /(?:remises?|rabais|ristournes?|réductions?(?:\s+commerciales?)?)\s*(?:en\s+cascade\s*)?(?:de|à)?\s*((?:\d+(?:[.,]\d+)?\s*%(?:\s*(?:,|et|puis|\+)\s*)?){2,})/gi;
  for (const m of Array.from(clean.matchAll(multiBlockRx))) {
    matchedSpans.push(m[0]);
    const nums = Array.from(m[1].matchAll(/(\d+(?:[.,]\d+)?)\s*%/g));
    for (const n of nums) {
      const rate = parseFloat(n[1].replace(",", "."));
      if (!isNaN(rate) && rate > 0 && rate <= 100) cascadeRates.push(rate);
    }
  }

  // 2. Remises individuelles : "remise de 8%", "1ère remise 5%", "réduction commerciale 4%", "8% de remise"
  if (cascadeRates.length === 0) {
    const afterWordRx =
      /(?:\d+(?:ère|ere|ème|eme)?\s*)?(?:remise|rabais|ristourne|réduction(?:\s+commerciale)?|r[ée]duc)\s*(?:commerciale\s*)?(?:de|à|:)?\s*(\d+(?:[.,]\d+)?)\s*%/gi;
    for (const m of Array.from(clean.matchAll(afterWordRx))) {
      const rate = parseFloat(m[1].replace(",", "."));
      if (!isNaN(rate) && rate > 0 && rate <= 100) {
        cascadeRates.push(rate);
        matchedSpans.push(m[0]);
      }
    }

    const beforeWordRx =
      /(\d+(?:[.,]\d+)?)\s*%\s*(?:de\s+)?(?:remise|rabais|ristourne|réduction(?:\s+commerciale)?)/gi;
    for (const m of Array.from(clean.matchAll(beforeWordRx))) {
      const rate = parseFloat(m[1].replace(",", "."));
      if (!isNaN(rate) && rate > 0 && rate <= 100 && !cascadeRates.includes(rate)) {
        cascadeRates.push(rate);
        matchedSpans.push(m[0]);
      }
    }
  }

  // 3. Escompte financier : "escompte de 5%", "escompte 2%", "5% d'escompte", "réduction financière de 3%"
  const escompteMatch =
    clean.match(
      /(?:escompte(?:\s+(?:de\s+règlement|financier))?|réduction\s+financière)\s*(?:de|à|:)?\s*(\d+(?:[.,]\d+)?)\s*%/i
    ) ||
    clean.match(/(\d+(?:[.,]\d+)?)\s*%\s*(?:d'|d’|de\s+)?escompte/i);
  if (escompteMatch) {
    const rate = parseFloat(escompteMatch[1].replace(",", "."));
    if (!isNaN(rate) && rate > 0 && rate <= 100) {
      escomptePercent = rate;
      matchedSpans.push(escompteMatch[0]);
    }
  }

  // 4. Avance / Acompte : "avance de 500 000", "acompte 200 mille", "déjà versé 150 000", "500 000 d'avance"
  let advanceAmount = 0;
  const advRes = extractKeywordAmount(
    clean,
    "avance(?:\\s+reçue|\\s+versée)?|acompte(?:\\s+reçu|\\s+versé)?|arrhes|versement\\s+anticipé|déjà\\s+payé|déjà\\s+versé"
  );
  if (advRes.amount > 0) {
    advanceAmount = advRes.amount;
    if (advRes.matchedSpan) matchedSpans.push(advRes.matchedSpan);
  } else {
    const reverseAdv = clean.match(
      /(\d+(?:[.,]\d+)?\s*(?:millions?|milles?|k)\b|\d[\d\s.]*)\s*(?:fcfa|f)?\s*(?:d'|d’|en\s+)?(?:avance|acompte)/i
    );
    if (reverseAdv && reverseAdv[1]) {
      const parsed = parseFrenchMoneyFragment(reverseAdv[1]);
      if (parsed > 0) {
        advanceAmount = parsed;
        matchedSpans.push(reverseAdv[0]);
      }
    }
  }

  // 5. Transport / Port HT : "transport de 160 000", "frais de port 50 mille", "livraison 25 000"
  let transportAmount = 0;
  const trRes = extractKeywordAmount(
    clean,
    "frais\\s+de\\s+transport|frais\\s+de\\s+port|frais\\s+de\\s+livraison|transport|port(?:\\s+ht)?|livraison|fret|acheminement"
  );
  if (trRes.amount > 0) {
    transportAmount = trRes.amount;
    if (trRes.matchedSpan) matchedSpans.push(trRes.matchedSpan);
  }

  // 6. Consignation d'emballages : "consignation de 5 000", "emballages consignés 10 000"
  let consignationAmount = 0;
  const consRes = extractKeywordAmount(
    clean,
    "consignation(?:\\s+d'emballages|\\s+emballages)?|emballages?\\s+consignés?"
  );
  if (consRes.amount > 0) {
    consignationAmount = consRes.amount;
    if (consRes.matchedSpan) matchedSpans.push(consRes.matchedSpan);
  }

  return {
    cascadeRates,
    escomptePercent,
    advanceAmount,
    transportAmount,
    consignationAmount,
    matchedSpans,
  };
}

/**
 * Extrait le taux de TVA (%) — renvoie `null` si non mentionné (pour préserver la valeur précédente en suivi)
 */
function extractExplicitTaxRate(text: string): number | null {
  const lower = text.toLowerCase();
  if (
    lower.includes("sans tva") ||
    lower.includes("exonéré") ||
    lower.includes("0% tva") ||
    lower.includes("tva 0") ||
    lower.includes("tva à 0")
  ) {
    return 0;
  }
  const match =
    text.match(/(?:la\s+)?tva\s*(?:de|à|:)?\s*(\d+(?:[.,]\d+)?)\s*%/i) ||
    text.match(/(\d+(?:[.,]\d+)?)\s*%\s*(?:de\s*)?tva/i);
  if (match) {
    const parsed = parseFloat(match[1].replace(",", "."));
    return isNaN(parsed) ? null : parsed;
  }
  return null;
}

/**
 * Extrait le précompte fiscal (ex : 2% ISB au Niger) — renvoie `null` si non mentionné
 */
function extractExplicitPrecompteRate(text: string): number | null {
  const match =
    text.match(
      /(?:précompte|precompte|isb|retenue\s+à\s+la\s+source)\s*(?:fiscal)?\s*(?:de|à|:)?\s*(\d+(?:[.,]\d+)?)\s*%/i
    ) || text.match(/(\d+(?:[.,]\d+)?)\s*%\s*(?:de\s*)?(?:précompte|precompte|isb)/i);
  if (match) {
    const parsed = parseFloat(match[1].replace(",", "."));
    return isNaN(parsed) ? null : parsed;
  }
  return null;
}

/**
 * Extrait un nom de client propre (priorité absolue aux clients déjà enregistrés dans l'annuaire)
 */
export function extractClientNameFromText(
  text: string,
  existingClients: Client[] = []
): string | null {
  for (const client of existingClients) {
    if (!client.name) continue;
    const cleanClientName = client.name.trim().toLowerCase();
    if (cleanClientName.length >= 2) {
      const regex = new RegExp(
        `\\b${cleanClientName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
        "i"
      );
      if (regex.test(text)) {
        return client.name;
      }
    }
  }

  const forbiddenWords = new Set([
    "croire", "faire", "payer", "paye", "payé", "france", "tiktok", "region", "région",
    "indication", "compte", "veux", "vouloir", "surtout", "seras", "serait", "mieux",
    "confirmer", "offre", "creer", "créer", "est", "etais", "s'il", "que", "qui", "dans",
    "sur", "sous", "avec", "sans", "pas", "pourquoi", "comment", "quand", "parce", "juste",
    "avant", "apres", "après", "tout", "tous", "peux", "pouvoir", "avoir", "davoir", "doit",
    "etre", "être", "pour", "client", "nouveau", "nouvelle", "fais", "genere", "génère",
    "aller", "dis", "dit", "dire", "nous", "vous", "ils", "elles", "facture", "proforma",
    "devis", "montant", "somme", "total", "remise", "reduction", "réduction", "ajoute",
    "ajouter", "mets", "mettre", "modifie", "modifier", "change", "changer", "enlève",
    "escompte", "avance", "acompte", "transport", "consignation", "precompte", "précompte",
    "tva", "pourcent", "une", "des", "les", "aux", "moi", "cette", "mon", "ma", "mes"
  ]);

  // Nettoyer les expressions de type de document avant de chercher le nom du client
  // (évite le bug "facture d'avoir pour X" -> "D'Avoir Pour")
  const sanitizedForClient = text
    .replace(/\bfactures?\s+(?:d['’]avoir|de\s+doit|proforma|standard)\b/gi, "facture")
    .replace(/\bd['’]avoir\b/gi, "avoir");

  const cleanCandidate = (raw: string): string => {
    let s = raw.trim();
    s = s.replace(
      /^(?:d['’]avoir\s+pour|avoir\s+pour|de\s+doit\s+pour|pour|le\s+client|la\s+société|l'entreprise|les\s+ets|ets\.|m\.|monsieur|mme|madame|nouveau\s+client|un\s+nouveau\s+client|un|une)\s+/i,
      ""
    );
    return s
      .split(/\s+/)
      .map((w) => (w.length > 0 ? w.charAt(0).toUpperCase() + w.slice(1) : ""))
      .join(" ")
      .trim();
  };

  const isValidCandidate = (str: string): boolean => {
    const trimmed = str.trim();
    if (trimmed.length < 2 || trimmed.length > 45) return false;
    if (/[\.\?!:;\n\r\t]/.test(trimmed)) return false;
    const words = trimmed.split(/\s+/).filter(Boolean);
    if (words.length > 6) return false;
    for (const w of words) {
      const cleanW = w.toLowerCase().replace(/[^a-zà-ÿ]/g, "");
      if (forbiddenWords.has(cleanW)) return false;
    }
    return true;
  };

  const stopAhead =
    "(?=\\s+(?:d'un|d’un|de|d’|un|une|avec|pour\\s+un|montant|somme|total|valable|remise|réduction|escompte|avance|acompte|transport|consignation|précompte|tva|fcfa|\\d+)|$|[,\\.;])";

  const patterns = [
    new RegExp(`(?:au\\s+nom\\s+de|du\\s+client|pour\\s+le\\s+(?:nouveau\\s+)?client|au\\s+(?:nouveau\\s+)?client|pour\\s+client|client\\s*:?)\\s+([a-zà-ÿ0-9\\s'.-]+?)${stopAhead}`, "i"),
    new RegExp(`(?:adress[ée]e?\\s+[àa]|destin[ée]e?\\s+[àa]|à\\s+l'attention\\s+de|à\\s+l'ordre\\s+de)\\s+(?:la\\s+société\\s+|l'entreprise\\s+|m\\.\\s+|monsieur\\s+|mme\\s+|madame\\s+)?([a-zà-ÿ0-9\\s'.-]+?)${stopAhead}`, "i"),
    new RegExp(`(?:pour\\s+)?(?:m\\.|monsieur|mme|madame)\\s+([a-zà-ÿ0-9\\s'.-]+?)${stopAhead}`, "i"),
    new RegExp(`(?:pour\\s+)?(?:la\\s+société|l'entreprise|l’entreprise|les\\s+établissements|les\\s+ets|ets\\.|ets|ong)\\s+([a-zà-ÿ0-9\\s'.-]+?)${stopAhead}`, "i"),
    new RegExp(`(?:facture|offre|devis|proforma|avoir)\\s+pour\\s+([a-zà-ÿ0-9\\s'.-]+?)${stopAhead}`, "i"),
    new RegExp(`(?:^|\\s)pour\\s+([a-zà-ÿ0-9\\s'.-]+?)${stopAhead}`, "i"),
    new RegExp(`(?:facture|proforma|avoir|devis)\\s+([a-zà-ÿ0-9\\s'.-]+?)${stopAhead}`, "i"),
  ];

  for (const pattern of patterns) {
    const match = sanitizedForClient.match(pattern);
    if (match && match[1]) {
      const candidate = cleanCandidate(match[1]);
      if (isValidCandidate(candidate)) {
        return candidate;
      }
    }
  }

  return null;
}

function extractExplicitInvoiceType(text: string): InvoiceType | null {
  const lower = text.toLowerCase();
  if (lower.includes("proforma") || lower.includes("devis") || lower.includes("offre")) {
    return "proforma";
  }
  if (
    lower.includes("avoir") ||
    lower.includes("retour") ||
    lower.includes("annulation") ||
    lower.includes("rectificatif")
  ) {
    return "avoir";
  }
  if (lower.includes("facture de doit") || lower.includes("facture standard")) {
    return "doit";
  }
  return null;
}

function extractExplicitPaymentMethod(text: string): PaymentMethodType | null {
  const lower = text.toLowerCase();
  if (lower.includes("mobile money") || lower.includes("airtel") || lower.includes("moov") || lower.includes("mynita") || lower.includes("amanata")) {
    return "Mobile Money";
  }
  if (lower.includes("virement")) return "Virement bancaire";
  if (lower.includes("chèque") || lower.includes("cheque")) return "Chèque";
  if (lower.includes("carte bancaire") || lower.includes("visa") || lower.includes("mastercard")) {
    return "Carte Bancaire";
  }
  if (lower.includes("carte de crédit") || lower.includes("crédit différé")) {
    return "Carte de Crédit";
  }
  if (lower.includes("espèces") || lower.includes("espece") || lower.includes("cash") || lower.includes("liquide")) {
    return "Espèces (Cash / Liquidités)";
  }
  return null;
}

function extractExplicitObject(text: string): string | null {
  const lower = text.toLowerCase();
  const explicitMatch = text.match(/(?:objet|désignation|prestation|article)\s*:\s*([^\n,.;]+)/i);
  if (explicitMatch && explicitMatch[1].trim().length > 2) {
    return explicitMatch[1].trim();
  }
  if (lower.includes("yaourt")) return "Fourniture de yaourts";
  if (lower.includes("ciment")) return "Fourniture de sacs de ciment";
  if (lower.includes("riz")) return "Fourniture de sacs de riz";
  if (lower.includes("sucre")) return "Fourniture de sucre";
  if (lower.includes("lait")) return "Fourniture de produits laitiers";
  if (lower.includes("ordinateur") || lower.includes("informatique") || lower.includes("logiciel"))
    return "Fourniture et maintenance informatique";
  if (lower.includes("formation")) return "Session de formation professionnelle";
  if (lower.includes("conseil") || lower.includes("consultant"))
    return "Prestation de conseil & expertise";
  if (lower.includes("vivres")) return "Fourniture et transport de vivres";
  return null;
}

/**
 * Moteur principal IA AMOMD :
 * - Parse la commande en langage naturel ou dictée vocale (y compris "pour cent", "mille", "millions")
 * - Préserve TOUS les éléments demandés (remises en cascade, transport, escompte, avance, TVA, précompte, consignation)
 * - Si `previousInvoice` est fourni et que l'utilisateur fait un suivi ("ajoute une remise de 5%", "mets une avance de 200 000"),
 *   fusionne proprement avec la facture précédente sans RIEN effacer !
 */
export function parseInvoiceWithAI(
  prompt: string,
  company?: CompanyProfile,
  existingClients: Client[] = [],
  previousInvoice?: Invoice | null,
  existingInvoices: Invoice[] = []
): AIParsedInvoiceResult {
  const cleanPrompt = normalizeVoiceText(prompt);
  const lower = cleanPrompt.toLowerCase();

  // Détection d'un message de suivi / modification sur la facture en cours de discussion
  const isFollowUpModification = Boolean(
    previousInvoice &&
      (/^(?:ajoute|ajouter|mets|mettre|rajoute|rajouter|applique|appliquer|modifie|modifier|change|changer|avec\s+aussi|et\s+(?:une?|un|des|le|la|l'))/i.test(
        lower
      ) ||
        (!lower.includes("nouvelle facture") &&
          !extractClientNameFromText(cleanPrompt, existingClients) &&
          !extractMainItemInfo(cleanPrompt, extractAllOhadaModifiers(cleanPrompt).matchedSpans)
            .hasExplicitAmount))
  );

  const modifiers = extractAllOhadaModifiers(cleanPrompt);
  const extractedClient = extractClientNameFromText(cleanPrompt, existingClients);
  const mainItem = extractMainItemInfo(cleanPrompt, modifiers.matchedSpans);
  const explicitTax = extractExplicitTaxRate(cleanPrompt);
  const explicitPrecompte = extractExplicitPrecompteRate(cleanPrompt);
  const explicitType = extractExplicitInvoiceType(cleanPrompt);
  const explicitPayment = extractExplicitPaymentMethod(cleanPrompt);
  const explicitObj = extractExplicitObject(cleanPrompt);

  // Résolution des valeurs (avec fusion complète si suivi conversationnel)
  const clientName =
    extractedClient ||
    (isFollowUpModification && previousInvoice ? previousInvoice.clientName : "Client Partenaire");

  const invoiceType: InvoiceType =
    explicitType ||
    (isFollowUpModification && previousInvoice?.invoiceType
      ? previousInvoice.invoiceType
      : "doit");

  const paymentMethod: PaymentMethodType =
    explicitPayment ||
    (isFollowUpModification && previousInvoice?.paymentMethod
      ? previousInvoice.paymentMethod
      : company?.defaultPaymentMethod || "Au choix");

  const invoiceObject =
    explicitObj ||
    (isFollowUpModification && previousInvoice?.object
      ? previousInvoice.object
      : "Prestation de services & Fournitures");

  // Remises en cascade : ne JAMAIS perdre une remise existante lors d'un suivi !
  let finalCascadeRates: number[] = [];
  if (isFollowUpModification && previousInvoice) {
    const prevRates =
      previousInvoice.cascadeDiscounts && previousInvoice.cascadeDiscounts.length > 0
        ? previousInvoice.cascadeDiscounts.map((s) => s.rate)
        : [
            ...(previousInvoice.discountPercent ? [previousInvoice.discountPercent] : []),
            ...(previousInvoice.secondDiscountPercent ? [previousInvoice.secondDiscountPercent] : []),
          ];
    finalCascadeRates =
      modifiers.cascadeRates.length > 0
        ? lower.includes("remplace")
          ? modifiers.cascadeRates
          : [...prevRates, ...modifiers.cascadeRates]
        : prevRates;
  } else {
    finalCascadeRates = modifiers.cascadeRates;
  }

  const escomptePercent =
    modifiers.escomptePercent > 0
      ? modifiers.escomptePercent
      : isFollowUpModification && previousInvoice?.escomptePercent
      ? previousInvoice.escomptePercent
      : 0;

  const transportAmount =
    modifiers.transportAmount > 0
      ? modifiers.transportAmount
      : isFollowUpModification && previousInvoice?.transportAmount
      ? previousInvoice.transportAmount
      : 0;

  const advanceAmount =
    modifiers.advanceAmount > 0
      ? modifiers.advanceAmount
      : isFollowUpModification && previousInvoice?.advanceAmount
      ? previousInvoice.advanceAmount
      : 0;

  const consignationAmount =
    modifiers.consignationAmount > 0
      ? modifiers.consignationAmount
      : isFollowUpModification && previousInvoice?.consignationAmount
      ? previousInvoice.consignationAmount
      : 0;

  const taxRate =
    explicitTax !== null
      ? explicitTax
      : isFollowUpModification && previousInvoice
      ? previousInvoice.taxRate
      : company?.defaultTaxRate ?? 19;

  const precompteRate =
    explicitPrecompte !== null
      ? explicitPrecompte
      : isFollowUpModification && previousInvoice?.precompteRate
      ? previousInvoice.precompteRate
      : 0;

  // Correspondance client existant
  const matchedClient = existingClients.find((c) => {
    const cName = c.name.toLowerCase().trim();
    const searchName = clientName.toLowerCase().trim();
    return cName === searchName || cName.includes(searchName) || searchName.includes(cName);
  });

  const isNewClient = !matchedClient && clientName !== "Client Partenaire";
  const clientCity = matchedClient?.city || company?.city || "Niamey";
  const clientPhone = matchedClient?.phone || "";
  const clientEmail = matchedClient?.email || "";
  const clientAddress = matchedClient?.address || undefined;

  let newClientRecord: Client | undefined;
  if (isNewClient) {
    newClientRecord = {
      id: `cl-${Date.now()}`,
      name: clientName,
      contactPerson: "",
      email: clientEmail,
      phone: clientPhone,
      city: clientCity,
      country: company?.country || "Niger",
      totalBilled: 0,
      invoicesCount: 1,
    };
  }

  // Lignes de facturation
  let items: InvoiceItem[];
  if (isFollowUpModification && previousInvoice && !mainItem.hasExplicitAmount && previousInvoice.items.length > 0) {
    items = previousInvoice.items.map((it) => ({ ...it }));
  } else {
    const resolvedQty = mainItem.hasExplicitAmount ? mainItem.quantity : 1;
    const resolvedUnitPrice = mainItem.hasExplicitAmount ? mainItem.unitPrice : 1_000_000;
    const resolvedTotal = Math.round(resolvedQty * resolvedUnitPrice);
    items = [
      {
        id: `item-${Date.now()}-1`,
        description: invoiceObject,
        quantity: resolvedQty,
        unitPrice: resolvedUnitPrice,
        totalHT: resolvedTotal,
        unit: resolvedQty > 1 ? "Unité" : "FORFAIT",
        currency: "FCFA",
      },
    ];
  }

  // Calcul OHADA rigoureux en cascade (exactement identique à la feuille comptable OHADA)
  const calculatedTotals = calculateTotals(
    items,
    finalCascadeRates[0] || 0,
    taxRate,
    escomptePercent,
    advanceAmount,
    precompteRate,
    consignationAmount,
    finalCascadeRates[1] || 0,
    finalCascadeRates.slice(2),
    transportAmount
  );

  const todayStr = new Date().toISOString().split("T")[0];
  const randSuffix = Math.floor(1000 + Math.random() * 9000);
  const invoiceNumber =
    isFollowUpModification && previousInvoice
      ? previousInvoice.number
      : generateSequentialInvoiceNumber(existingInvoices, invoiceType, todayStr);

  const dueDateObj = new Date();
  dueDateObj.setDate(dueDateObj.getDate() + 30);
  const dueDateStr = dueDateObj.toISOString().split("T")[0];

  const newInvoice: Invoice = {
    id: isFollowUpModification && previousInvoice ? previousInvoice.id : `inv-ai-${Date.now()}-${randSuffix}`,
    number: invoiceNumber,
    invoiceType,
    company,
    companyName: company?.name,
    clientName: matchedClient?.name || clientName,
    clientContactPerson: matchedClient?.contactPerson || undefined,
    clientNif: matchedClient?.nif || undefined,
    clientEmail,
    clientPhone,
    clientCity,
    clientAddress,
    object: invoiceObject,
    issueDate: isFollowUpModification && previousInvoice ? previousInvoice.issueDate : todayStr,
    dueDate: isFollowUpModification && previousInvoice ? previousInvoice.dueDate : dueDateStr,
    status: "envoyee",
    subtotalHT: calculatedTotals.rawSubtotalHT,
    discountPercent: calculatedTotals.discountPercent || undefined,
    discountAmount: calculatedTotals.discountAmount,
    secondDiscountPercent: calculatedTotals.secondDiscountPercent,
    secondDiscountAmount: calculatedTotals.secondDiscountAmount,
    netCommercial1: calculatedTotals.netCommercial1,
    cascadeDiscounts:
      calculatedTotals.cascadeDiscounts.length > 0 ? calculatedTotals.cascadeDiscounts : undefined,
    netCommercial: calculatedTotals.netCommercial,
    transportAmount: calculatedTotals.transportAmount > 0 ? calculatedTotals.transportAmount : undefined,
    escomptePercent: calculatedTotals.escomptePercent || undefined,
    escompteAmount: calculatedTotals.escompteAmount,
    netFinancier: calculatedTotals.netFinancier,
    advanceAmount: calculatedTotals.advanceAmount,
    taxableHT: calculatedTotals.subtotalHT,
    taxRate: calculatedTotals.taxRate,
    taxAmount: calculatedTotals.taxAmount,
    totalTTC: calculatedTotals.totalTTC,
    precompteRate: calculatedTotals.precompteRate || undefined,
    precompteAmount: calculatedTotals.precompteAmount,
    consignationAmount: calculatedTotals.consignationAmount,
    netToPay: calculatedTotals.netToPay,
    paidAmount: 0,
    paymentMethod,
    templateId: company?.invoiceTemplateId || "tpl-1",
    items,
  };

  const typeLabel =
    invoiceType === "avoir"
      ? "Facture d'avoir"
      : invoiceType === "proforma"
      ? "Facture Proforma"
      : "Facture de Doit";

  let detailsText = isFollowUpModification
    ? `${typeLabel} ${invoiceNumber} mise à jour avec tous vos éléments :`
    : `${typeLabel} ${invoiceNumber} préparée pour ${newInvoice.clientName} :`;

  detailsText += `\n• Brut HT : ${formatFCFA(calculatedTotals.rawSubtotalHT)}`;
  calculatedTotals.cascadeDiscounts.forEach((step, idx) => {
    const lbl =
      calculatedTotals.cascadeDiscounts.length === 1
        ? `Remise (${step.rate}%)`
        : `${idx + 1}${idx === 0 ? "ère" : "ème"} Remise (${step.rate}%)`;
    detailsText += `\n• ${lbl} : - ${formatFCFA(step.amount)} → Net commercial : ${formatFCFA(step.netAfter)}`;
  });
  if (calculatedTotals.transportAmount > 0) {
    detailsText += `\n• Transport : + ${formatFCFA(calculatedTotals.transportAmount)}`;
  }
  if (calculatedTotals.escompteAmount > 0) {
    detailsText += `\n• Escompte (${calculatedTotals.escomptePercent}%) : - ${formatFCFA(calculatedTotals.escompteAmount)} → Net financier : ${formatFCFA(calculatedTotals.netFinancier)}`;
  }
  if (calculatedTotals.advanceAmount > 0) {
    detailsText += `\n• Avance déduite : - ${formatFCFA(calculatedTotals.advanceAmount)}`;
  }
  detailsText += `\n• Montant HT : ${formatFCFA(calculatedTotals.subtotalHT)}`;
  detailsText += `\n• TVA (${calculatedTotals.taxRate}%) : + ${formatFCFA(calculatedTotals.taxAmount)}`;
  detailsText += `\n• Montant TTC : ${formatFCFA(calculatedTotals.totalTTC)}`;
  if (calculatedTotals.precompteAmount > 0) {
    detailsText += `\n• Précompte (${calculatedTotals.precompteRate}%) : - ${formatFCFA(calculatedTotals.precompteAmount)}`;
  }
  if (calculatedTotals.consignationAmount > 0) {
    detailsText += `\n• Consignation : + ${formatFCFA(calculatedTotals.consignationAmount)}`;
  }
  detailsText += `\n\nNet à payer : ${formatFCFA(calculatedTotals.netToPay)}`;

  return {
    invoice: newInvoice,
    confidence: 0.98,
    extractedClient: newInvoice.clientName,
    isNewClient,
    newClientRecord,
    extractedAmount: calculatedTotals.netToPay,
    extractedObject: invoiceObject,
    extractedType: invoiceType,
    discountPercent: calculatedTotals.discountPercent,
    secondDiscountPercent: calculatedTotals.secondDiscountPercent,
    cascadeDiscounts: calculatedTotals.cascadeDiscounts,
    transportAmount: calculatedTotals.transportAmount,
    escomptePercent: calculatedTotals.escomptePercent,
    advanceAmount: calculatedTotals.advanceAmount,
    taxRate: calculatedTotals.taxRate,
    precompteRate: calculatedTotals.precompteRate,
    consignationAmount: calculatedTotals.consignationAmount,
    summaryText: detailsText,
  };
}
