"use server";

import { redirect } from "next/navigation";
import { banco } from "@/lib/supabase/servidor";

export async function entrar(_: { erro?: string }, form: FormData): Promise<{ erro?: string }> {
  const db = await banco();
  const { data, error } = await db.auth.signInWithPassword({ email: String(form.get("email") ?? "").trim(), password: String(form.get("senha") ?? "") });
  if (error) {
    if (error.status === 429) return { erro: "Muitas tentativas. Espere um minuto e tente de novo." };
    if (error.status && error.status < 500) return { erro: "E-mail ou senha incorretos." };
    return { erro: "O sistema não conseguiu falar com o banco de dados. Tente de novo em instantes." };
  }
  const { data: perfil } = await db.from("perfis").select("ativo").eq("id", data.user.id).maybeSingle();
  if (!perfil?.ativo) {
    await db.auth.signOut();
    return { erro: "Seu usuário ainda não foi liberado. Fale com o administrador." };
  }
  const voltar = String(form.get("voltar") ?? "");
  redirect(/^\/(?![/\\])/.test(voltar) ? voltar : "/");
}

export async function sair() {
  await (await banco()).auth.signOut();
  redirect("/entrar");
}
