import { z } from "zod";
import type { NextRequest } from "next/server";

const SAFE_ID_REGEX = /^[a-zA-Z0-9._-]{1,120}$/;

const SAFE_LOGO_PREFIXES = [
  "data:image/png;base64,",
  "data:image/jpeg;base64,",
  "data:image/webp;base64,",
  "https://",
] as const;

export const safeLogoUrlSchema = z
  .string()
  .max(350_000, "Le logo dépasse la taille maximale autorisée.")
  .refine(
    (val) => SAFE_LOGO_PREFIXES.some((prefix) => val.startsWith(prefix)),
    "Format de logo invalide (PNG, JPEG, WebP ou HTTPS uniquement)."
  );

const optionalCleanText = (maxLen: number) =>
  z
    .string()
    .max(maxLen)
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() ? v.trim() : null));

const nonNegInt = z
  .number()
  .finite()
  .min(0)
  .max(10_000_000_000_000)
  .transform((n) => Math.round(n));

const optionalNonNegInt = nonNegInt.optional().nullable();

const percentSchema = z.number().finite().min(0).max(100);
const optionalPercentSchema = percentSchema.optional().nullable();

export const templateIdSchema = z.enum(["tpl-1", "tpl-2", "tpl-3", "tpl-4"]);
export const invoiceStatusSchema = z.enum(["payee", "envoyee", "en_retard", "brouillon"]);
export const invoiceTypeSchema = z.enum(["doit", "avoir", "proforma"]);

export const lineReductionSchema = z.object({
  id: z.string().max(80).optional(),
  type: z.enum(["remise", "escompte"]),
  rate: percentSchema,
  amount: nonNegInt.optional(),
  netAfter: nonNegInt.optional(),
});

export const invoiceItemSchema = z.object({
  id: z.string().min(1).max(120),
  description: z.string().trim().min(1, "La désignation est requise.").max(500),
  quantity: z.number().finite().min(0).max(1_000_000_000),
  unitPrice: nonNegInt,
  discountPercent: optionalPercentSchema,
  discountAmount: optionalNonNegInt,
  reductions: z.array(lineReductionSchema).max(20).optional(),
  totalHT: nonNegInt,
  unit: z.string().max(40).optional(),
  currency: z.string().max(16).optional(),
});

export const cascadeDiscountStepSchema = z.object({
  rate: percentSchema,
  amount: nonNegInt,
  netAfter: nonNegInt,
});

export const invoiceUpsertSchema = z.object({
  id: z.string().regex(SAFE_ID_REGEX, "Identifiant de facture invalide."),
  companyId: z.string().regex(SAFE_ID_REGEX).optional().nullable(),
  clientId: z.string().regex(SAFE_ID_REGEX).optional().nullable(),
  number: z.string().trim().min(1, "Le numéro de facture est requis.").max(80),
  invoiceType: invoiceTypeSchema.default("doit"),
  templateId: templateIdSchema.optional().default("tpl-1"),
  originalInvoiceRef: optionalCleanText(100),
  avoirReason: optionalCleanText(500),
  proformaValidityDays: z.number().int().min(1).max(3650).optional().nullable(),
  companyName: optionalCleanText(200),
  clientName: z.string().trim().min(1, "Le nom du client est requis.").max(200),
  clientContactPerson: optionalCleanText(150),
  clientNif: optionalCleanText(80),
  clientEmail: optionalCleanText(200),
  clientPhone: optionalCleanText(60),
  clientCity: optionalCleanText(120),
  clientAddress: optionalCleanText(300),
  object: optionalCleanText(300),
  issueDate: z.string().trim().min(4).max(40),
  dueDate: z.string().trim().min(4).max(40),
  status: invoiceStatusSchema.default("brouillon"),
  poNumber: optionalCleanText(120),
  contractNumber: optionalCleanText(120),
  vendorNumber: optionalCleanText(120),
  ltiNumber: optionalCleanText(120),
  bankAccountRef: optionalCleanText(160),
  subtotalHT: nonNegInt,
  discountPercent: optionalPercentSchema,
  discountAmount: optionalNonNegInt,
  secondDiscountPercent: optionalPercentSchema,
  secondDiscountAmount: optionalNonNegInt,
  netCommercial1: optionalNonNegInt,
  cascadeDiscounts: z.array(cascadeDiscountStepSchema).max(20).optional(),
  netCommercial: optionalNonNegInt,
  transportAmount: optionalNonNegInt,
  escomptePercent: optionalPercentSchema,
  escompteAmount: optionalNonNegInt,
  netFinancier: optionalNonNegInt,
  advanceAmount: optionalNonNegInt,
  taxableHT: optionalNonNegInt,
  taxRate: percentSchema.default(0),
  taxAmount: nonNegInt,
  totalTTC: nonNegInt,
  precompteRate: optionalPercentSchema,
  precompteAmount: optionalNonNegInt,
  isbRate: optionalPercentSchema,
  isbAmount: optionalNonNegInt,
  consignationAmount: optionalNonNegInt,
  netToPay: nonNegInt.optional(),
  paidAmount: nonNegInt.default(0),
  paymentMethod: z.string().trim().max(100).optional().default("Au choix"),
  paymentDetail: optionalCleanText(200),
  items: z.array(invoiceItemSchema).min(1, "Au moins une ligne est requise.").max(200),
});

