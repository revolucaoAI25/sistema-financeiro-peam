import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { cache } from "react";
import { CHAVE_PUBLICA, URL_SUPABASE } from "./ambiente";

/** Cliente com a sessão da pessoa logada: toda consulta passa pelas permissões do banco (RLS). */
export const banco = cache(async () => {
  const jar = await cookies();
  return createServerClient(URL_SUPABASE, CHAVE_PUBLICA, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (lista) => {
        try {
          lista.forEach(({ name, value, options }) => jar.set(name, value, options));
        } catch {
          // Em páginas os cookies são só leitura; o proxy renova a sessão.
        }
      },
    },
  });
});

/** Ignora as permissões. Só para criar usuários e para a rotina diária. */
export function bancoServico() {
  const chave = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!chave) throw new Error("Falta configurar SUPABASE_SECRET_KEY no servidor.");
  return createClient(URL_SUPABASE, chave, { auth: { persistSession: false, autoRefreshToken: false } });
}
