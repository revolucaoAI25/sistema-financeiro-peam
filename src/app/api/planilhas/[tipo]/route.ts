import type { NextRequest } from "next/server";
import { lerMes } from "@/lib/formato";
import { contaPorId, gerarComissoes, gerarDespesas, gerarEspelho, gerarNotasAbertas, gerarReceita, type Arquivo } from "@/lib/planilhas/gerar";
import { usuarioAtual } from "@/lib/sessao";

export const maxDuration = 60;

export async function GET(req: NextRequest, { params }: RouteContext<"/api/planilhas/[tipo]">) {
  if (!(await usuarioAtual())) return new Response("Entre no sistema para baixar.", { status: 401 });
  const { tipo } = await params;
  const mes = lerMes(req.nextUrl.searchParams.get("mes") ?? undefined);
  let arquivo: Arquivo | undefined;
  if (tipo === "receita") arquivo = await gerarReceita(mes);
  else if (tipo === "despesas") arquivo = await gerarDespesas(mes);
  else if (tipo === "comissoes") arquivo = await gerarComissoes(mes);
  else if (tipo === "notas-abertas") arquivo = await gerarNotasAbertas();
  else if (tipo === "espelho") {
    const conta = await contaPorId(req.nextUrl.searchParams.get("conta") ?? "");
    if (conta) arquivo = await gerarEspelho(conta, mes);
  }
  if (!arquivo) return new Response("Planilha não encontrada.", { status: 404 });
  return new Response(new Uint8Array(arquivo.conteudo), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${arquivo.nome}"`, "cache-control": "no-store" } });
}