export const invoiceStatusPatchSchema = z.object({
  id: z.string().regex(SAFE_ID_REGEX, "Identifiant de facture invalide."),
  status: invoiceStatusSchema,
  paidAmount: nonNegInt.optional(),
});

export const clientUpsertSchema = z.object({
  id: z.string().regex(SAFE_ID_REGEX, "Identifiant client invalide."),
  companyId: z.string().regex(SAFE_ID_REGEX).optional().nullable(),
  name: z.string().trim().min(1, "Le nom du client est requis.").max(200),
  contactPerson: optionalCleanText(150),
  email: optionalCleanText(200),
  phone: optionalCleanText(60),
  address: optionalCleanText(300),
  city: optionalCleanText(120),
  country: optionalCleanText(100),
  totalBilled: nonNegInt.default(0),
  invoicesCount: z.number().int().min(0).max(1_000_000).default(0),
  nif: optionalCleanText(80),
  whatsapp: optionalCleanText(60),
});

export const companyUpsertSchema = z.object({
  id: z.string().regex(SAFE_ID_REGEX, "Identifiant entreprise invalide."),
  name: z.string().trim().min(1, "La raison sociale est requise.").max(200),
  shortName: optionalCleanText(40),
  tagline: optionalCleanText(200),
  logoUrl: z
    .union([safeLogoUrlSchema, z.literal(""), z.null()])
    .optional()
    .transform((v) => (v && v.trim() ? v : null)),
  nif: optionalCleanText(80),
  rccm: optionalCleanText(100),
  phone: optionalCleanText(60),
  email: optionalCleanText(200),
  address: optionalCleanText(300),
  city: optionalCleanText(120),
  country: optionalCleanText(100),
  signatory: optionalCleanText(150),
  invoiceTemplateId: templateIdSchema.optional().default("tpl-1"),
});

export const deleteByIdSchema = z.object({
  id: z.string().regex(SAFE_ID_REGEX, "Identifiant invalide."),
});

/**
 * Vérification stricte de même origine (protection CSRF sur les mutations API).
 */
export function isSameOriginRequest(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) {
    // Certains clients same-origin ou fetch internes n'envoient pas toujours Origin sur GET,
    // mais les navigateurs l'envoient sur POST/PATCH/DELETE. On vérifie Sec-Fetch-Site si présent.
    const fetchSite = request.headers.get("sec-fetch-site");
    if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
      return false;
    }
    return true;
  }

  try {
    const originUrl = new URL(origin);
    const requestHost =
      request.headers.get("x-forwarded-host") ||
      request.headers.get("host") ||
      request.nextUrl.host;
    return originUrl.host.toLowerCase() === requestHost.toLowerCase();
  } catch {
    return false;
  }
}

export function sanitizeApiError(): string {
  return "Impossible de traiter la demande. Veuillez vérifier vos données et réessayer.";
}
