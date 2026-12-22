import { ArrowRight, Check, Plus, Upload } from "lucide-react";
import Link from "next/link";
import { GraficoMeses } from "@/componentes/grafico";
import { BotaoAcao } from "@/componentes/interativo";
import { BotaoLink, Cabecalho, Cartao, Numero, Vazio } from "@/componentes/ui";
import { contas, fechamentoDe, linhas, todas } from "@/lib/dados";
import { data, dataCurta, fimDoMes, hoje, mesAtual, nomeMes, reais, soma, somaDias, somaMes, plural } from "@/lib/formato";
import { resultados } from "@/lib/resultado";
import { exigirUsuario, podeLancar } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import type { Titulo } from "@/lib/tipos";
import { concluirTarefa } from "./tarefas/acoes";

export default async function Painel() {
  const [u, db] = [await exigirUsuario(), await banco()];
  const h = hoje(), mes = mesAtual(), anterior = somaMes(mes, -1);
  const contar = async (r: PromiseLike<{ count: number | null; error: { message: string } | null }>) => { const x = await r; if (x.error) throw new Error(x.error.message); return x.count ?? 0; };
  const [abertos, aPagar, tarefas, cs, serie, semNota, antecipadas, aEnviar, fechado, docs, totalClientes] = await Promise.all([
    todas<Titulo>((a, b) => db.from("v_titulos").select("id, cliente_id, cliente, saldo, vencimento, situacao, dias_atraso, ultima_cobranca, referencia").in("situacao", ["aberto", "parcial", "atrasado"]).order("vencimento").order("id").range(a, b)),
    todas<{ id: string; descricao: string; valor: number; vencimento: string }>((a, b) => db.from("despesas").select("id, descricao, valor, vencimento").is("pago_em", null).lte("vencimento", somaDias(h, 7)).order("vencimento").order("id").range(a, b)),
    db.from("tarefas").select("id, titulo, vencimento, link").is("concluida_em", null).lte("vencimento", somaDias(h, 7)).order("vencimento").limit(8).then((r) => linhas<{ id: string; titulo: string; vencimento: string; link: string | null }>(r)),
    contas(), resultados(somaMes(mes, -11), mes),
    contar(db.from("recebimentos").select("id", { count: "exact", head: true }).is("nota_id", null).eq("recibo", false).eq("conta_receita", true).eq("importado", false)),
    contar(db.from("v_titulos").select("id", { count: "exact", head: true }).eq("nota_antecipada", true).neq("emite_nota", false).is("nota_id", null).in("situacao", ["aberto", "parcial", "atrasado"]).lte("vencimento", fimDoMes(mes))),
    contar(db.from("v_titulos").select("id", { count: "exact", head: true }).not("nota_id", "is", null).is("enviado_em", null).in("situacao", ["aberto", "parcial", "atrasado"])),
    fechamentoDe(anterior),
    contar(db.from("documentos").select("id", { count: "exact", head: true }).lte("validade", somaDias(h, 15))),
    contar(db.from("clientes").select("id", { count: "exact", head: true })),
  ]);
  const atrasados = abertos.filter((t) => t.situacao === "atrasado");
  const doMes = abertos.filter((t) => t.situacao !== "atrasado" && t.vencimento <= fimDoMes(mes));
  const devedores = [...atrasados.reduce((m, t) => { const x = m.get(t.cliente_id) ?? { id: t.cliente_id, nome: t.cliente, valor: 0, dias: 0, cobrado: null as string | null }; x.valor += t.saldo; x.dias = Math.max(x.dias, t.dias_atraso); if (t.ultima_cobranca && (!x.cobrado || t.ultima_cobranca > x.cobrado)) x.cobrado = t.ultima_cobranca; return m.set(t.cliente_id, x); }, new Map<string, { id: string; nome: string; valor: number; dias: number; cobrado: string | null }>()).values()].sort((a, b) => b.valor - a.valor);
  const atual = serie.at(-1)!, passado = serie.at(-2)!;
  const conciliar = cs.reduce((t, x) => t + x.pendentes, 0);
  // Roteiro do mês que está sendo encerrado: o anterior até fechar, depois o atual.
  const alvo = fechado || !passado.receita ? mes : anterior, principal = cs.find((x) => x.ativo && x.tipo === "corrente");
  const [doExtrato, pacote] = await Promise.all([
    db.from("extrato_linhas").select("data, ignorado, movimentos(id)").eq("conta_id", principal?.id ?? "00000000-0000-0000-0000-000000000000").gte("data", alvo).lte("data", fimDoMes(alvo)).order("data", { ascending: false }).limit(1000).then((r) => linhas<{ data: string; ignorado: boolean; movimentos: { id: string }[] }>(r)),
    db.from("tarefas").select("id, concluida_em").eq("link", "/contabilidade").gte("vencimento", somaMes(alvo, 1)).lte("vencimento", fimDoMes(somaMes(alvo, 1))).limit(1).then((r) => linhas<{ id: string; concluida_em: string | null }>(r)),
  ]);
  const semPar = doExtrato.filter((l) => !l.ignorado && !l.movimentos.length).length, ma = alvo.slice(0, 7), notasFaltando = semNota + antecipadas;
  const completo = doExtrato.length > 0 && doExtrato[0].data >= somaDias(fimDoMes(alvo), -4);
  const roteiro = [
    { titulo: "Subir o extrato", texto: !doExtrato.length ? "Ainda não subiu" : completo ? "Mês inteiro no sistema" : `Subiu até ${dataCurta(doExtrato[0].data)}`, feito: completo, href: "/subir" },
    { titulo: "Conferir as linhas", texto: !doExtrato.length ? "Depois do extrato" : semPar ? `${plural(semPar, "linha", "linhas")} a confirmar` : "Tudo identificado", feito: doExtrato.length > 0 && !semPar, href: `/conciliacao?mes=${ma}` },
    { titulo: "Notas e recibos", texto: notasFaltando ? `${plural(notasFaltando, "nota falta", "notas faltam")}` : "Nenhuma pendente", feito: !notasFaltando, href: "/notas" },
    { titulo: "Fechar comissões", texto: alvo === anterior ? "Conferir e fechar" : "No começo do próximo mês", feito: false, href: `/fechamento?mes=${ma}` },
    { titulo: "Enviar à contabilidade", texto: pacote[0]?.concluida_em ? "Enviado" : "Baixar o pacote", feito: !!pacote[0]?.concluida_em, href: `/contabilidade?mes=${ma}` },
  ];
  const passo = roteiro.findIndex((r) => !r.feito);
  const n = (q: number, um: string, varios: string) => (q === 1 ? `1 ${um}` : `${q} ${varios}`);
  const fila = [
    antecipadas > 0 && { texto: `${n(antecipadas, "nota", "notas")} a emitir antes do pagamento`, href: "/notas" }, semNota > 0 && { texto: `${n(semNota, "recebimento", "recebimentos")} sem nota ou recibo`, href: "/notas" },
    aEnviar > 0 && { texto: `${n(aEnviar, "nota emitida", "notas emitidas")} e ainda não enviada${aEnviar > 1 ? "s" : ""}`, href: "/notas?aba=enviar" }, conciliar > 0 && { texto: `${n(conciliar, "linha", "linhas")} do extrato para conciliar`, href: "/conciliacao" },
    !fechado && passado.receita > 0 && { texto: `Fechar ${nomeMes(anterior).toLowerCase()} e calcular as comissões`, href: "/fechamento" }, docs > 0 && { texto: `${n(docs, "certidão ou documento vencendo", "certidões ou documentos vencendo")}`, href: "/clientes" },
  ].filter((x): x is { texto: string; href: string } => !!x);
  if (!totalClientes) return (
    <><Cabecalho titulo={`Olá, ${u.nome.split(" ")[0]}`} descricao="O sistema está vazio. Estes passos deixam tudo pronto para o primeiro lançamento." />
      <Cartao className="max-w-2xl" semMargem><ol className="divide-y divide-linha/70">{([["Contas do banco e saldo inicial", "/configuracoes?aba=contas"], ["Equipe, salários e caixinhas", "/configuracoes?aba=equipe"], ["Dados do escritório e mensagens", "/configuracoes?aba=escritorio"], ["Despesas fixas de todo mês", "/pagar?aba=fixas"], ["Primeiro cliente e contrato", "/clientes/novo"]] as const).map(([t, l], i) => <li key={l}><Link href={l} className="flex items-center gap-3 px-4 py-3.5 text-sm hover:bg-fundo"><span className="w-5 text-apagado tabular-nums">{i + 1}.</span><span className="flex-1 font-medium">{t}</span><ArrowRight size={16} className="text-apagado" /></Link></li>)}</ol></Cartao></>
  );
  return (
    <>
      <Cabecalho titulo={`Olá, ${u.nome.split(" ")[0]}`} descricao={new Date(`${h}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}>
        {podeLancar(u) && <><BotaoLink href="/subir"><Upload size={16} /> Subir arquivos</BotaoLink><BotaoLink estilo="primario" href="/lancar"><Plus size={16} /> Lançar recebimento</BotaoLink></>}
      </Cabecalho>
      <section className="cartao mb-5 px-4 py-4">
        <h2 className="mb-3 text-[15px] font-semibold">Roteiro de {nomeMes(alvo).toLowerCase()}</h2>
        <ol className="grid gap-1 md:grid-cols-5">{roteiro.map((r, i) => (
          <li key={r.titulo}><Link href={r.href} className={`flex items-start gap-3 rounded-lg p-2.5 hover:bg-suave ${i === passo ? "bg-marca-claro" : ""}`}>
            <span className={`grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold ${r.feito ? "bg-ok-claro text-ok" : i === passo ? "bg-marca text-white" : "bg-suave text-texto"}`}>{r.feito ? <Check size={15} aria-label="Feito" /> : i + 1}</span>
            <span className="min-w-0 text-sm"><span className="block font-medium">{r.titulo}</span><span className="block text-[13px] text-texto">{r.texto}</span></span>
          </Link></li>
        ))}</ol>
      </section>
      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Numero rotulo={`Receita de ${nomeMes(mes).split(" ")[0].toLowerCase()}`} valor={reais(atual.receita)} detalhe={`${nomeMes(anterior).split(" ")[0]}: ${reais(passado.receita)}`} href="/receita" />
        <Numero rotulo="A receber até o fim do mês" valor={reais(soma(doMes, (t) => t.saldo))} detalhe={plural(doMes.length, "parcela", "parcelas")} href="/receber?aba=avencer" />
        <Numero rotulo="Em atraso" valor={reais(soma(atrasados, (t) => t.saldo))} tom={atrasados.length ? "perigo" : undefined} detalhe={atrasados.length ? n(devedores.length, "cliente", "clientes") : "Ninguém devendo"} href="/receber" />
        <Numero rotulo="A pagar em 7 dias" valor={reais(soma(aPagar, (d) => d.valor))} detalhe={`Saldo nas contas: ${reais(soma(cs.filter((x) => x.ativo && x.tipo !== "custas"), (x) => x.saldo))}`} href="/pagar" />
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_24rem]">
        <div className="min-w-0 space-y-5">
          <Cartao titulo="Receita e despesas, últimos 12 meses" acoes={<Link className="elo text-sm" href="/resultado">Ver resultado</Link>}><GraficoMeses dados={serie} /></Cartao>
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <Cartao titulo="Quem está devendo" semMargem acoes={devedores.length > 0 && <Link className="elo text-sm" href="/receber">Cobrar</Link>}>{devedores.length ? <table className="tabela"><tbody>{devedores.slice(0, 6).map((d) => <tr key={d.id}><td><Link className="elo" href={`/clientes/${d.id}?aba=parcelas`}>{d.nome}</Link><span className="block text-xs text-apagado">{n(d.dias, "dia", "dias")} · {d.cobrado ? `cobrado em ${dataCurta(d.cobrado)}` : "ainda não cobrado"}</span></td><td className="num font-medium">{reais(d.valor)}</td></tr>)}</tbody></table> : <Vazio>Nenhum pagamento atrasado.</Vazio>}</Cartao>
            <Cartao titulo="Próximas contas a pagar" semMargem acoes={<Link className="elo text-sm" href="/pagar">Ver todas</Link>}>{aPagar.length ? <table className="tabela"><tbody>{aPagar.slice(0, 6).map((d) => <tr key={d.id}><td>{d.descricao}<span className={`block text-xs ${d.vencimento < h ? "text-perigo" : "text-apagado"}`}>{d.vencimento < h ? "Venceu" : "Vence"} em {data(d.vencimento)}</span></td><td className="num font-medium">{reais(d.valor)}</td></tr>)}</tbody></table> : <Vazio>Nada vence nos próximos 7 dias.</Vazio>}</Cartao>
          </div>
        </div>
        <div className="space-y-5">
          <Cartao titulo="Para resolver" semMargem>{fila.length ? <ul className="divide-y divide-linha/70">{fila.map((f) => <li key={f.texto}><Link href={f.href} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-fundo">{f.texto}<ArrowRight size={16} className="shrink-0 text-apagado" /></Link></li>)}</ul> : <Vazio>Tudo em dia.</Vazio>}</Cartao>
          <Cartao titulo="Tarefas da semana" semMargem acoes={<Link className="elo text-sm" href="/tarefas">Ver todas</Link>}>{tarefas.length ? <ul className="divide-y divide-linha/70">{tarefas.map((t) => <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"><span>{t.link ? <Link className="hover:underline" href={t.link}>{t.titulo}</Link> : t.titulo}<span className={`block text-xs ${t.vencimento < h ? "text-perigo" : "text-apagado"}`}>{data(t.vencimento)}</span></span>{podeLancar(u) && <BotaoAcao acao={concluirTarefa} dados={{ id: t.id, feita: "true" }}>Concluir</BotaoAcao>}</li>)}</ul> : <Vazio>Nenhuma tarefa até {dataCurta(somaDias(h, 7))}.</Vazio>}</Cartao>
          <Cartao titulo="Saldos" semMargem><table className="tabela"><tbody>{cs.filter((x) => x.ativo).map((x) => <tr key={x.id}><td><Link className="elo" href={`/contas?conta=${x.id}`}>{x.nome}</Link></td><td className="num font-medium">{reais(x.saldo)}</td></tr>)}</tbody></table>{!cs.length && <Vazio acao={<BotaoLink pequeno href="/configuracoes?aba=contas">Cadastrar</BotaoLink>}>Nenhuma conta cadastrada.</Vazio>}</Cartao>
        </div>
      </div>
    </>
  );
}
