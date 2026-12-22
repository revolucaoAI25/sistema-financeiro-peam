import type { NextRequest } from "next/server";
import { linhas } from "@/lib/dados";
import { data, digitos, documento, reais, semAcento } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";

/** Clientes e notas para a busca geral. As telas são achadas no próprio navegador. */
export async function GET(req: NextRequest) {
  if (!(await usuarioAtual())) return new Response("Não autorizado", { status: 401 });
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return Response.json([]);
  const db = await banco(), termos = semAcento(q).split(/\s+/).filter(Boolean), n = digitos(q);
  const [clientes, notas] = await Promise.all([
    db.from("clientes").select("id, nome, documento, ativo").order("nome").limit(1000).then((r) => linhas<{ id: string; nome: string; documento: string | null; ativo: boolean }>(r)),
    /^\d{1,8}$/.test(q) ? db.from("v_notas").select("id, numero, cliente, cliente_id, valor, emissao").eq("numero", q).order("emissao", { ascending: false }).limit(3).then((r) => linhas<{ numero: string; cliente: string; cliente_id: string; valor: number; emissao: string }>(r)) : [],
  ]);
  return Response.json([
    ...clientes.filter((c) => termos.every((t) => semAcento(c.nome).includes(t)) || (n.length > 3 && digitos(c.documento).includes(n))).slice(0, 7).map((c) => ({ href: `/clientes/${c.id}`, texto: c.nome, detalhe: [documento(c.documento), !c.ativo && "Arquivado"].filter(Boolean).join(" · ") || "Cliente" })),
    ...notas.map((x) => ({ href: `/clientes/${x.cliente_id}`, texto: `Nota ${x.numero}`, detalhe: `${x.cliente} · ${reais(x.valor)} · ${data(x.emissao)}` })),
  ]);
}
