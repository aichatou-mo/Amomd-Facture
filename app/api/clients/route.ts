import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import {
  clientUpsertSchema,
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
  const ipLimit = await checkRateLimit(`clients-post:${ip}`, {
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

    const userLimit = await checkRateLimit(`clients-user:${user.id}`, {
      limit: 60,
      windowMs: 60_000,
    });
    if (!userLimit.allowed) {
      return NextResponse.json(
        { error: "Trop de requêtes en peu de temps." },
        { status: 429, headers: buildRateLimitHeaders(userLimit) }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = clientUpsertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Données client invalides.",
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const payload: Record<string, unknown> = {
      id: data.id,
      user_id: user.id, // Toujours issu du JWT vérifié côté serveur
      name: data.name,
      contact_person: data.contactPerson,
      email: data.email,
      phone: data.phone,
      address: data.address,
      city: data.city,
      country: data.country,
      total_billed: data.totalBilled,
      invoices_count: data.invoicesCount,
      nif: data.nif,
      whatsapp: data.whatsapp,
      updated_at: new Date().toISOString(),
    };
    if (data.companyId) {
      payload.company_id = data.companyId;
    }

    let { error } = await supabase.from("clients").upsert(payload);
    if (
      error &&
      (error.code === "23503" || error.message?.includes("foreign key"))
    ) {
      const retry = await supabase
        .from("clients")
        .upsert({ ...payload, company_id: null });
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

export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const ipLimit = await checkRateLimit(`clients-del:${ip}`, {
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
        { error: "Identifiant client invalide." },
        { status: 400 }
      );
    }

    const { error } = await supabase
      .from("clients")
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
