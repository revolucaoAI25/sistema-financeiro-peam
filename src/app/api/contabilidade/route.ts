import JSZip from "jszip";
import type { NextRequest } from "next/server";
import { contas, todas } from "@/lib/dados";
import { fimDoMes, lerMes, nomeArquivo } from "@/lib/formato";
import { gerarComissoes, gerarDespesas, gerarEspelho, gerarNotasAbertas, gerarReceita } from "@/lib/planilhas/gerar";
import { usuarioAtual } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";

export const maxDuration = 120;

/** Pacote mensal: planilhas, extratos OFX importados e PDFs das notas do mês. */
export async function GET(req: NextRequest) {
  if (!(await usuarioAtual())) return new Response("Entre no sistema para baixar.", { status: 401 });
  const mes = lerMes(req.nextUrl.searchParams.get("mes") ?? undefined);
  const fim = fimDoMes(mes);
  const db = await banco();
  const zip = new JSZip();
  const [lista, planilhas] = await Promise.all([contas(), Promise.all([gerarReceita(mes), gerarDespesas(mes), gerarComissoes(mes), gerarNotasAbertas()])]);
  planilhas.forEach((a) => zip.file(a.nome, a.conteudo));
  const faltas: string[] = [];
  for (const conta of lista.filter((x) => x.ativo && x.data_saldo <= fim)) {
    const e = await gerarEspelho(conta, mes);
    zip.file(e.nome, e.conteudo);
    const { data: arquivos } = await db.storage.from("documentos").list(`extratos/${conta.id}`, { limit: 1000 });
    const doMes = (arquivos ?? []).filter((a) => { const [de, ate] = a.name.split("_"); return de <= fim && ate >= mes; });
    for (const a of doMes) {
      const { data } = await db.storage.from("documentos").download(`extratos/${conta.id}/${a.name}`);
      if (data) zip.file(`extratos/${nomeArquivo(conta.nome)}-${a.name.split("_").slice(0, 2).join("-a-")}.${a.name.split(".").pop()}`, await data.arrayBuffer());
      else faltas.push(`Extrato ${a.name} de ${conta.nome}`);
    }
  }
  const notas = await todas<{ numero: string; arquivo: string | null }>((a, b) => db.from("notas").select("numero, arquivo").gte("emissao", mes).lte("emissao", fim).eq("cancelada", false).order("numero").order("id").range(a, b));
  const comPdf = notas.filter((n) => n.arquivo);
  for (let i = 0; i < comPdf.length; i += 6) {
    await Promise.all(comPdf.slice(i, i + 6).map(async (n) => {
      const { data } = await db.storage.from("documentos").download(n.arquivo!);
      if (data) zip.file(`notas/NF-${nomeArquivo(n.numero)}.pdf`, await data.arrayBuffer());
      else faltas.push(`PDF da nota ${n.numero}`);
    }));
  }
  if (faltas.length) zip.file("LEIA-ME - arquivos que faltaram.txt", `Não foi possível incluir:\r\n${faltas.join("\r\n")}`);
  return new Response(await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" }), { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="contabilidade-${mes.slice(0, 7)}.zip"`, "cache-control": "no-store" } });
}
