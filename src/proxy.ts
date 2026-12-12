import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

const AUTH_PREFIXES = ["/sign-in", "/sign-up", "/login"];

export default clerkMiddleware(async (auth, req) => {
  const { userId } = await auth();
  const { pathname } = req.nextUrl;

  // Visitante sem sessão em "/" vê a página de vendas (URL continua "/").
  if (!userId && pathname === "/") {
    const landing = req.nextUrl.clone();
    landing.pathname = "/conheca";
    return NextResponse.rewrite(landing);
  }

  // Usuário já autenticado não precisa ver sign-in / sign-up / login.
  if (userId && AUTH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    const home = req.nextUrl.clone();
    home.pathname = "/";
    return NextResponse.redirect(home);
  }
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
