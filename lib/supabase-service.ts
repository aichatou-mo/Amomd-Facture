import { supabase } from "./supabase";
import {
  Invoice,
  InvoiceStatus,
  Client,
  CompanyProfile,
  CascadeDiscountStep,
} from "./mock-data";

const COMPANY_EXT_PREFIX = "izifacture_company_ext_";
const COMPANY_FULL_PREFIX = "izifacture_company_profile_";
const COMPANY_EMAIL_PREFIX = "izifacture_company_email_";
const INVOICES_CACHE_PREFIX = "izifacture_cache_invoices_";
const INVOICES_EMAIL_PREFIX = "izifacture_cache_invoices_email_";
const CLIENTS_CACHE_PREFIX = "izifacture_cache_clients_";
const CLIENTS_EMAIL_PREFIX = "izifacture_cache_clients_email_";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeEmailKey(email?: string | null): string {
  return (email || "").trim().toLowerCase();
}

export function isValidUuid(value?: string | null): boolean {
  return Boolean(value && UUID_REGEX.test(value));
}

function withTimeout<T>(promise: PromiseLike<T>, ms: number = 12000): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("supabase-timeout")), ms)
    ),
  ]);
}

async function canSyncWithSupabase(userId?: string | null): Promise<boolean> {
  if (!isValidUuid(userId)) return false;
  try {
    const { data, error } = await withTimeout(supabase.auth.getUser(), 4000);
    return !error && Boolean(data.user?.id && data.user.id === userId);
  } catch {
    return false;
  }
}

async function sendValidatedApiMutation(
  url: string,
  method: "POST" | "PATCH" | "DELETE",
  body: unknown
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    const res = await withTimeout(
      fetch(url, {
        method,
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }),
      12000
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn(`[AMOMD API] ${method} ${url} failed (${res.status}):`, errText);
    }
    return res.ok;
  } catch (err) {
    console.warn(`[AMOMD API] ${method} ${url} network error:`, err);
    return false;
  }
}

export function purgeLocalWorkspaceStorage(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (key === "izifacture_lang") continue;
      if (
        key.startsWith("izifacture_") ||
        key.startsWith("amomd_") ||
        key.startsWith("sb-")
      ) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors
  }

  try {
    window.sessionStorage.clear();
  } catch {
    // Ignore sessionStorage errors
  }
}

// ==========================================
// CACHE LOCAL INSTANTANÉ (0ms PAR ID + EMAIL)
// ==========================================

function mergeById<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of [...primary, ...secondary]) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

export function readCachedInvoices(userId?: string | null, email?: string | null): Invoice[] {
  if (typeof window === "undefined") return [];
  try {
    let byId: Invoice[] = [];
    let byEmail: Invoice[] = [];
    if (userId) {
      const raw = window.localStorage.getItem(`${INVOICES_CACHE_PREFIX}${userId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) byId = parsed as Invoice[];
      }
    }
    const emailKey = normalizeEmailKey(email);
    if (emailKey) {
      const rawE = window.localStorage.getItem(`${INVOICES_EMAIL_PREFIX}${emailKey}`);
      if (rawE) {
        const parsedE = JSON.parse(rawE);
        if (Array.isArray(parsedE)) byEmail = parsedE as Invoice[];
      }
    }
    return mergeById(byId, byEmail);
  } catch {
    return [];
  }
}

export function writeCachedInvoices(userId: string, invoices: Invoice[], email?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (userId) {
      window.localStorage.setItem(`${INVOICES_CACHE_PREFIX}${userId}`, JSON.stringify(invoices));
    }
    const emailKey = normalizeEmailKey(email);
    if (emailKey) {
      window.localStorage.setItem(`${INVOICES_EMAIL_PREFIX}${emailKey}`, JSON.stringify(invoices));
    }
  } catch {
    // Ignore quota errors
  }
}

export function readCachedClients(userId?: string | null, email?: string | null): Client[] {
  if (typeof window === "undefined") return [];
  try {
    let byId: Client[] = [];
    let byEmail: Client[] = [];
    if (userId) {
      const raw = window.localStorage.getItem(`${CLIENTS_CACHE_PREFIX}${userId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) byId = parsed as Client[];
      }
    }
    const emailKey = normalizeEmailKey(email);
    if (emailKey) {
      const rawE = window.localStorage.getItem(`${CLIENTS_EMAIL_PREFIX}${emailKey}`);
      if (rawE) {
        const parsedE = JSON.parse(rawE);
        if (Array.isArray(parsedE)) byEmail = parsedE as Client[];
      }
    }
    return mergeById(byId, byEmail);
  } catch {
    return [];
  }
}

