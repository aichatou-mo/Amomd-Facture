import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { isSameOriginRequest, sanitizeApiError } from "@/lib/validation";
import {
  checkRateLimit,
  getClientIp,
  buildRateLimitHeaders,
} from "@/lib/rate-limit";
import {
  generateSecureAccessCode,
  hashAccessCode,
  maskAccessCodeHint,
} from "@/lib/access-code";

const teamRoleSchema = z.enum([
  "Chef d'entreprise",
  "Administrateur",
  "Comptable",
  "Facturier / Commercial",
  "Lecteur",
]);

const teamStatusSchema = z.enum(["Actif", "Invité", "Suspendu"]);

const permissionsSchema = z.object({
  canCreateInvoice: z.boolean(),
  canDeleteInvoice: z.boolean(),
  canValidatePayment: z.boolean(),
  canEditSettings: z.boolean(),
  canManageTeam: z.boolean(),
  canViewReports: z.boolean(),
  canExport: z.boolean(),
});

const createMemberSchema = z.object({
  companyId: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().max(40).optional(),
  role: teamRoleSchema,
  companyPrefix: z.string().max(10).optional(),
  expiresInDays: z.number().int().min(1).max(365).optional(),
  permissions: permissionsSchema.optional(),
});

const patchMemberSchema = z.object({
  id: z.string().min(1).max(100),
  status: teamStatusSchema.optional(),
  role: teamRoleSchema.optional(),
  permissions: permissionsSchema.optional(),
  rotateCode: z.boolean().optional(),
  revokeCode: z.boolean().optional(),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

const deleteMemberSchema = z.object({
  id: z.string().min(1).max(100),
});

const SAFE_MEMBER_COLUMNS =
  "id, company_id, name, email, phone, role, status, avatar_bg, avatar_text, is_owner, access_code_hint, access_code_expires_at, access_code_revoked_at, permissions, last_active_at, created_at, updated_at";

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const ipLimit = await checkRateLimit(`team-get:${ip}`, {
    limit: 60,
    windowMs: 60_000,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Trop de requêtes." },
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
      return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    }

    const companyId = request.nextUrl.searchParams.get("companyId");
    let query = supabase
      .from("team_members")
      .select(SAFE_MEMBER_COLUMNS)
      .eq("user_id", user.id)
      .order("is_owner", { ascending: false })
      .order("created_at", { ascending: true });

    if (companyId) {
      query = query.eq("company_id", companyId);
    }

    const { data: members, error } = await query;
    if (error) {
      return NextResponse.json(
        { error: sanitizeApiError() },
        { status: 500 }
      );
    }

    let logsQuery = supabase
      .from("team_activity_logs")
      .select("id, company_id, member_id, member_name, member_role, action, detail, type, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100);

    if (companyId) {
      logsQuery = logsQuery.eq("company_id", companyId);
    }

    const { data: logs } = await logsQuery;

    return NextResponse.json({ members: members || [], logs: logs || [] });
  } catch (err) {
    return NextResponse.json({ error: sanitizeApiError() }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const ipLimit = await checkRateLimit(`team-post:${ip}`, {
    limit: 30,
    windowMs: 60_000,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Trop de requêtes." },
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
      return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = createMemberSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Données invalides." },
        { status: 400 }
      );
    }

    const data = parsed.data;

    // Vérification explicite que l'entreprise cible appartient bien à l'utilisateur authentifié
    const { data: ownedCompany, error: compErr } = await supabase
      .from("companies")
      .select("id")
      .eq("id", data.companyId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (compErr || !ownedCompany) {
      return NextResponse.json(
        { error: "Entreprise introuvable ou accès refusé." },
        { status: 403 }
      );
    }

    const rawCode = generateSecureAccessCode(data.companyPrefix || "AMF");
    const codeHash = hashAccessCode(rawCode);
    const codeHint = maskAccessCodeHint(rawCode);
    const expiresAt = new Date(
      Date.now() + (data.expiresInDays ?? 90) * 24 * 60 * 60 * 1000
    ).toISOString();

    const defaultPermissions = data.permissions ?? {
      canCreateInvoice: data.role !== "Lecteur",
      canDeleteInvoice: data.role === "Administrateur" || data.role === "Chef d'entreprise",
      canValidatePayment:
        data.role === "Comptable" ||
        data.role === "Administrateur" ||
        data.role === "Chef d'entreprise",
      canEditSettings: data.role === "Administrateur" || data.role === "Chef d'entreprise",
      canManageTeam: data.role === "Administrateur" || data.role === "Chef d'entreprise",
      canViewReports: data.role !== "Facturier / Commercial",
      canExport: true,
    };

    const { data: inserted, error } = await supabase
      .from("team_members")
      .insert({
        user_id: user.id,
        company_id: data.companyId,
        name: data.name,
        email: data.email.toLowerCase(),
        phone: data.phone || null,
        role: data.role,
        status: "Actif",
        avatar_bg: "bg-[#111522]",
        avatar_text: data.name.slice(0, 2).toUpperCase(),
        is_owner: false,
        access_code_hash: codeHash,
        access_code_hint: codeHint,
        access_code_expires_at: expiresAt,
        permissions: defaultPermissions,
      })
      .select(SAFE_MEMBER_COLUMNS)
      .single();

    if (error) {
      return NextResponse.json({ error: sanitizeApiError() }, { status: 500 });
    }

    await supabase.from("team_activity_logs").insert({
      user_id: user.id,
      company_id: data.companyId,
      member_id: inserted.id,
      member_name: user.email || "Titulaire du compte",
      member_role: "Chef d'entreprise",
      action: "Collaborateur invité",
      detail: `${data.name} (${data.role}) — code ${codeHint}`,
      type: "security",
    });

    // Le code en clair n'est retourné QU'UNE SEULE FOIS lors de sa création.
    return NextResponse.json(
      { member: inserted, oneTimeAccessCode: rawCode },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json({ error: sanitizeApiError() }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const ipLimit = await checkRateLimit(`team-patch:${ip}`, {
    limit: 30,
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
      return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = patchMemberSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Données invalides." },
        { status: 400 }
      );
    }

    const { id, status, role, permissions, rotateCode, revokeCode, expiresInDays } = parsed.data;

    const { data: existing, error: fetchErr } = await supabase
      .from("team_members")
      .select("id, company_id, name, is_owner")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Membre introuvable." }, { status: 404 });
    }
    if (existing.is_owner) {
      return NextResponse.json(
        { error: "Les droits du propriétaire ne peuvent pas être restreints." },
        { status: 403 }
      );
    }

    const updates: Record<string, unknown> = {};
    if (status) updates.status = status;
    if (role) updates.role = role;
    if (permissions) updates.permissions = permissions;

    let oneTimeAccessCode: string | undefined;
    if (rotateCode) {
      oneTimeAccessCode = generateSecureAccessCode("AMF");
      updates.access_code_hash = hashAccessCode(oneTimeAccessCode);
      updates.access_code_hint = maskAccessCodeHint(oneTimeAccessCode);
      updates.access_code_revoked_at = null;
      updates.access_code_expires_at = new Date(
        Date.now() + (expiresInDays ?? 90) * 24 * 60 * 60 * 1000
      ).toISOString();
    } else if (revokeCode) {
      updates.access_code_revoked_at = new Date().toISOString();
      updates.status = "Suspendu";
    }

    const { data: updated, error: updateErr } = await supabase
      .from("team_members")
      .update(updates)
      .eq("id", id)
      .eq("user_id", user.id)
      .select(SAFE_MEMBER_COLUMNS)
      .single();

    if (updateErr) {
      return NextResponse.json({ error: sanitizeApiError() }, { status: 500 });
    }

    await supabase.from("team_activity_logs").insert({
      user_id: user.id,
      company_id: existing.company_id,
      member_id: existing.id,
      member_name: user.email || "Titulaire du compte",
      member_role: "Chef d'entreprise",
      action: rotateCode
        ? "Code d'accès régénéré"
        : revokeCode
        ? "Code d'accès révoqué"
        : "Permissions mises à jour",
      detail: existing.name,
      type: "security",
    });

    return NextResponse.json({ member: updated, oneTimeAccessCode });
  } catch (err) {
    return NextResponse.json({ error: sanitizeApiError() }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const ipLimit = await checkRateLimit(`team-delete:${ip}`, {
    limit: 20,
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
      return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = deleteMemberSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
    }

    const { data: existing } = await supabase
      .from("team_members")
      .select("id, company_id, name, is_owner")
      .eq("id", parsed.data.id)
      .eq("user_id", user.id)
      .single();

    if (!existing) {
      return NextResponse.json({ error: "Membre introuvable." }, { status: 404 });
    }
    if (existing.is_owner) {
      return NextResponse.json(
        { error: "Le propriétaire du compte ne peut pas être supprimé." },
        { status: 403 }
      );
    }

    const { error } = await supabase
      .from("team_members")
      .delete()
      .eq("id", parsed.data.id)
      .eq("user_id", user.id)
      .eq("is_owner", false);

    if (error) {
      return NextResponse.json({ error: sanitizeApiError() }, { status: 500 });
    }

    await supabase.from("team_activity_logs").insert({
      user_id: user.id,
      company_id: existing.company_id,
      member_name: user.email || "Titulaire du compte",
      member_role: "Chef d'entreprise",
      action: "Membre retiré",
      detail: existing.name,
      type: "security",
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: sanitizeApiError() }, { status: 500 });
  }
}
