import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import {
  companyUpsertSchema,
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
  const ipLimit = await checkRateLimit(`companies-post:${ip}`, {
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

    const userLimit = await checkRateLimit(`companies-user:${user.id}`, {
      limit: 30,
      windowMs: 60_000,
    });
    if (!userLimit.allowed) {
      return NextResponse.json(
        { error: "Trop de modifications en peu de temps." },
        { status: 429, headers: buildRateLimitHeaders(userLimit) }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = companyUpsertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Données d'entreprise invalides.",
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const payload = {
      id: data.id,
      user_id: user.id, // Toujours issu du JWT vérifié côté serveur
      name: data.name,
      short_name: data.shortName,
      tagline: data.tagline,
      logo_url: data.logoUrl,
      stamp_url: null,
      nif: data.nif,
      rccm: data.rccm,
      phone: data.phone,
      email: data.email,
      address: data.address,
      city: data.city,
      country: data.country || "Niger",
      bank_account: null,
      signatory: data.signatory,
      show_stamp: false,
      invoice_template_id: data.invoiceTemplateId || "tpl-1",
      updated_at: new Date().toISOString(),
    };

    let { error } = await supabase.from("companies").upsert(payload);
    if (
      error &&
      (error.code === "PGRST204" ||
        error.code === "42703" ||
        error.message?.includes("column"))
    ) {
      const corePayload = {
        id: data.id,
        user_id: user.id,
        name: data.name,
        logo_url: data.logoUrl,
        nif: data.nif,
        rccm: data.rccm,
        phone: data.phone,
        email: data.email,
        address: data.address,
        city: data.city,
        country: data.country || "Niger",
      };
      const retry = await supabase.from("companies").upsert(corePayload);
      error = retry.error;
    }

    if (error) {
      return NextResponse.json({ error: sanitizeApiError() }, { status: 400 });
    }

    return NextResponse.json(
      { ok: true },
      { status: 200, headers: buildRateLimitHeaders(userLimit) }
    );
  } catch {
    return NextResponse.json({ error: sanitizeApiError() }, { status: 500 });
  }
}
