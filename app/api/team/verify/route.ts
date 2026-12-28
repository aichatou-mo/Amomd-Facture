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
import { verifyAccessCodeHash } from "@/lib/access-code";

const verifySchema = z.object({
  companyId: z.string().min(1).max(100),
  accessCode: z.string().trim().min(4).max(64),
});

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  // Rate limiting strict contre la force brute sur les codes d'accès
  const ip = getClientIp(request);
  const ipLimit = await checkRateLimit(`team-verify:${ip}`, {
    limit: 10,
    windowMs: 5 * 60_000,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Trop de tentatives. Réessayez dans quelques minutes." },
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
    const parsed = verifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Code d'accès invalide." }, { status: 400 });
    }

    const { companyId, accessCode } = parsed.data;
    const { data: members, error } = await supabase
      .from("team_members")
      .select(
        "id, name, email, role, status, avatar_bg, avatar_text, is_owner, permissions, access_code_hash, access_code_expires_at, access_code_revoked_at"
      )
      .eq("user_id", user.id)
      .eq("company_id", companyId);

    if (error) {
      return NextResponse.json({ error: sanitizeApiError() }, { status: 500 });
    }

    const now = Date.now();
    const matched = (members || []).find((m) => {
      if (!m.access_code_hash) return false;
      if (m.status !== "Actif") return false;
      if (m.access_code_revoked_at) return false;
      if (
        m.access_code_expires_at &&
        new Date(m.access_code_expires_at).getTime() < now
      ) {
        return false;
      }
      return verifyAccessCodeHash(accessCode, m.access_code_hash);
    });

    if (!matched) {
      return NextResponse.json(
        { error: "Code invalide, expiré ou accès suspendu." },
        { status: 403 }
      );
    }

    await supabase
      .from("team_members")
      .update({ last_active_at: new Date().toISOString() })
      .eq("id", matched.id)
      .eq("user_id", user.id);

    await supabase.from("team_activity_logs").insert({
      user_id: user.id,
      company_id: companyId,
      member_id: matched.id,
      member_name: matched.name,
      member_role: matched.role,
      action: "Connexion vérifiée par code",
      detail: "Vérification serveur réussie",
      type: "security",
    });

    return NextResponse.json({
      member: {
        id: matched.id,
        name: matched.name,
        email: matched.email,
        role: matched.role,
        status: matched.status,
        avatarBg: matched.avatar_bg,
        avatarText: matched.avatar_text,
        isOwner: matched.is_owner,
        permissions: matched.permissions,
      },
    });
  } catch (err) {
    return NextResponse.json({ error: sanitizeApiError() }, { status: 500 });
  }
}
