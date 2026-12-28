import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { calculateTotals } from "@/lib/money";
import {
  invoiceUpsertSchema,
  invoiceStatusPatchSchema,
  deleteByIdSchema,
  isSameOriginRequest,
  sanitizeApiError,
} from "@/lib/validation";
import {
  checkRateLimit,
  getClientIp,
  buildRateLimitHeaders,
} from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const ipLimit = await checkRateLimit(`invoices-post:${ip}`, {
    limit: 60,
    windowMs: 60_000,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Trop de requêtes. Veuillez patienter." },
      { status: 429, headers: buildRateLimitHeaders(ipLimit) }
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentification requise." },
        { status: 401 }
      );
    }

    const userLimit = await checkRateLimit(`invoices-user:${user.id}`, {
      limit: 60,
      windowMs: 60_000,
    });
    if (!userLimit.allowed) {
      return NextResponse.json(
        { error: "Trop d'opérations en peu de temps." },
        { status: 429, headers: buildRateLimitHeaders(userLimit) }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = invoiceUpsertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Données de facture invalides.",
        },
        { status: 400 }
      );
    }

    const inv = parsed.data;

    // Recalcul d'intégrité OHADA/SYSCOHADA côté serveur (réutilise exactement calculateTotals)
    const cascadeRates = Array.isArray(inv.cascadeDiscounts)
      ? inv.cascadeDiscounts.map((s) => s.rate)
      : [];
    const r1 = cascadeRates.length > 0 ? cascadeRates[0] : (inv.discountPercent ?? 0);
    const r2 = cascadeRates.length > 1 ? cascadeRates[1] : (inv.secondDiscountPercent ?? 0);
    const extraRates = cascadeRates.length > 2 ? cascadeRates.slice(2) : [];

    const serverCalc = calculateTotals(
      inv.items.map((it) => ({
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        discountPercent: it.discountPercent ?? undefined,
        reductions: it.reductions,
      })),
      r1,
      inv.taxRate ?? 0,
      inv.escomptePercent ?? 0,
      inv.advanceAmount ?? 0,
      inv.precompteRate ?? inv.isbRate ?? 0,
      inv.consignationAmount ?? 0,
      r2,
      extraRates,
      inv.transportAmount ?? 0
    );

    const serverSubtotalHT = serverCalc.rawSubtotalHT;
    const serverDiscountAmount = serverCalc.discountAmount;
    const afterCommercial = serverCalc.netCommercial;
    const serverEscompteAmount = serverCalc.escompteAmount;
    const serverNetFinancier = serverCalc.netFinancier;
    const serverAdvance = serverCalc.advanceAmount;
    const serverTaxableHT = serverCalc.subtotalHT;
    const safeTaxRate = serverCalc.taxRate;
    const serverTaxAmount = serverCalc.taxAmount;
    const serverTotalTTC = serverCalc.totalTTC;
    const serverPrecompte = serverCalc.precompteAmount;
    const serverIsb = serverCalc.isbAmount;
    const serverConsignation = serverCalc.consignationAmount;
    const serverNetToPay = serverCalc.netToPay;

    // Vérification de cohérence : rejeter une falsification manifeste (tolérance ±5 FCFA pour arrondis)
    const TOLERANCE = 5;
    if (
      Math.abs(inv.subtotalHT - serverSubtotalHT) > TOLERANCE ||
      Math.abs(inv.totalTTC - serverTotalTTC) > TOLERANCE
    ) {
      return NextResponse.json(
        {
          error:
            "Incohérence détectée dans le calcul des totaux de la facture. Veuillez rafraîchir et réessayer.",
        },
        { status: 400 }
      );
    }

    // Clamp du montant payé pour éviter un paid_amount absurde supérieur au Net à payer
    const safePaidAmount = Math.min(
      Math.max(0, Math.round(inv.paidAmount ?? 0)),
      serverNetToPay
    );

    const packedItems = [
      ...inv.items,
      {
        __amomdMeta: true,
        transportAmount: inv.transportAmount ?? undefined,
        cascadeDiscounts: inv.cascadeDiscounts,
        secondDiscountPercent: inv.secondDiscountPercent ?? undefined,
        secondDiscountAmount: inv.secondDiscountAmount ?? undefined,
        netCommercial1: inv.netCommercial1 ?? undefined,
        clientContactPerson: inv.clientContactPerson ?? undefined,
        clientNif: inv.clientNif ?? undefined,
        poNumber: inv.poNumber ?? undefined,
        contractNumber: inv.contractNumber ?? undefined,
        vendorNumber: inv.vendorNumber ?? undefined,
        ltiNumber: inv.ltiNumber ?? undefined,
        originalInvoiceRef: inv.originalInvoiceRef ?? undefined,
        avoirReason: inv.avoirReason ?? undefined,
        proformaValidityDays: inv.proformaValidityDays ?? undefined,
      },
    ];

    const payload: Record<string, unknown> = {
      id: inv.id,
      user_id: user.id, // Toujours dérivé du JWT vérifié côté serveur
      number: inv.number,
      invoice_type: inv.invoiceType,
      template_id: inv.templateId,
      original_invoice_ref: inv.originalInvoiceRef,
      avoir_reason: inv.avoirReason,
      proforma_validity_days: inv.proformaValidityDays ?? null,
      company_name: inv.companyName,
      client_name: inv.clientName,
      client_email: inv.clientEmail,
      client_phone: inv.clientPhone,
      client_city: inv.clientCity,
      client_address: inv.clientAddress,
      object: inv.object,
      issue_date: inv.issueDate,
      due_date: inv.dueDate,
      status: inv.status,
      po_number: inv.poNumber,
      contract_number: inv.contractNumber,
      vendor_number: inv.vendorNumber,
      lti_number: inv.ltiNumber,
      bank_account_ref: inv.bankAccountRef,
      subtotal_ht: serverSubtotalHT,
      discount_percent: inv.discountPercent ?? null,
      discount_amount: serverDiscountAmount,
      net_commercial: afterCommercial,
      escompte_percent: inv.escomptePercent ?? null,
      escompte_amount: serverEscompteAmount,
      net_financier: serverNetFinancier,
      advance_amount: serverAdvance,
      taxable_ht: serverTaxableHT,
      tax_rate: safeTaxRate,
      tax_amount: serverTaxAmount,
      total_ttc: serverTotalTTC,
      precompte_rate: inv.precompteRate ?? null,
      precompte_amount: serverPrecompte,
      isb_rate: inv.isbRate ?? null,
      isb_amount: serverIsb,
      consignation_amount: serverConsignation,
      net_to_pay: serverNetToPay,
      paid_amount: safePaidAmount,
      payment_method: inv.paymentMethod,
      payment_detail: inv.paymentDetail,
      items: packedItems,
      updated_at: new Date().toISOString(),
    };

    if (inv.companyId) payload.company_id = inv.companyId;
    if (inv.clientId) payload.client_id = inv.clientId;

    let { error } = await supabase.from("invoices").upsert(payload);

    if (
      error &&
      (error.code === "23503" || error.message?.includes("foreign key"))
    ) {
      const retry = await supabase
        .from("invoices")
        .upsert({ ...payload, company_id: null, client_id: null });
      error = retry.error;
    }

    if (
      error &&
      (error.code === "PGRST204" ||
        error.code === "42703" ||
        error.message?.includes("column"))
    ) {
      const minimalPayload = {
        id: inv.id,
        user_id: user.id,
        number: inv.number,
        invoice_type: inv.invoiceType,
        company_name: inv.companyName,
        client_name: inv.clientName,
        client_email: inv.clientEmail,
        client_phone: inv.clientPhone,
        client_city: inv.clientCity,
        client_address: inv.clientAddress,
        object: inv.object,
        issue_date: inv.issueDate,
        due_date: inv.dueDate,
        status: inv.status,
        subtotal_ht: inv.subtotalHT,
        discount_amount: inv.discountAmount ?? 0,
        tax_rate: inv.taxRate,
        tax_amount: inv.taxAmount,
        total_ttc: inv.totalTTC,
        net_to_pay: inv.netToPay ?? inv.totalTTC,
        paid_amount: inv.paidAmount,
        payment_method: inv.paymentMethod,
        items: packedItems,
      };
      const retry2 = await supabase.from("invoices").upsert(minimalPayload);
      error = retry2.error;
    }

    if (error) {
      return NextResponse.json({ error: sanitizeApiError() }, { status: 400 });
    }

    // Synchronisation normalisée des lignes de facture (soumise à RLS)
    try {
      await supabase.from("invoice_items").delete().eq("invoice_id", inv.id);
      const itemRows = inv.items.map((it, idx) => ({
        id: `${inv.id}__${it.id || idx + 1}`,
        invoice_id: inv.id,
        description: it.description,
        quantity: it.quantity,
        unit_price: it.unitPrice,
        total_ht: it.totalHT,
        unit: it.unit || "UNITE",
        currency: it.currency || "FCFA",
      }));
      await supabase.from("invoice_items").upsert(itemRows);
    } catch {
      // Les lignes complètes sont déjà persistées dans invoices.items
    }

    return NextResponse.json(
      { ok: true },
      { status: 200, headers: buildRateLimitHeaders(userLimit) }
    );
  } catch {
    return NextResponse.json({ error: sanitizeApiError() }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const ipLimit = await checkRateLimit(`invoices-patch:${ip}`, {
    limit: 60,
    windowMs: 60_000,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Trop de requêtes. Veuillez patienter." },
      { status: 429, headers: buildRateLimitHeaders(ipLimit) }
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentification requise." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = invoiceStatusPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Statut ou montant invalide." },
        { status: 400 }
      );
    }

    const updatePayload: Record<string, unknown> = {
      status: parsed.data.status,
      updated_at: new Date().toISOString(),
    };
    if (parsed.data.paidAmount !== undefined) {
      updatePayload.paid_amount = parsed.data.paidAmount;
    }

    const { error } = await supabase
      .from("invoices")
      .update(updatePayload)
      .eq("id", parsed.data.id)
      .eq("user_id", user.id);

    if (error) {
      return NextResponse.json({ error: sanitizeApiError() }, { status: 400 });
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch {
    return NextResponse.json({ error: sanitizeApiError() }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const ipLimit = await checkRateLimit(`invoices-del:${ip}`, {
    limit: 40,
    windowMs: 60_000,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Trop de requêtes. Veuillez patienter." },
      { status: 429, headers: buildRateLimitHeaders(ipLimit) }
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentification requise." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = deleteByIdSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Identifiant de facture invalide." },
        { status: 400 }
      );
    }

    const { error } = await supabase
      .from("invoices")
      .delete()
      .eq("id", parsed.data.id)
      .eq("user_id", user.id);

    if (error) {
      return NextResponse.json({ error: sanitizeApiError() }, { status: 400 });
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch {
    return NextResponse.json({ error: sanitizeApiError() }, { status: 500 });
  }
}