export function writeCachedClients(userId: string, clients: Client[], email?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (userId) {
      window.localStorage.setItem(`${CLIENTS_CACHE_PREFIX}${userId}`, JSON.stringify(clients));
    }
    const emailKey = normalizeEmailKey(email);
    if (emailKey) {
      window.localStorage.setItem(`${CLIENTS_EMAIL_PREFIX}${emailKey}`, JSON.stringify(clients));
    }
  } catch {
    // Ignore quota errors
  }
}

type CompanyExtendedPrefs = Pick<
  CompanyProfile,
  | "invoiceAccentColor"
  | "showStampOnInvoice"
  | "showBankDetailsOnInvoice"
  | "showLegalMentionsOnInvoice"
  | "defaultPaymentMethod"
  | "defaultPaymentDetail"
  | "defaultTaxRate"
  | "profileConfigured"
  | "customTemplateFileName"
  | "customTemplateMime"
  | "customTemplateUrl"
  | "customInvoiceData"
>;

export function readCachedCompanyProfile(
  userId?: string | null,
  email?: string | null
): CompanyProfile | null {
  if (typeof window === "undefined") return null;
  try {
    if (userId) {
      const rawUser = window.localStorage.getItem(`${COMPANY_FULL_PREFIX}${userId}`);
      if (rawUser) return JSON.parse(rawUser) as CompanyProfile;
    }
    const emailKey = normalizeEmailKey(email);
    if (emailKey) {
      const rawEmail = window.localStorage.getItem(`${COMPANY_EMAIL_PREFIX}${emailKey}`);
      if (rawEmail) return JSON.parse(rawEmail) as CompanyProfile;
    }
    // Ne JAMAIS lire un profil global partagé entre comptes différents
    return null;
  } catch {
    return null;
  }
}

function readLocalCompanyProfile(userId: string, email?: string | null): CompanyProfile | null {
  return readCachedCompanyProfile(userId, email);
}

