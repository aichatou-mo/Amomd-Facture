import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  buildRateLimitHeaders,
} from "@/lib/rate-limit";

// Liste blanche stricte (politique de refus par défaut / deny-by-default)
const PUBLIC_PATHS = new Set(["/", "/auth/callback", "/reset-password", "/api/health"]);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const ip = getClientIp(request);

  // 1. Rate limiting serveur sur les endpoints sensibles (/api/* et /auth/callback)
  if (pathname.startsWith("/api/") || pathname === "/auth/callback") {
    const isAuthRoute = pathname === "/auth/callback";
    const limitResult = await checkRateLimit(
      `${isAuthRoute ? "auth-cb" : "api"}:${ip}`,
      isAuthRoute
        ? { limit: 25, windowMs: 60_000 }
        : { limit: 120, windowMs: 60_000 }
    );

    if (!limitResult.allowed) {
      return NextResponse.json(
        {
          error:
            "Trop de requêtes en peu de temps. Veuillez patienter quelques secondes.",
        },
        {
          status: 429,
          headers: buildRateLimitHeaders(limitResult),
        }
      );
    }
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  )?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json(
      { error: "Configuration serveur incomplète." },
      { status: 500 }
    );
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, {
            ...options,
            sameSite: options?.sameSite ?? "lax",
            secure: process.env.NODE_ENV === "production",
          });
        });
      },
    },
  });

  // 2. Vérification authentique du JWT auprès de Supabase Auth (getUser(), jamais getSession())
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isPublicPath = PUBLIC_PATHS.has(pathname);

  // 3. Refus par défaut pour toute route protégée non listée dans PUBLIC_PATHS
  if (!user && !isPublicPath) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Authentification requise." },
        { status: 401 }
      );
    }
    const loginUrl = new URL("/", request.url);
    loginUrl.searchParams.set("auth", "login");
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|icon\\.png|apple-icon\\.png|logo-amomd\\.png|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2)$).*)",
  ],
};
