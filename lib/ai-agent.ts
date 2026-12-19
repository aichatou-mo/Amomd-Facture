import { Client, CompanyProfile, Invoice, InvoiceStatus } from "./mock-data";
import { formatFCFA, calculateTotals } from "./money";
import {
  AIParsedInvoiceResult,
  parseInvoiceWithAI,
} from "./ai-invoice-parser";

export type AgentActionType =
  | "conversation"
  | "analytics"
  | "invoice_list"
  | "client_created"
  | "invoice_created"
  | "invoice_modified"
  | "status_updated";

export interface AgentKPI {
  label: string;
  value: string;
  sub?: string;
  tone?: "default" | "success" | "warning" | "danger";
}

export interface AgentResponse {
  action: AgentActionType;
  text: string;
  generatedResult?: AIParsedInvoiceResult;
  createdClient?: Client;
  kpis?: AgentKPI[];
  matchedInvoices?: Invoice[];
  updatedInvoice?: Invoice;
  suggestions?: string[];
}

function stripAccents(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function isGreetingOrSmallTalk(raw: string): "greeting" | "thanks" | "help" | "bye" | null {
  const s = stripAccents(raw).replace(/[!.,?;:]+/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return null;

  // Si le message contient une intention métier claire, ne pas le traiter comme une simple salutation
  const hasBusinessKeyword =
    /(?:facture|proforma|avoir|devis|client|analyse|bilan|stat|retard|impaye|payee?|encaisse|attente|combien|cherche|trouve|modifie|change|corrige|supprime|cree|ajoute|remise|escompte|tva|avance|transport|fcfa|cfa)/.test(
      s
    ) || /\d{3,}/.test(s);

  if (
    !hasBusinessKeyword &&
    /^(?:salut|bonjour|bonsoir|hello|hi|hey|coucou|salam|sannu|yo|bsr|bjr|slt|ca\s+va|comment\s+ca\s+va|comment\s+vas[- ]tu|tu\s+vas\s+bien|bon\s+jour)\b/.test(
      s
    )
  ) {
    return "greeting";
  }

  if (
    !hasBusinessKeyword &&
    /^(?:merci|super|thanks|thank\s+you|parfait|genial|top|ok|d'accord|c'est\s+bon|tres\s+bien)\b/.test(
      s
    )
  ) {
    return "thanks";
  }

  if (
    !hasBusinessKeyword &&
    /^(?:au\s+revoir|bye|a\s+bientot|a\s+plus|bonne\s+journee|bonne\s+soiree|ciao)\b/.test(
      s
    )
  ) {
    return "bye";
  }

  if (
    /^(?:aide|help|menu)$/.test(s) ||
    /(?:que\s+peux[- ]tu\s+faire|comment\s+ca\s+marche|tu\s+fais\s+quoi|tes\s+fonctionnalites|qu'est[- ]ce\s+que\s+tu\s+sais\s+faire)/.test(
      s
    )
  ) {
    return "help";
  }

  return null;
}

function parseCreateClientIntent(
  raw: string,
  company: CompanyProfile,
  existingClients: Client[]
): { client?: Client; alreadyExists?: Client } | null {
  const norm = stripAccents(raw);

  // Ne pas confondre avec "crée une facture pour le client X"
  if (/(?:facture|proforma|avoir|devis)/.test(norm) && !/(?:cree|creer|ajoute|ajouter|enregistre|enregistrer)\s+(?:le\s+|un\s+|nouveau\s+)?client/.test(norm)) {
    return null;
  }

  const triggerMatch = raw.match(
    /(?:cr[eé]e[rz]?|ajoute[rz]?|enregistre[rz]?|nouveau)\s+(?:un\s+|le\s+|la\s+)?client\s*(?:appel[eé]|nomm[eé]|au\s+nom\s+de|:|-)?\s*(.+)/i
  );
  if (!triggerMatch) return null;

  let remainder = triggerMatch[1].trim();

  // Extraire email
  const emailMatch = remainder.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
  const email = emailMatch ? emailMatch[0].trim() : "";
  if (emailMatch) remainder = remainder.replace(emailMatch[0], " ");

  // Extraire téléphone
  const phoneMatch = remainder.match(/(?:\+?\d[\d\s.-]{6,16}\d)/);
  const phone = phoneMatch ? phoneMatch[0].replace(/\s+/g, " ").trim() : "";
  if (phoneMatch) remainder = remainder.replace(phoneMatch[0], " ");

  // Extraire ville après "à <ville>" ou "ville <ville>"
  let city = company.city || "Niamey";
  const cityMatch = remainder.match(/(?:,\s*|\s+)(?:[àa]\s+|ville\s*[: ]?\s*)([A-ZÀ-Ÿa-zà-ÿ\s'-]{2,30})(?:$|,|\.)/i);
  if (cityMatch) {
    const candidateCity = cityMatch[1].trim();
    if (candidateCity && !/(?:avec|t[eé]l|phone|mail|email|nif|rccm)/i.test(candidateCity)) {
      city = candidateCity;
      remainder = remainder.replace(cityMatch[0], " ");
    }
  }

  // Extraire NIF
  let nif: string | undefined;
  const nifMatch = remainder.match(/nif\s*[: ]?\s*([A-Z0-9-]{4,25})/i);
  if (nifMatch) {
    nif = nifMatch[1].trim();
    remainder = remainder.replace(nifMatch[0], " ");
  }

  // Nettoyer le nom du client
  let name = remainder
    .replace(/\b(?:t[eé]l[eé]phone|tel|phone|email|mail|num[eé]ro|adresse|avec|et|le|la|du|de\s+son|son|sa)\b\s*[:=-]?/gi, " ")
    .replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!name || name.length < 2) {
    return null;
  }

  // Capitaliser proprement si tout en minuscules
  if (name === name.toLowerCase()) {
    name = name
      .split(" ")
      .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
      .join(" ");
  }

  const existing = existingClients.find(
    (c) => stripAccents(c.name) === stripAccents(name)
  );
  if (existing) {
    return { alreadyExists: existing };
  }

  const client: Client = {
    id: `cl-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    name,
    contactPerson: "",
    email,
    phone,
    city,
    country: company.country || "Niger",
    nif,
    totalBilled: 0,
    invoicesCount: 0,
  };

  return { client };
}

function resolveAnalyticsQuery(
  raw: string,
  invoices: Invoice[],
  clients: Client[]
): AgentResponse | null {
  const norm = stripAccents(raw);

  const isAnalyticsIntent =
    /(?:analyse|analyser|bilan|resume|statistique|stats|rapport|situation|tableau\s+de\s+bord|synthese|overview)/.test(
      norm
    ) ||
    /(?:combien\s+(?:de\s+|j'ai|ai[- ]je|d'))/.test(norm) ||
    /(?:total\s+(?:client|facture|encaisse|impaye|en\s+retard|en\s+attente|ca|chiffre))/.test(
      norm
    ) ||
    /(?:factures?\s+(?:en\s+retard|impayees?|non\s+payees?|payees?|encaissees?|en\s+attente|envoyees?|brouillons?))/.test(
      norm
    ) ||
    /(?:cherche[rz]?|recherche[rz]?|trouve[rz]?|affiche[rz]?|montre[rz]?|liste[rz]?|voir)\s+(?:moi\s+)?(?:mes\s+|les\s+|toutes\s+les\s+)?(?:factures?|clients?|impayes?|retards?)/.test(
      norm
    ) ||
    /(?:qui\s+n'a\s+pas\s+paye|meilleurs?\s+clients?|top\s+clients?|chiffre\s+d'affaires)/.test(
      norm
    );

  if (!isAnalyticsIntent) return null;

  // Ne pas confondre avec la création/modification d'une facture
  if (
    /(?:cr[eé]e[rz]?|fais|faire|g[eé]n[eè]re[rz]?|pr[eé]pare[rz]?|modifie[rz]?|change[rz]?)\s+(?:moi\s+)?(?:une\s+|la\s+)?facture/.test(
      norm
    ) &&
    !/(?:combien|analyse|bilan|cherche|liste|montre|affiche)/.test(norm)
  ) {
    return null;
  }

  // Règle comptable stricte : exclure Proformas (devis) et déduire les Avoirs du CA
  const debitInvoices = invoices.filter(
    (i) => i.invoiceType !== "proforma" && i.invoiceType !== "avoir"
  );
  const creditNotes = invoices.filter((i) => i.invoiceType === "avoir");
  const paidInvoices = debitInvoices.filter((i) => i.status === "payee");
  const pendingInvoices = debitInvoices.filter((i) => i.status === "envoyee");
  const overdueInvoices = debitInvoices.filter((i) => i.status === "en_retard");
  const draftInvoices = debitInvoices.filter((i) => i.status === "brouillon");

  const sumNet = (list: Invoice[]) =>
    list.reduce((acc, i) => acc + Math.round(i.netToPay ?? i.totalTTC ?? 0), 0);

  const totalBilled = Math.max(
    0,
    sumNet(debitInvoices.filter((i) => i.status !== "brouillon")) - sumNet(creditNotes)
  );
  const totalPaid = sumNet(paidInvoices);
  const totalPending = sumNet(pendingInvoices);
  const totalOverdue = sumNet(overdueInvoices);
  const recoveryRate = totalBilled > 0 ? Math.round((totalPaid / totalBilled) * 100) : 0;

  // Recherche ciblée par client ou numéro de facture
  const numMatch = raw.match(/\b([A-Z]{2,4}-\d{4}-\d{2,5})\b/i);
  if (numMatch) {
    const targetNum = numMatch[1].toLowerCase();
    const hits = invoices.filter((i) => i.number.toLowerCase().includes(targetNum));
    return {
      action: "invoice_list",
      text:
        hits.length > 0
          ? `J'ai trouvé ${hits.length} facture(s) correspondant à ${numMatch[1].toUpperCase()} :`
          : `Aucune facture trouvée avec le numéro ${numMatch[1].toUpperCase()}.`,
      matchedInvoices: hits.slice(0, 6),
    };
  }

  // Recherche par client mentionné dans la requête
  const matchedClient = clients.find(
    (c) => c.name.trim().length >= 3 && norm.includes(stripAccents(c.name))
  );
  if (matchedClient && !/(?:analyse|bilan|synthese)\s+global/.test(norm)) {
    const clInvs = invoices.filter(
      (i) => stripAccents(i.clientName) === stripAccents(matchedClient.name)
    );
    const clPaid = sumNet(clInvs.filter((i) => i.status === "payee"));
    const clOverdue = sumNet(clInvs.filter((i) => i.status === "en_retard"));
    const clPending = sumNet(clInvs.filter((i) => i.status === "envoyee"));
    return {
      action: "invoice_list",
      text: `Voici le point pour ${matchedClient.name} (${clInvs.length} facture${clInvs.length > 1 ? "s" : ""}) :`,
      kpis: [
        { label: "Total facturé", value: formatFCFA(sumNet(clInvs)), tone: "default" },
        { label: "Encaissé", value: formatFCFA(clPaid), tone: "success" },
        { label: "En attente", value: formatFCFA(clPending), tone: "warning" },
        { label: "En retard", value: formatFCFA(clOverdue), tone: clOverdue > 0 ? "danger" : "default" },
      ],
      matchedInvoices: clInvs.slice(0, 6),
    };
  }

  // Liste ciblée : factures en retard / impayées
  if (/(?:en\s+retard|impayee?s?|non\s+payee?s?|qui\s+n'a\s+pas\s+paye)/.test(norm) && !/(?:paye|encaisse|attente)/.test(norm)) {
    return {
      action: "invoice_list",
      text:
        overdueInvoices.length > 0
          ? `Vous avez ${overdueInvoices.length} facture${overdueInvoices.length > 1 ? "s" : ""} en retard pour un total de ${formatFCFA(totalOverdue)}. Je vous conseille de relancer ces clients :`
          : "Bonne nouvelle ! Vous n'avez aucune facture en retard pour le moment.",
      kpis: [
        { label: "Factures en retard", value: String(overdueInvoices.length), tone: overdueInvoices.length > 0 ? "danger" : "success" },
        { label: "Montant à recouvrer", value: formatFCFA(totalOverdue), tone: overdueInvoices.length > 0 ? "danger" : "success" },
      ],
      matchedInvoices: overdueInvoices.slice(0, 6),
    };
  }

  // Liste ciblée : factures payées / encaissées
  if (/(?:payees?|encaissees?)/.test(norm) && !/(?:retard|impaye|attente|non\s+paye)/.test(norm)) {
    return {
      action: "invoice_list",
      text: `Vous avez ${paidInvoices.length} facture${paidInvoices.length > 1 ? "s" : ""} payée${paidInvoices.length > 1 ? "s" : ""} pour un total encaissé de ${formatFCFA(totalPaid)} (taux de recouvrement : ${recoveryRate}%).`,
      kpis: [
        { label: "Factures payées", value: String(paidInvoices.length), tone: "success" },
        { label: "Total encaissé", value: formatFCFA(totalPaid), sub: `${recoveryRate}% du CA`, tone: "success" },
      ],
      matchedInvoices: paidInvoices.slice(0, 6),
    };
  }

  // Liste ciblée : factures en attente
  if (/(?:en\s+attente|envoyees?)/.test(norm) && !/(?:retard|paye|encaisse)/.test(norm)) {
    return {
      action: "invoice_list",
      text: `Vous avez ${pendingInvoices.length} facture${pendingInvoices.length > 1 ? "s" : ""} en attente de règlement (${formatFCFA(totalPending)}).`,
      kpis: [
        { label: "En attente", value: String(pendingInvoices.length), tone: "warning" },
        { label: "Montant attendu", value: formatFCFA(totalPending), tone: "warning" },
      ],
      matchedInvoices: pendingInvoices.slice(0, 6),
    };
  }

  // Liste des clients
  if (/(?:combien\s+de\s+clients|total\s+clients?|liste\s+(?:des\s+|de\s+mes\s+)?clients?|meilleurs?\s+clients?|top\s+clients?)/.test(norm) && !/(?:facture|retard|paye|encaisse)/.test(norm)) {
    const sorted = [...clients]
      .map((c) => ({
        name: c.name,
        total: sumNet(invoices.filter((i) => stripAccents(i.clientName) === stripAccents(c.name))),
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 3);

    const topLines =
      sorted.length > 0
        ? sorted.map((c, idx) => `${idx + 1}. ${c.name} — ${formatFCFA(c.total)}`).join("\n")
        : "Aucun client enregistré pour le moment.";

    return {
      action: "analytics",
      text: `Vous avez ${clients.length} client${clients.length > 1 ? "s" : ""} enregistré${clients.length > 1 ? "s" : ""}.\n\nTop clients :\n${topLines}`,
      kpis: [{ label: "Total clients", value: String(clients.length), tone: "default" }],
    };
  }

  // Bilan / Analyse complète par défaut
  const advice =
    overdueInvoices.length > 0
      ? `\n\nPriorité : relancer les ${overdueInvoices.length} facture(s) en retard (${formatFCFA(totalOverdue)}).`
      : pendingInvoices.length > 0
      ? `\n\nSuivi : ${pendingInvoices.length} facture(s) en attente d'encaissement.`
      : `\n\nBravo : votre trésorerie est saine, aucune créance en retard !`;

  return {
    action: "analytics",
    text: `Voici l'analyse complète de votre activité (${invoices.length} facture${invoices.length > 1 ? "s" : ""}, ${clients.length} client${clients.length > 1 ? "s" : ""}) :${advice}`,
    kpis: [
      { label: "Total facturé", value: formatFCFA(totalBilled), sub: `${invoices.length} doc.`, tone: "default" },
      { label: "Encaissé (payées)", value: formatFCFA(totalPaid), sub: `${paidInvoices.length} · ${recoveryRate}%`, tone: "success" },
      { label: "En attente", value: formatFCFA(totalPending), sub: `${pendingInvoices.length} fact.`, tone: "warning" },
      { label: "En retard", value: formatFCFA(totalOverdue), sub: `${overdueInvoices.length} fact.`, tone: overdueInvoices.length > 0 ? "danger" : "default" },
      { label: "Brouillons", value: String(draftInvoices.length), tone: "default" },
      { label: "Total clients", value: String(clients.length), tone: "default" },
    ],
    matchedInvoices:
      overdueInvoices.length > 0
        ? overdueInvoices.slice(0, 3)
        : pendingInvoices.slice(0, 3),
    suggestions: [
      "Montre les factures en retard",
      "Quelles sont mes factures payées ?",
      "Crée un nouveau client",
    ],
  };
}

function resolveStatusUpdateIntent(
  raw: string,
  invoices: Invoice[],
  previousInvoice?: Invoice | null
): { invoice: Invoice; status: InvoiceStatus } | null {
  const norm = stripAccents(raw);
  if (!/(?:marque|passe|mets|change|statut)/.test(norm)) return null;

  let targetStatus: InvoiceStatus | null = null;
  if (/(?:payee?|encaissee?|reglee?)/.test(norm)) targetStatus = "payee";
  else if (/(?:en\s+retard|impayee?)/.test(norm)) targetStatus = "en_retard";
  else if (/(?:envoyee?|en\s+attente)/.test(norm)) targetStatus = "envoyee";
  else if (/brouillon/.test(norm)) targetStatus = "brouillon";
  if (!targetStatus) return null;

  const numMatch = raw.match(/\b([A-Z]{2,4}-\d{4}-\d{2,5})\b/i);
  if (numMatch) {
    const found = invoices.find((i) => i.number.toLowerCase() === numMatch[1].toLowerCase());
    if (found) return { invoice: found, status: targetStatus };
  }

  if (previousInvoice) {
    const stored = invoices.find((i) => i.id === previousInvoice.id) || previousInvoice;
    return { invoice: stored, status: targetStatus };
  }

  return null;
}

/**
 * Fusionne une demande de modification explicite sur une facture existante
 * sans JAMAIS recréer une nouvelle facture avec des valeurs inventées.
 */
function modifyExistingInvoice(
  prompt: string,
  base: Invoice,
  company: CompanyProfile,
  existingClients: Client[],
  lastCreatedClient?: Client | null
): AIParsedInvoiceResult {
  let updatedClientName = base.clientName;
  let newClientRecord: Client | undefined;
  let matchedClient = existingClients.find(
    (c) => stripAccents(c.name) === stripAccents(base.clientName)
  );

  const norm = stripAccents(prompt);

  // 1. Remplacement explicite par "ce client" / "même client"
  if (/(?:ce\s+client|meme\s+client|pour\s+lui|pour\s+elle)/.test(norm) && lastCreatedClient) {
    updatedClientName = lastCreatedClient.name;
    matchedClient = lastCreatedClient;
  } else {
    // 2. Remplacement explicite du nom de client
    const clientChangeMatch = prompt.match(
      /(?:client|destinataire)\s*(?:en|par|vers|pour|:|=)?\s+([A-ZÀ-Ÿa-zà-ÿ0-9][\wÀ-ÿ\s&'.-]{1,50}?)(?=\s*(?:,|;|\.|avec|montant|prix|remise|tva|avance|transport|escompte|et\s+(?:le|la|un|une)|$))/i
    );
    if (clientChangeMatch && clientChangeMatch[1].trim().length >= 2) {
      const rawName = clientChangeMatch[1].trim();
      const lowerName = stripAccents(rawName);
      if (!/^(?:le|la|un|une|son|sa|ce|meme|est|en|par)$/.test(lowerName)) {
        const found = existingClients.find(
          (c) =>
            stripAccents(c.name) === lowerName ||
            stripAccents(c.name).includes(lowerName) ||
            lowerName.includes(stripAccents(c.name))
        );
        if (found) {
          updatedClientName = found.name;
          matchedClient = found;
        } else {
          updatedClientName = rawName;
          newClientRecord = {
            id: `cl-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
            name: rawName,
            contactPerson: "",
            email: "",
            phone: "",
            city: company.city || "Niamey",
            country: company.country || "Niger",
            totalBilled: 0,
            invoicesCount: 1,
          };
        }
      }
    }
  }

  // On utilise le moteur OHADA existant pour les calculs, mais on injecte obligatoirement `base`
  // et on force le maintien de son ID, numéro et dates.
  const parsed = parseInvoiceWithAI(prompt, company, existingClients, base, [base]);

  // Conserver les articles précédents si l'utilisateur n'a PAS donné de nouveau montant explicite
  const hasExplicitNumber = /\d[\d\s.,]*\s*(?:fcfa|cfa|k|mille|million|%|francs?)?/.test(prompt);
  const keepPrevItems =
    !hasExplicitNumber ||
    /(?:client|nom|objet|designation|tva|remise|escompte|avance|transport|precompte)/.test(norm) &&
      !/(?:montant|prix|pu|tarif|quantit[eé]|qte|unit[eé]s?|[àa]\s+\d)/.test(norm);

  const items = keepPrevItems
    ? base.items.map((it) => ({ ...it }))
    : parsed.invoice.items.map((it) => ({ ...it }));

  const totals = calculateTotals(
    items,
    parsed.discountPercent || 0,
    parsed.taxRate,
    parsed.escomptePercent || 0,
    parsed.advanceAmount || 0,
    parsed.precompteRate || 0,
    parsed.consignationAmount || 0,
    parsed.secondDiscountPercent || 0,
    (parsed.cascadeDiscounts || []).slice(2).map((s) => s.rate),
    parsed.transportAmount || 0
  );

  // Changement d'objet explicite si demandé
  const objMatch = prompt.match(/(?:objet|d[eé]signation|description)\s*(?:en|par|:|=)?\s*([^,.;\n]+)/i);
  const updatedObject =
    objMatch && objMatch[1].trim().length > 2 ? objMatch[1].trim() : base.object || parsed.extractedObject;

  const updatedInvoice: Invoice = {
    ...base,
    id: base.id,
    number: base.number,
    issueDate: base.issueDate,
    dueDate: base.dueDate,
    invoiceType: parsed.extractedType || base.invoiceType,
    clientName: updatedClientName,
    clientCity: matchedClient?.city || base.clientCity,
    clientEmail: matchedClient?.email || base.clientEmail,
    clientPhone: matchedClient?.phone || base.clientPhone,
    clientAddress: matchedClient?.address || base.clientAddress,
    object: updatedObject,
    items,
    subtotalHT: totals.rawSubtotalHT,
    discountPercent: totals.discountPercent || undefined,
    discountAmount: totals.discountAmount,
    secondDiscountPercent: totals.secondDiscountPercent,
    secondDiscountAmount: totals.secondDiscountAmount,
    netCommercial1: totals.netCommercial1,
    cascadeDiscounts: totals.cascadeDiscounts.length > 0 ? totals.cascadeDiscounts : undefined,
    netCommercial: totals.netCommercial,
    transportAmount: totals.transportAmount > 0 ? totals.transportAmount : undefined,
    escomptePercent: totals.escomptePercent || undefined,
    escompteAmount: totals.escompteAmount,
    netFinancier: totals.netFinancier,
    advanceAmount: totals.advanceAmount,
    taxableHT: totals.subtotalHT,
    taxRate: totals.taxRate,
    taxAmount: totals.taxAmount,
    totalTTC: totals.totalTTC,
    precompteRate: totals.precompteRate || undefined,
    precompteAmount: totals.precompteAmount,
    consignationAmount: totals.consignationAmount,
    netToPay: totals.netToPay,
  };

  return {
    ...parsed,
    invoice: updatedInvoice,
    extractedClient: updatedClientName,
    isNewClient: Boolean(newClientRecord),
    newClientRecord,
    extractedAmount: totals.netToPay,
    extractedObject: updatedObject,
    summaryText: `Facture ${updatedInvoice.number} mise à jour pour ${updatedClientName} — Net à payer : ${formatFCFA(totals.netToPay)}.`,
  };
}

export function runAmomdAgent(params: {
  prompt: string;
  company: CompanyProfile;
  clients: Client[];
  invoices: Invoice[];
  previousInvoice?: Invoice | null;
  lastCreatedClient?: Client | null;
  userDisplayName?: string;
}): AgentResponse {
  const {
    prompt,
    company,
    clients,
    invoices,
    previousInvoice = null,
    lastCreatedClient = null,
    userDisplayName = "",
  } = params;

  const trimmed = prompt.trim();
  const norm = stripAccents(trimmed);

  // 1. Salutations, remerciements & aide
  const smallTalk = isGreetingOrSmallTalk(trimmed);
  if (smallTalk === "greeting") {
    const first = userDisplayName ? ` ${userDisplayName.split(" ")[0]}` : "";
    return {
      action: "conversation",
      text: `Salut${first} ! Je suis ton agent AMOMD IA.\n\nJe peux :\n• Créer ou modifier une facture (remises, TVA, transport, avance)\n• Créer un client et lui préparer une facture dans la foulée\n• Analyser tes factures (encaissées, en attente, en retard, total clients)\n\nQue veux-tu faire ?`,
      suggestions: [
        "Fais-moi une analyse de mes factures",
        "Combien de factures en retard ?",
        "Crée un client Sahel Tech à Niamey",
      ],
    };
  }
  if (smallTalk === "thanks") {
    return {
      action: "conversation",
      text: "Avec plaisir ! N'hésite pas si tu as besoin d'une autre facture, d'un nouveau client ou d'une analyse.",
    };
  }
  if (smallTalk === "bye") {
    return {
      action: "conversation",
      text: "À très bientôt ! Bon travail avec AMOMD Facture.",
    };
  }
  if (smallTalk === "help") {
    return {
      action: "conversation",
      text: `Voici tout ce que je sais faire de façon autonome :\n\n• Analyse : « Fais-moi un bilan de mes factures », « Combien en retard ? », « Factures payées »\n• Clients : « Crée un client Niger Logistics 90123456 à Niamey »\n• Factures : « Facture de 500 000 pour ce client remise 5% »\n• Modification : « Modifie le client en X », « Change la TVA à 18% », « Ajoute une avance de 100 000 »\n• Statuts : « Marque FAC-001-2026 comme payée »`,
    };
  }

  // 2. Changement de statut d'une facture
  const statusIntent = resolveStatusUpdateIntent(trimmed, invoices, previousInvoice);
  if (statusIntent) {
    const labelMap: Record<InvoiceStatus, string> = {
      payee: "Payée",
      envoyee: "Envoyée",
      en_retard: "En retard",
      brouillon: "Brouillon",
    };
    return {
      action: "status_updated",
      text: `La facture ${statusIntent.invoice.number} (${statusIntent.invoice.clientName}) a été passée au statut « ${labelMap[statusIntent.status]} ».`,
      updatedInvoice: { ...statusIntent.invoice, status: statusIntent.status },
    };
  }

  // 3. Création d'un client
  const clientIntent = parseCreateClientIntent(trimmed, company, clients);
  if (clientIntent) {
    if (clientIntent.alreadyExists) {
      return {
        action: "conversation",
        text: `Le client « ${clientIntent.alreadyExists.name} » existe déjà dans votre annuaire. Voulez-vous créer une facture pour lui ?`,
        suggestions: [`Facture 250 000 pour ${clientIntent.alreadyExists.name}`],
      };
    }
    if (clientIntent.client) {
      return {
        action: "client_created",
        text: `Client « ${clientIntent.client.name} » créé et ajouté à votre annuaire${clientIntent.client.city ? ` (${clientIntent.client.city})` : ""}.\nTu peux maintenant me dire : « Fais une facture de 500 000 pour ce client ».`,
        createdClient: clientIntent.client,
        suggestions: [
          `Facture 500 000 pour ${clientIntent.client.name}`,
          `Proforma 200 000 pour ${clientIntent.client.name}`,
        ],
      };
    }
  }

  // 4. Analyse, recherche & statistiques sur factures/clients
  const analyticsResult = resolveAnalyticsQuery(trimmed, invoices, clients);
  if (analyticsResult) {
    return analyticsResult;
  }

  // 5. Modification explicite d'une facture existante (dans la discussion OU dans tout l'annuaire des factures !)
  const hasModificationVerb =
    /(?:modifie|modifier|change|changer|remplace|remplacer|corrige|corriger|edite|editer|mets?\s+[àa]\s+jour|ajoute|ajouter|rajoute|rajouter|applique|appliquer|retire|retirer|passe\s+(?:le|la|en|au))/.test(
      norm
    );
  const explicitlyWantsNew = /(?:nouvelle\s+facture|autre\s+facture|cr[eé]e[rz]?\s+une\s+(?:nouvelle\s+)?facture|fais[- ]moi\s+une\s+(?:nouvelle\s+)?facture)/.test(
    norm
  );

  if (hasModificationVerb && !explicitlyWantsNew) {
    // Chercher d'abord par numéro de facture explicite
    const numMatch = trimmed.match(/\b([A-Z]{2,4}-\d{4}-\d{2,5})\b/i);
    let targetToModify: Invoice | null = null;
    if (numMatch) {
      targetToModify =
        invoices.find((i) => i.number.toLowerCase() === numMatch[1].toLowerCase()) || null;
    }

    // Sinon par client mentionné
    if (!targetToModify && invoices.length > 0) {
      const byClient = invoices.filter(
        (i) => i.clientName.trim().length >= 3 && norm.includes(stripAccents(i.clientName))
      );
      if (byClient.length === 1) {
        targetToModify = byClient[0];
      }
    }

    // Sinon la dernière facture générée dans la conversation ou la dernière facture du tableau de bord
    if (!targetToModify) {
      targetToModify = previousInvoice || invoices[0] || null;
    }

    if (!targetToModify) {
      return {
        action: "conversation",
        text: "Je ne trouve aucune facture existante à modifier. Crée d'abord une facture (ex. : « Facture 500 000 pour Sahel Tech ») puis je pourrai la modifier.",
      };
    }

    // Si l'utilisateur demande juste "je veux modifier la facture" SANS préciser QUOI modifier :
    // lui montrer la facture + lui proposer les actions sans rien modifier ni réinventer !
    const hasSpecificChange =
      /\d/.test(trimmed) ||
      /(?:client|destinataire|objet|designation|nom|tva|remise|escompte|avance|transport|precompte|consignation|sans\s+tva|proforma|avoir|payee?|en\s+retard|envoyee?|brouillon)/.test(
        norm
      );
    if (!hasSpecificChange) {
      return {
        action: "invoice_list",
        text: `Quelle modification veux-tu apporter à la facture ${targetToModify.number} (${targetToModify.clientName}) ?\nTu peux aussi cliquer sur « Modifier » ci-dessous pour l'ouvrir dans l'éditeur.`,
        matchedInvoices: invoices.slice(0, 4),
        suggestions: [
          `Ajoute une remise de 5% sur ${targetToModify.number}`,
          `Passe la TVA à 18% sur ${targetToModify.number}`,
          `Ajoute une avance de 100 000`,
        ],
      };
    }

    const modified = modifyExistingInvoice(
      trimmed,
      targetToModify,
      company,
      clients,
      lastCreatedClient
    );
    return {
      action: "invoice_modified",
      text: modified.summaryText,
      generatedResult: modified,
    };
  }

  // 6. Création d'une nouvelle facture (seulement si l'intention est réelle ET un montant est fourni !)
  const hasInvoiceIntent =
    /(?:facture|proforma|avoir|devis|rasit|invoice|factura|fatura|rechnung)/.test(norm) ||
    /(?:\d[\d\s.,]*\s*(?:fcfa|cfa|francs?|k\b|mille|million))/.test(norm) ||
    /(?:remise|escompte|avance|transport|tva|precompte|consignation)/.test(norm);

  if (!hasInvoiceIntent) {
    return {
      action: "conversation",
      text: `Dis-moi ce que tu veux faire et je m'en occupe :\n• « Analyse de mes factures » ou « Combien en retard ? »\n• « Crée un client [Nom] »\n• « Facture de 500 000 pour [Client] »\n• « Modifie la facture [N°] : remise 5% »`,
      suggestions: [
        "Analyse de mes factures",
        "Combien de factures en retard ?",
        "Crée un client Sahel Tech à Niamey",
      ],
    };
  }

  // Ne JAMAIS inventer un montant de 1 000 000 FCFA si l'utilisateur n'a donné aucun chiffre
  const hasExplicitAmount = /\d/.test(trimmed) || /(?:mille|million|cent)/.test(norm);
  if (!hasExplicitAmount) {
    return {
      action: "conversation",
      text: `Avec plaisir ! Quel est le montant (et le client si différent) pour cette facture ?\nExemple : « Facture de 500 000 pour Sahel Tech remise 5% ».`,
      suggestions: lastCreatedClient
        ? [
            `Facture 250 000 pour ${lastCreatedClient.name}`,
            `Facture 500 000 pour ${lastCreatedClient.name}`,
          ]
        : [
            "Facture 500 000 pour Sahel Tech",
            "Proforma 250 000 sans TVA",
          ],
    };
  }

  // Résoudre automatiquement "ce client" / "même client" vers le dernier client créé
  let effectivePrompt = trimmed;
  if (lastCreatedClient && /(?:ce\s+client|meme\s+client|pour\s+lui|pour\s+elle)/.test(norm)) {
    effectivePrompt = trimmed.replace(
      /(?:pour\s+)?(?:ce\s+client|le\s+m[eê]me\s+client|m[eê]me\s+client|lui|elle)/gi,
      `pour ${lastCreatedClient.name}`
    );
  }

  const parsed = parseInvoiceWithAI(effectivePrompt, company, clients, null, invoices);

  // Si un client vient d'être créé et que la requête ne spécifiait pas de client
  if (
    lastCreatedClient &&
    parsed.extractedClient === "Client Partenaire" &&
    /(?:client|lui|elle|meme)/.test(norm)
  ) {
    parsed.invoice.clientName = lastCreatedClient.name;
    parsed.extractedClient = lastCreatedClient.name;
    parsed.isNewClient = false;
    parsed.newClientRecord = undefined;
  }

  return {
    action: "invoice_created",
    text: parsed.summaryText,
    generatedResult: parsed,
  };
}
