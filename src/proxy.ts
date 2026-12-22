import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { CHAVE_PUBLICA, URL_SUPABASE } from "@/lib/supabase/ambiente";

/** Renova a sessão e manda quem não entrou para a tela de login. A autorização de verdade está no banco. */
export async function proxy(request: NextRequest) {
  let resposta = NextResponse.next({ request });
  const supabase = createServerClient(URL_SUPABASE, CHAVE_PUBLICA, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (lista) => {
        lista.forEach(({ name, value }) => request.cookies.set(name, value));
        resposta = NextResponse.next({ request });
        lista.forEach(({ name, value, options }) => resposta.cookies.set(name, value, options));
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims && !request.nextUrl.pathname.startsWith("/entrar")) {
    const url = new URL("/entrar", request.url);
    if (request.method === "GET" && request.nextUrl.pathname !== "/") url.searchParams.set("voltar", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return resposta;
}

export const config = { matcher: ["/((?!_next/|api/rotina|favicon.ico|icon|apple-icon|.*\\.(?:svg|png|webp|ico|woff2)$).*)"] };