export function writeLocalCompanyProfile(
  userId: string,
  company: CompanyProfile,
  email?: string | null
): void {
  if (typeof window === "undefined") return;
  try {
    if (userId) {
      window.localStorage.setItem(`${COMPANY_FULL_PREFIX}${userId}`, JSON.stringify(company));
    }
    const emailKey = normalizeEmailKey(email || company.email);
    if (emailKey) {
      window.localStorage.setItem(`${COMPANY_EMAIL_PREFIX}${emailKey}`, JSON.stringify(company));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function readCompanyExtendedPrefs(companyId: string): CompanyExtendedPrefs {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(`${COMPANY_EXT_PREFIX}${companyId}`);
    return raw ? (JSON.parse(raw) as CompanyExtendedPrefs) : {};
  } catch {
    return {};
  }
}

function writeCompanyExtendedPrefs(company: CompanyProfile): void {
  if (typeof window === "undefined") return;
  try {
    const ext: CompanyExtendedPrefs = {
      invoiceAccentColor: company.invoiceAccentColor,
      showStampOnInvoice: company.showStampOnInvoice,
      showBankDetailsOnInvoice: company.showBankDetailsOnInvoice,
      showLegalMentionsOnInvoice: company.showLegalMentionsOnInvoice,
      defaultPaymentMethod: company.defaultPaymentMethod,
      defaultPaymentDetail: company.defaultPaymentDetail,
      defaultTaxRate: company.defaultTaxRate,
      profileConfigured: company.profileConfigured,
      customTemplateFileName: company.customTemplateFileName,
      customTemplateMime: company.customTemplateMime,
      customTemplateUrl: company.customTemplateUrl,
      customInvoiceData: company.customInvoiceData,
    };
    window.localStorage.setItem(`${COMPANY_EXT_PREFIX}${company.id}`, JSON.stringify(ext));
  } catch {
    // Ignore storage quota errors
  }
}

function toNumberOrUndefined(val: unknown): number | undefined {
  if (val === null || val === undefined || val === "") return undefined;
  const n = Number(val);
  return Number.isNaN(n) ? undefined : n;
}

interface EmbeddedInvoiceMeta {
  __amomdMeta: true;
  transportAmount?: number;
  cascadeDiscounts?: CascadeDiscountStep[];
  secondDiscountPercent?: number;
  secondDiscountAmount?: number;
  netCommercial1?: number;
  clientContactPerson?: string;
  clientNif?: string;
  poNumber?: string;
  contractNumber?: string;
  vendorNumber?: string;
  ltiNumber?: string;
  originalInvoiceRef?: string;
  avoirReason?: string;
  proformaValidityDays?: number;
}

function unpackItemsAndMeta(rawItems: any): {
  items: Invoice["items"];
  meta: Partial<EmbeddedInvoiceMeta>;
} {
  if (!Array.isArray(rawItems)) return { items: [], meta: {} };
  let meta: Partial<EmbeddedInvoiceMeta> = {};
  const items: Invoice["items"] = [];
  for (const entry of rawItems) {
    if (entry && typeof entry === "object" && entry.__amomdMeta === true) {
      meta = entry as EmbeddedInvoiceMeta;
    } else if (entry && typeof entry === "object") {
      items.push(entry);
    }
  }
  return { items, meta };
}

function mapDbToInvoice(row: any): Invoice {
  const taxRate =
    row.tax_rate !== null && row.tax_rate !== undefined ? Number(row.tax_rate) : 0;
  const totalTTC = Math.round(Number(row.total_ttc) || 0);
  const netToPay =
    row.net_to_pay !== null && row.net_to_pay !== undefined
      ? Math.round(Number(row.net_to_pay))
      : totalTTC;

  const { items, meta } = unpackItemsAndMeta(row.items);

  return {
    id: row.id,
    number: row.number,
    invoiceType: row.invoice_type || "doit",
    templateId: row.template_id || "tpl-1",
    originalInvoiceRef: row.original_invoice_ref || meta.originalInvoiceRef || undefined,
    avoirReason: row.avoir_reason || meta.avoirReason || undefined,
    proformaValidityDays:
      toNumberOrUndefined(row.proforma_validity_days) ?? meta.proformaValidityDays,
    companyName: row.company_name || undefined,
    clientName: row.client_name,
    clientContactPerson: meta.clientContactPerson || undefined,
    clientNif: meta.clientNif || undefined,
    clientEmail: row.client_email || "",
    clientPhone: row.client_phone || "",
    clientCity: row.client_city || "",
    clientAddress: row.client_address || undefined,
    object: row.object || undefined,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    status: (row.status as InvoiceStatus) || "brouillon",
    poNumber: row.po_number || meta.poNumber || undefined,
    contractNumber: row.contract_number || meta.contractNumber || undefined,
    vendorNumber: row.vendor_number || meta.vendorNumber || undefined,
    ltiNumber: row.lti_number || meta.ltiNumber || undefined,
    bankAccountRef: row.bank_account_ref || undefined,
    subtotalHT: Math.round(Number(row.subtotal_ht) || 0),
    discountPercent: toNumberOrUndefined(row.discount_percent),
    discountAmount: Math.round(Number(row.discount_amount) || 0),
    secondDiscountPercent: meta.secondDiscountPercent,
    secondDiscountAmount: meta.secondDiscountAmount,
    netCommercial1: meta.netCommercial1,
    cascadeDiscounts: meta.cascadeDiscounts,
    netCommercial: Math.round(Number(row.net_commercial) || 0),
    transportAmount: meta.transportAmount ? Math.round(meta.transportAmount) : undefined,
    escomptePercent: toNumberOrUndefined(row.escompte_percent),
    escompteAmount: Math.round(Number(row.escompte_amount) || 0),
    netFinancier: Math.round(Number(row.net_financier) || 0),
    advanceAmount: Math.round(Number(row.advance_amount) || 0),
    taxableHT: Math.round(Number(row.taxable_ht) || 0),
    taxRate,
    taxAmount: Math.round(Number(row.tax_amount) || 0),
    totalTTC,
    precompteRate: toNumberOrUndefined(row.precompte_rate),
    precompteAmount: Math.round(Number(row.precompte_amount) || 0),
    isbRate: toNumberOrUndefined(row.isb_rate),
    isbAmount: Math.round(Number(row.isb_amount) || 0),
    consignationAmount: Math.round(Number(row.consignation_amount) || 0),
    netToPay,
    paidAmount: Math.round(Number(row.paid_amount) || 0),
    paymentMethod: row.payment_method || "Au choix",
    paymentDetail: row.payment_detail || undefined,
    items,
  };
}

// ==========================================
// 1. FACTURES (INVOICES + INVOICE_ITEMS)
// ==========================================

export async function fetchInvoices(userId: string, email?: string | null): Promise<Invoice[]> {
  if (!userId) return [];
  const cached = readCachedInvoices(userId, email);
  if (!isValidUuid(userId)) {
    return cached;
  }
  try {
    const { data, error } = await withTimeout(
      supabase
        .from("invoices")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      12000
    );

    if (error || !data) {
      return cached;
    }
    const remote = data.map(mapDbToInvoice);
    // Fusionner : conserver aussi les factures locales non encore synchronisées et les pousser en base
    const remoteIds = new Set(remote.map((r) => r.id));
    const localOnly = cached.filter((c) => !remoteIds.has(c.id));
    if (localOnly.length > 0) {
      for (const unsynced of localOnly) {
        void upsertInvoice(unsynced, { userId, companyId: unsynced.company?.id || null });
      }
    }
    const merged = [...localOnly, ...remote];
    writeCachedInvoices(userId, merged, email);
    return merged;
  } catch {
    return cached;
  }
}

export async function upsertInvoice(
  invoice: Invoice,
  meta: { userId: string; companyId?: string | null; clientId?: string | null }
): Promise<boolean> {
  if (!meta.userId) return false;

  // Toujours persister localement d'abord (zéro perte, 0ms)
  const existingLocal = readCachedInvoices(meta.userId);
  const exists = existingLocal.some((i) => i.id === invoice.id);
  const nextLocal = exists
    ? existingLocal.map((i) => (i.id === invoice.id ? invoice : i))
    : [invoice, ...existingLocal];
  writeCachedInvoices(meta.userId, nextLocal);

  if (!(await canSyncWithSupabase(meta.userId))) {
    return true;
  }

  // Mutation validée côté serveur par Zod + Rate Limit + JWT getUser()
  const ok = await sendValidatedApiMutation("/api/invoices", "POST", {
    id: invoice.id,
    companyId: meta.companyId ?? invoice.company?.id ?? null,
    clientId: meta.clientId ?? null,
    number: invoice.number,
    invoiceType: invoice.invoiceType || "doit",
    templateId: ["tpl-1", "tpl-2", "tpl-3", "tpl-4"].includes(invoice.templateId || "")
      ? invoice.templateId
      : "tpl-1",
    originalInvoiceRef: invoice.originalInvoiceRef ?? null,
    avoirReason: invoice.avoirReason ?? null,
    proformaValidityDays: invoice.proformaValidityDays ?? null,
    companyName: invoice.companyName || invoice.company?.name || null,
    clientName: invoice.clientName,
    clientContactPerson: invoice.clientContactPerson ?? null,
    clientNif: invoice.clientNif ?? null,
    clientEmail: invoice.clientEmail || null,
    clientPhone: invoice.clientPhone || null,
    clientCity: invoice.clientCity || null,
    clientAddress: invoice.clientAddress ?? null,
    object: invoice.object ?? null,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    status: invoice.status,
    poNumber: invoice.poNumber ?? null,
    contractNumber: invoice.contractNumber ?? null,
    vendorNumber: invoice.vendorNumber ?? null,
    ltiNumber: invoice.ltiNumber ?? null,
    bankAccountRef: invoice.bankAccountRef ?? null,
    subtotalHT: Math.round(Number(invoice.subtotalHT) || 0),
    discountPercent: invoice.discountPercent ?? null,
    discountAmount: Math.round(Number(invoice.discountAmount) || 0),
    secondDiscountPercent: invoice.secondDiscountPercent ?? null,
    secondDiscountAmount: Math.round(Number(invoice.secondDiscountAmount) || 0),
    netCommercial1: invoice.netCommercial1 !== undefined ? Math.round(Number(invoice.netCommercial1) || 0) : null,
    cascadeDiscounts: invoice.cascadeDiscounts,
    netCommercial: Math.round(Number(invoice.netCommercial) || 0),
    transportAmount: Math.round(Number(invoice.transportAmount) || 0),
    escomptePercent: invoice.escomptePercent ?? null,
    escompteAmount: Math.round(Number(invoice.escompteAmount) || 0),
    netFinancier: Math.round(Number(invoice.netFinancier) || 0),
    advanceAmount: Math.round(Number(invoice.advanceAmount) || 0),
    taxableHT: Math.round(Number(invoice.taxableHT) || 0),
    taxRate: Number(invoice.taxRate) || 0,
    taxAmount: Math.round(Number(invoice.taxAmount) || 0),
    totalTTC: Math.round(Number(invoice.totalTTC) || 0),
    precompteRate: invoice.precompteRate ?? null,
    precompteAmount: Math.round(Number(invoice.precompteAmount) || 0),
    isbRate: invoice.isbRate ?? null,
    isbAmount: Math.round(Number(invoice.isbAmount) || 0),
    consignationAmount: Math.round(Number(invoice.consignationAmount) || 0),
    netToPay: Math.round(Number(invoice.netToPay ?? invoice.totalTTC) || 0),
    paidAmount: Math.round(Number(invoice.paidAmount) || 0),
    paymentMethod: invoice.paymentMethod || "Au choix",
    paymentDetail: invoice.paymentDetail ?? null,
    items: (invoice.items || []).map((it, idx) => ({
      id: it.id || `item-${idx + 1}`,
      description: it.description || "Prestation",
      quantity: Math.max(0, Number(it.quantity) || 0),
      unitPrice: Math.max(0, Math.round(Number(it.unitPrice) || 0)),
      discountPercent: it.discountPercent ?? null,
      discountAmount: it.discountAmount !== undefined ? Math.max(0, Math.round(Number(it.discountAmount) || 0)) : null,
      reductions: it.reductions,
      totalHT: Math.max(
        0,
        Math.round(Number(it.totalHT ?? (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0)) || 0)
      ),
      unit: it.unit || "UNITE",
      currency: it.currency || "FCFA",
    })),
  });

  if (!ok) {
    // Repli direct via le client Supabase authentifié (protégé par FORCE RLS auth.uid() = user_id)
    try {
      const fallbackRow: Record<string, unknown> = {
        id: invoice.id,
        user_id: meta.userId,
        company_id: meta.companyId ?? invoice.company?.id ?? null,
        client_id: meta.clientId ?? null,
        number: invoice.number,
        invoice_type: invoice.invoiceType || "doit",
        template_id: ["tpl-1", "tpl-2", "tpl-3", "tpl-4"].includes(invoice.templateId || "")
          ? invoice.templateId
          : "tpl-1",
        original_invoice_ref: invoice.originalInvoiceRef ?? null,
        avoir_reason: invoice.avoirReason ?? null,
        proforma_validity_days: invoice.proformaValidityDays ?? null,
        company_name: invoice.companyName || invoice.company?.name || null,
        client_name: invoice.clientName,
        client_contact_person: invoice.clientContactPerson ?? null,
        client_nif: invoice.clientNif ?? null,
        client_email: invoice.clientEmail || null,
        client_phone: invoice.clientPhone || null,
        client_city: invoice.clientCity || null,
        client_address: invoice.clientAddress ?? null,
        object: invoice.object ?? null,
        issue_date: invoice.issueDate,
        due_date: invoice.dueDate,
        status: invoice.status,
        po_number: invoice.poNumber ?? null,
        contract_number: invoice.contractNumber ?? null,
        vendor_number: invoice.vendorNumber ?? null,
        lti_number: invoice.ltiNumber ?? null,
        bank_account_ref: invoice.bankAccountRef ?? null,
        subtotal_ht: Math.round(Number(invoice.subtotalHT) || 0),
        discount_percent: invoice.discountPercent ?? null,
        discount_amount: Math.round(Number(invoice.discountAmount) || 0),
        net_commercial: Math.round(Number(invoice.netCommercial) || 0),
        escompte_percent: invoice.escomptePercent ?? null,
        escompte_amount: Math.round(Number(invoice.escompteAmount) || 0),
        net_financier: Math.round(Number(invoice.netFinancier) || 0),
        advance_amount: Math.round(Number(invoice.advanceAmount) || 0),
        taxable_ht: Math.round(Number(invoice.taxableHT) || 0),
        tax_rate: Number(invoice.taxRate) || 0,
        tax_amount: Math.round(Number(invoice.taxAmount) || 0),
        total_ttc: Math.round(Number(invoice.totalTTC) || 0),
        precompte_rate: invoice.precompteRate ?? null,
        precompte_amount: Math.round(Number(invoice.precompteAmount) || 0),
        consignation_amount: Math.round(Number(invoice.consignationAmount) || 0),
        net_to_pay: Math.round(Number(invoice.netToPay ?? invoice.totalTTC) || 0),
        paid_amount: Math.round(Number(invoice.paidAmount) || 0),
        payment_method: invoice.paymentMethod || "Au choix",
        payment_detail: invoice.paymentDetail ?? null,
      };
      const { error: upErr } = await withTimeout(
        supabase.from("invoices").upsert(fallbackRow, { onConflict: "id" }),
        10000
      );
      if (upErr) {
        console.warn("[AMOMD RLS] Direct invoice upsert failed:", upErr.message);
        return false;
      }
      return true;
    } catch (err) {
      console.warn("[AMOMD RLS] Direct invoice upsert exception:", err);
      return false;
    }
  }

  return ok;
}

export async function deleteInvoice(id: string, userId: string): Promise<boolean> {
  if (!userId) return false;
  const nextLocal = readCachedInvoices(userId).filter((i) => i.id !== id);
  writeCachedInvoices(userId, nextLocal);

  if (!(await canSyncWithSupabase(userId))) {
    return true;
  }

  const ok = await sendValidatedApiMutation("/api/invoices", "DELETE", { id });
  if (!ok) {
    try {
      await withTimeout(
        supabase.from("invoices").delete().eq("id", id).eq("user_id", userId),
        8000
      );
    } catch {}
  }
  return true;
}

export async function updateInvoiceStatus(
  id: string,
  status: InvoiceStatus,
  userId: string,
  paidAmount?: number
): Promise<boolean> {
  if (!userId) return false;

  const cached = readCachedInvoices(userId);
  const updatedLocal = cached.map((inv) =>
    inv.id === id
      ? {
          ...inv,
          status,
          paidAmount: paidAmount !== undefined ? Math.round(paidAmount) : inv.paidAmount,
        }
      : inv
  );
  writeCachedInvoices(userId, updatedLocal);

  if (!(await canSyncWithSupabase(userId))) {
    return true;
  }

  const ok = await sendValidatedApiMutation("/api/invoices", "PATCH", {
    id,
    status,
    ...(paidAmount !== undefined ? { paidAmount: Math.max(0, Math.round(paidAmount)) } : {}),
  });
  if (!ok) {
    // Repli direct via le client Supabase authentifié (protégé par FORCE RLS auth.uid() = user_id)
    try {
      const patchPayload: Record<string, unknown> = { status };
      if (paidAmount !== undefined) {
        patchPayload.paid_amount = Math.max(0, Math.round(paidAmount));
      }
      const { error: patchErr } = await withTimeout(
        supabase
          .from("invoices")
          .update(patchPayload)
          .eq("id", id)
          .eq("user_id", userId),
        8000
      );
      if (patchErr) {
        console.warn("[AMOMD RLS] Direct invoice status update failed:", patchErr.message);
        return false;
      }
      return true;
    } catch (err) {
      console.warn("[AMOMD RLS] Direct invoice status update exception:", err);
      return false;
    }
  }
  return true;
}

// ==========================================
// 2. CLIENTS (CRM)
// ==========================================

export async function fetchClients(userId: string, email?: string | null): Promise<Client[]> {
  if (!userId) return [];
  const cached = readCachedClients(userId, email);
  if (!isValidUuid(userId)) {
    return cached;
  }
  try {
    const { data, error } = await withTimeout(
      supabase
        .from("clients")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      12000
    );

    if (error || !data) {
      return cached;
    }

    const remote: Client[] = data.map((c) => ({
      id: c.id,
      name: c.name,
      contactPerson: c.contact_person || "",
      email: c.email || "",
      phone: c.phone || "",
      address: c.address || undefined,
      city: c.city || "",
      country: c.country || "",
      totalBilled: Math.round(Number(c.total_billed) || 0),
      invoicesCount: Number(c.invoices_count) || 0,
      nif: c.nif || undefined,
      whatsapp: c.whatsapp || undefined,
    }));

    const remoteIds = new Set(remote.map((r) => r.id));
    const localOnly = cached.filter((c) => !remoteIds.has(c.id));
    if (localOnly.length > 0) {
      for (const unsynced of localOnly) {
        void upsertClient(unsynced, { userId });
      }
    }
    const merged = [...localOnly, ...remote];
    writeCachedClients(userId, merged, email);
    return merged;
  } catch {
    return cached;
  }
}

export async function upsertClient(
  client: Client,
  meta: { userId: string; companyId?: string | null }
): Promise<boolean> {
  if (!meta.userId) return false;

  const existingLocal = readCachedClients(meta.userId);
  const exists = existingLocal.some((c) => c.id === client.id);
  const nextLocal = exists
    ? existingLocal.map((c) => (c.id === client.id ? client : c))
    : [client, ...existingLocal];
  writeCachedClients(meta.userId, nextLocal);

  if (!(await canSyncWithSupabase(meta.userId))) {
    return true;
  }

  await sendValidatedApiMutation("/api/clients", "POST", {
    id: client.id,
    companyId: meta.companyId ?? null,
    name: client.name,
    contactPerson: client.contactPerson || null,
    email: client.email || null,
    phone: client.phone || null,
    address: client.address || null,
    city: client.city || null,
    country: client.country || null,
    totalBilled: Math.max(0, Math.round(client.totalBilled || 0)),
    invoicesCount: Math.max(0, Math.round(client.invoicesCount || 0)),
    nif: client.nif || null,
    whatsapp: client.whatsapp || null,
  });
  return true;
}

export async function deleteClient(id: string, userId: string): Promise<boolean> {
  if (!userId) return false;
  const nextLocal = readCachedClients(userId).filter((c) => c.id !== id);
  writeCachedClients(userId, nextLocal);

  if (!(await canSyncWithSupabase(userId))) {
    return true;
  }

  await sendValidatedApiMutation("/api/clients", "DELETE", { id });
  return true;
}

// ==========================================
// 3. ENTREPRISE (COMPANIES)
// ==========================================

export async function fetchCompanies(userId: string, email?: string | null): Promise<CompanyProfile[]> {
  if (!userId) return [];
  const localCached = readLocalCompanyProfile(userId, email);
  if (!isValidUuid(userId)) {
    return localCached ? [localCached] : [];
  }
  try {
    const { data, error } = await withTimeout(
      supabase
        .from("companies")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: true }),
      12000
    );

    if (error || !data || data.length === 0) {
      return localCached ? [localCached] : [];
    }

    const mapped = data.map((c) => {
      const ext = readCompanyExtendedPrefs(c.id);
      const fromLocal = localCached && localCached.id === c.id ? localCached : null;
      // Priorité aux vraies données enregistrées en base Supabase (fallback local uniquement si champ vide en base)
      const rawTpl = c.invoice_template_id || fromLocal?.invoiceTemplateId || "tpl-1";
      const safeTpl = ["tpl-1", "tpl-2", "tpl-3", "tpl-4"].includes(rawTpl) ? rawTpl : "tpl-1";
      const pick = (dbVal?: string | null, localVal?: string | null) => {
        if (dbVal && String(dbVal).trim()) return String(dbVal);
        if (localVal && String(localVal).trim()) return String(localVal);
        return undefined;
      };
      return {
        id: c.id,
        name: pick(c.name, fromLocal?.name) || "Mon Entreprise",
        shortName: pick(c.short_name, fromLocal?.shortName),
        tagline: pick(c.tagline, fromLocal?.tagline),
        logoUrl: pick(c.logo_url, fromLocal?.logoUrl),
        nif: pick(c.nif, fromLocal?.nif),
        rccm: pick(c.rccm, fromLocal?.rccm),
        phone: pick(c.phone, fromLocal?.phone),
        email: pick(c.email, fromLocal?.email) || email || undefined,
        address: pick(c.address, fromLocal?.address),
        city: pick(c.city, fromLocal?.city),
        country: pick(c.country, fromLocal?.country) || "Niger",
        signatory: pick(c.signatory, fromLocal?.signatory),
        showStamp: false,
        showStampOnInvoice: false,
        showBankDetailsOnInvoice: false,
        showLegalMentionsOnInvoice: true,
        invoiceTemplateId: safeTpl,
        invoiceAccentColor: fromLocal?.invoiceAccentColor || ext.invoiceAccentColor || "#059669",
        defaultPaymentMethod: fromLocal?.defaultPaymentMethod || ext.defaultPaymentMethod,
        defaultPaymentDetail: fromLocal?.defaultPaymentDetail || ext.defaultPaymentDetail,
        defaultTaxRate: fromLocal?.defaultTaxRate ?? ext.defaultTaxRate ?? 19,
        profileConfigured: fromLocal?.profileConfigured ?? ext.profileConfigured,
      };
    });

    if (mapped[0]) {
      writeLocalCompanyProfile(userId, mapped[0], email);
    }
    return mapped;
  } catch {
    return localCached ? [localCached] : [];
  }
}

