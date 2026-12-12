import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Destinos internos permitidos após OAuth ou link do e-mail (evita redirecionamento aberto). */
const ALLOWED_NEXT = new Set(["/", "/redefinir-senha", "/email-confirmado"]);

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const oauthError = searchParams.get("error");
  const next = searchParams.get("next") ?? "/";
  const target = ALLOWED_NEXT.has(next) ? next : "/";

  const forwardedHost = request.headers.get("x-forwarded-host");
  const baseOrigin =
    process.env.NODE_ENV !== "development" && forwardedHost ? `https://${forwardedHost}` : origin;

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${baseOrigin}${target}`);
  }

  if (oauthError || !searchParams.has("next")) {
    return NextResponse.redirect(`${baseOrigin}/login?erro=oauth`);
  }

  return NextResponse.redirect(
    target === "/redefinir-senha" ? `${baseOrigin}/login?erro=link` : `${baseOrigin}/confirmar-email?erro=link`,
  );
}
