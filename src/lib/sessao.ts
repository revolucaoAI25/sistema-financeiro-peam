import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { banco } from "./supabase/servidor";

export type Usuario = { id: string; nome: string; email: string; papel: "admin" | "auxiliar" | "leitura"; ativo: boolean };

export const usuarioAtual = cache(async (): Promise<Usuario | null> => {
  const db = await banco();
  const { data } = await db.auth.getUser();
  if (!data.user) return null;
  const { data: perfil } = await db.from("perfis").select("*").eq("id", data.user.id).maybeSingle();
  return perfil?.ativo ? perfil : null;
});

export async function exigirUsuario() {
  const u = await usuarioAtual();
  if (!u) redirect("/entrar?sem-acesso=1");
  return u;
}
export const podeLancar = (u: Usuario) => u.papel !== "leitura";
