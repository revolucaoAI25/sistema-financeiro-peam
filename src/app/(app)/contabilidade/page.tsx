import { CircleCheck, CircleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SeletorMes } from "@/componentes/interativo";
import { BotaoLink, Cabecalho, Cartao, estiloBotao } from "@/componentes/ui";
import { contas, despesasDoMes, fechamentoDe, linhas, recebimentosDoMes } from "@/lib/dados";
import { documentoValido, fimDoMes, lerMes, mesAtual, nomeMes, reais, soma, somaMes } from "@/lib/formato";
import { banco } from "@/lib/supabase/servidor";

export const metadata: Metadata = { title: "Contabilidade" };

export default async function Pagina({ searchParams }: PageProps<"/contabilidade">) {
  const mes = lerMes((await searchParams).mes, somaMes(mesAtual(), -1));
  const m = mes.slice(0, 7), fim = fimDoMes(mes);
  const db = await banco();
  const [rs, ds, fechado, cs, ext, notas] = await Promise.all([
    recebimentosDoMes(mes), despesasDoMes(mes), fechamentoDe(mes), contas(),
    db.from("extrato_linhas").select("conta_id, data, ignorado, movimentos(id)").gte("data", mes).lte("data", fim).limit(1000).then((r) => linhas<{ conta_id: string; data: string; ignorado: boolean; movimentos: { id: string }[] }>(r)),
    db.from("v_notas").select("id, arquivo, situacao").neq("situacao", "cancelada").gte("emissao", mes).lte("emissao", fim).limit(1000).then((r) => linhas<{ id: string; arquivo: string | null; situacao: string }>(r)),
  ]);
  const correntes = cs.filter((x) => x.ativo && x.tipo === "corrente");
  const semNota = rs.filter((r) => !r.nota_id && !r.recibo && r.conta_receita);
  const semDoc = rs.filter((r) => !documentoValido(r.clientes.documento ?? ""));
  const pendentes = ext.filter((l) => !l.ignorado && !l.movimentos.length).length;
  const abertas = ds.filter((d) => !d.pago_em);
  const semPdf = notas.filter((n) => !n.arquivo).length;
  const semExtrato = correntes.filter((x) => !ext.some((l) => l.conta_id === x.id));
  const itens = [
    { ok: rs.length > 0 && !semNota.length, titulo: "Receita com nota ou recibo", texto: !rs.length ? "Nenhum recebimento no mês." : semNota.length ? `${semNota.length} recebimentos sem nota ou recibo.` : `${rs.length} recebimentos, ${reais(soma(rs.filter((r) => r.conta_receita), (r) => r.valor))}.`, href: semNota.length ? "/notas" : `/receita?mes=${m}` },
    { ok: !semDoc.length, titulo: "CPF ou CNPJ dos clientes", texto: semDoc.length ? `Falta ou está errado em: ${[...new Set(semDoc.map((r) => r.clientes.nome))].slice(0, 4).join(", ")}.` : "Todos válidos.", href: semDoc.length ? `/clientes/${semDoc[0].cliente_id}/editar` : "/clientes" },
    { ok: !semExtrato.length && !pendentes, titulo: "Extrato importado e conciliado", texto: semExtrato.length ? `Falta importar: ${semExtrato.map((x) => x.nome).join(", ")}.` : pendentes ? `${pendentes} linhas sem conciliar.` : "Tudo que está no banco tem lançamento.", href: `/conciliacao?mes=${m}` },
    { ok: !abertas.length, titulo: "Despesas marcadas como pagas", texto: abertas.length ? `${abertas.length} despesas do mês ainda em aberto.` : `${ds.length} despesas pagas.`, href: `/pagar?aba=mes&mes=${m}` },
    { ok: !!fechado, titulo: "Salários e comissões", texto: fechado ? "Mês fechado." : "O mês ainda não foi fechado. O pacote leva uma prévia.", href: `/fechamento?mes=${m}` },
    { ok: !semPdf, titulo: "PDF das notas", texto: semPdf ? `${semPdf} notas sem o PDF anexado.` : notas.length ? `${notas.length} notas anexadas.` : "Nenhuma nota emitida no mês.", href: `/notas?aba=todas&mes=${m}` },
  ];
  const faltam = itens.filter((i) => !i.ok).length;
  return (
    <>
      <Cabecalho titulo="Contabilidade" descricao="Tudo que a contabilidade pede todo mês, num arquivo só."><SeletorMes mes={mes} /><a href={`/api/contabilidade?mes=${m}`} className={estiloBotao("primario")}>Baixar pacote de {nomeMes(mes).toLowerCase()}</a></Cabecalho>
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_22rem]">
        <Cartao titulo={faltam ? `Confira antes de enviar: ${faltam === 1 ? "falta 1 item" : `faltam ${faltam} itens`}` : "Tudo pronto para enviar"} semMargem>
          <ul className="divide-y divide-linha/70">{itens.map((i) => <li key={i.titulo} className="flex items-start gap-3 px-4 py-3">{i.ok ? <CircleCheck size={19} className="mt-0.5 shrink-0 text-ok" aria-label="Pronto" /> : <CircleAlert size={19} className="mt-0.5 shrink-0 text-aviso" aria-label="Pendente" />}<div className="min-w-0 flex-1 text-sm"><p className="font-medium">{i.titulo}</p><p className="text-texto">{i.texto}</p></div>{!i.ok && <BotaoLink pequeno href={i.href}>Resolver</BotaoLink>}</li>)}</ul>
        </Cartao>
        <Cartao titulo="O que vai no pacote">
          <ul className="space-y-2 text-sm">
            {([["Planilha de receita", `/api/planilhas/receita?mes=${m}`], ["Despesas do mês", `/api/planilhas/despesas?mes=${m}`], ["Salários e comissões", `/api/planilhas/comissoes?mes=${m}`], ["Notas em aberto", "/api/planilhas/notas-abertas"], ...cs.filter((x) => x.ativo).map((x) => [`Espelho: ${x.nome}`, `/api/planilhas/espelho?conta=${x.id}&mes=${m}`])] as [string, string][]).map(([t, h]) => <li key={h}><a className="elo" href={h}>{t}</a></li>)}
            <li className="text-texto">Extratos do banco que você subiu</li><li className="text-texto">PDFs das notas emitidas no mês</li>
          </ul>
          <p className="mt-4 text-sm text-texto">Se a contabilidade pedir o extrato em PDF, suba o PDF em vez do OFX: ele vai no pacote. <Link className="elo" href="/contas">Ver contas</Link></p>
        </Cartao>
      </div>
    </>
  );
}