export async function upsertCompany(
  company: CompanyProfile,
  userId: string
): Promise<boolean> {
  if (!userId) return false;
  writeCompanyExtendedPrefs(company);
  writeLocalCompanyProfile(userId, company, company.email);

  if (!(await canSyncWithSupabase(userId))) {
    return true;
  }

  const safeTpl = ["tpl-1", "tpl-2", "tpl-3", "tpl-4"].includes(
    company.invoiceTemplateId || ""
  )
    ? company.invoiceTemplateId
    : "tpl-1";

  await sendValidatedApiMutation("/api/companies", "POST", {
    id: company.id,
    name: company.name,
    shortName: company.shortName || null,
    tagline: company.tagline || null,
    logoUrl: company.logoUrl || null,
    nif: company.nif || null,
    rccm: company.rccm || null,
    phone: company.phone || null,
    email: company.email || null,
    address: company.address || null,
    city: company.city || null,
    country: company.country || "Niger",
    signatory: company.signatory || null,
    invoiceTemplateId: safeTpl,
  });
  return true;
}

export async function ensureUserCompany(
  userId: string,
  companyName?: string,
  email?: string
): Promise<CompanyProfile[]> {
  const existing = await fetchCompanies(userId, email);
  if (existing.length > 0) return existing;

  const initialCompany: CompanyProfile = {
    id: `comp-${userId.slice(0, 8)}`,
    name: companyName?.trim() || "Mon Entreprise",
    email: email || "",
    country: "Niger",
    city: "",
    defaultTaxRate: 19,
    defaultPaymentMethod: "Au choix",
    invoiceTemplateId: "tpl-1",
    showStamp: false,
    showStampOnInvoice: false,
  };

  void upsertCompany(initialCompany, userId);
  return [initialCompany];
}
