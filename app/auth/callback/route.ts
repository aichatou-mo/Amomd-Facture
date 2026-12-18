import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { checkRateLimit, getClientIp, buildRateLimitHeaders } from "@/lib/rate-limit";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "recovery",
  "invite",
  "email",
  "email_change",
  "magiclink",
]);

function getSafeRedirectPath(rawNext: string | null): string {
  if (!rawNext) return "/";
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/";
  }
  return trimmed;
}

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = await checkRateLimit(`auth-callback:${ip}`, {
    limit: 20,
    windowMs: 60_000,
  });

  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Trop de tentatives. Veuillez patienter." },
      { status: 429, headers: buildRateLimitHeaders(rl) }
    );
  }

  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const rawType = searchParams.get("type");
  const nextPath = getSafeRedirectPath(searchParams.get("next"));

  try {
    const supabase = await createSupabaseServerClient();

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        const destination = rawType === "recovery" ? "/reset-password" : nextPath;
        return NextResponse.redirect(`${origin}${destination}`);
      }
    } else if (tokenHash && rawType && ALLOWED_OTP_TYPES.has(rawType as EmailOtpType)) {
      const { error } = await supabase.auth.verifyOtp({
        type: rawType as EmailOtpType,
        token_hash: tokenHash,
      });
      if (!error) {
        const destination = rawType === "recovery" ? "/reset-password" : nextPath;
        return NextResponse.redirect(`${origin}${destination}`);
      }
    }
  } catch {
    // Erreur absorbée : aucun détail interne renvoyé dans l'URL
  }

  return NextResponse.redirect(`${origin}/?auth=login&auth_error=invalid_link`);
}
