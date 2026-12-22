import clsx from "clsx";
import type { Metadata } from "next";
import Link from "next/link";
import { BotaoAcao, Busca, Dialogo, Formulario, Imprimir } from "@/componentes/interativo";
import { Alerta, BotaoLink, Cabecalho, Campo, Cartao, Etiqueta, Moeda, Numero, Selecao, Texto, Vazio } from "@/componentes/ui";
import { configuracao, contas, todas, uma } from "@/lib/dados";
import { centavos, data, decimal, hoje, reais, semAcento, soma } from "@/lib/formato";
import { linkWhatsapp } from "@/lib/mensagens";
import { TIPOS_CUSTA } from "@/lib/rotulos";
import { exigirUsuario, podeLancar } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import type { Cliente } from "@/lib/tipos";
import { excluirCusta, salvarCusta } from "./acoes";

export const metadata: Metadata = { title: "Custas de clientes" };
type Custa = { id: string; cliente_id: string; conta_id: string; data: string; tipo: keyof typeof TIPOS_CUSTA; descricao: string; valor: number };
const entra = (t: string) => t === "adiantamento" || t === "reembolso";

export default async function Pagina({ searchParams }: PageProps<"/custas">) {
  const p = await searchParams;
  const [u, db, listaContas, cfg] = [await exigirUsuario(), await banco(), await contas(), await configuracao()];
  const id = typeof p.cliente === "string" ? p.cliente : "";
  const [saldos, clientes, cliente, extrato] = await Promise.all([
    todas<{ cliente_id: string; cliente: string; entrou: number; saiu: number; saldo: number; ultimo: string }>((a, b) => db.from("v_custas_saldo").select("*").order("cliente").order("cliente_id").range(a, b)),
    todas<{ id: string; nome: string }>((a, b) => db.from("clientes").select("id, nome").eq("ativo", true).order("nome").order("id").range(a, b)),
    id ? db.from("clientes").select("*").eq("id", id).maybeSingle().then((r) => uma<Cliente>(r)) : null,
    id ? todas<Custa>((a, b) => db.from("custas").select("*").eq("cliente_id", id).order("data").order("criado_em").order("id").range(a, b)) : [],
  ]);
  const ativas = [...listaContas.filter((x) => x.ativo)].sort((a, b) => Number(b.tipo === "custas") - Number(a.tipo === "custas"));
  const pode = podeLancar(u);
  const formulario = (d?: Custa) => (
    <Formulario acao={salvarCusta}>
      {d && <input type="hidden" name="id" value={d.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Cliente" className="sm:col-span-2"><Selecao name="cliente_id" required vazio="Escolha o cliente" opcoes={clientes.map((x) => ({ valor: x.id, texto: x.nome }))} defaultValue={d?.cliente_id ?? id} /></Campo>
        <Campo rotulo="Tipo"><Selecao name="tipo" opcoes={TIPOS_CUSTA} defaultValue={d?.tipo ?? "despesa"} /></Campo>
        <Campo rotulo="Conta"><Selecao name="conta_id" opcoes={ativas.map((x) => ({ valor: x.id, texto: x.nome }))} defaultValue={d?.conta_id} /></Campo>
        <Campo rotulo="Data"><Texto name="data" type="date" required defaultValue={d?.data ?? hoje()} /></Campo>
        <Campo rotulo="Valor"><Moeda name="valor" required defaultValue={d ? decimal(d.valor) : ""} /></Campo>
        <Campo rotulo="Descrição" className="sm:col-span-2"><Texto name="descricao" required placeholder="Ex.: Guia de custas, cópias, correio" defaultValue={d?.descricao} /></Campo>
      </div>
    </Formulario>
  );
  const novo = pode && <Dialogo botao="Lançar" titulo="Custas do cliente" estilo="primario">{formulario()}</Dialogo>;

  if (cliente) {
    const acumulado = extrato.reduce<number[]>((l, x) => [...l, centavos((l.at(-1) ?? 0) + (entra(x.tipo) ? x.valor : -x.valor))], []);
    const saldo = acumulado.at(-1) ?? 0;
    const resumo = [`Prestação de contas - ${cliente.nome}`, "", ...extrato.map((x) => `${data(x.data)}  ${x.descricao}: ${entra(x.tipo) ? "+" : "-"} ${reais(x.valor)}`), "", `Saldo: ${reais(saldo)}`, "", cfg.escritorio_nome].join("\n");
    return (
      <>
        <Cabecalho titulo="Prestação de contas" voltar={{ href: "/custas", texto: "Custas de clientes" }} descricao={<>{cliente.nome}<span className="hidden print:block">{cfg.escritorio_nome} · emitido em {data(hoje())}</span></>}>
          <Imprimir />{cliente.whatsapp && <a className="elo text-sm" target="_blank" rel="noopener" href={linkWhatsapp(cliente.whatsapp, resumo)}>Enviar por WhatsApp</a>}{novo}
        </Cabecalho>
        <div className="mb-5 grid gap-3 sm:grid-cols-3"><Numero rotulo="Recebido do cliente" valor={reais(soma(extrato.filter((x) => entra(x.tipo)), (x) => x.valor))} /><Numero rotulo="Gasto por conta dele" valor={reais(soma(extrato.filter((x) => !entra(x.tipo)), (x) => x.valor))} /><Numero rotulo="Saldo" valor={reais(saldo)} tom={saldo < 0 ? "perigo" : undefined} detalhe={saldo < 0 ? "O escritório adiantou; falta o cliente reembolsar" : "Ainda disponível para despesas"} /></div>
        <Cartao semMargem>{extrato.length ? (
          <table className="tabela"><thead><tr><th>Data</th><th>Descrição</th><th>Tipo</th><th className="num">Entrou</th><th className="num">Saiu</th><th className="num">Saldo</th><th className="nao-imprimir" /></tr></thead>
            <tbody>{extrato.map((x, i) => <tr key={x.id}><td className="tabular-nums">{data(x.data)}</td><td>{x.descricao}</td><td className="text-texto">{TIPOS_CUSTA[x.tipo]}</td><td className="num">{entra(x.tipo) ? reais(x.valor) : ""}</td><td className="num">{entra(x.tipo) ? "" : reais(x.valor)}</td><td className={clsx("num font-medium", acumulado[i] < 0 && "text-perigo")}>{reais(acumulado[i])}</td><td className="num nao-imprimir">{pode && <div className="flex justify-end gap-1"><Dialogo botao="Editar" titulo="Editar lançamento" pequeno estilo="discreto">{formulario(x)}</Dialogo><BotaoAcao acao={excluirCusta} dados={{ id: x.id }} estilo="discreto" confirmar="Excluir este lançamento?">Excluir</BotaoAcao></div>}</td></tr>)}</tbody></table>
        ) : <Vazio>Nenhum movimento de custas deste cliente.</Vazio>}</Cartao>
      </>
    );
  }
  const q = semAcento(String(p.q ?? ""));
  const lista = saldos.filter((s) => !q || semAcento(s.cliente).includes(q));
  const negativos = saldos.filter((s) => s.saldo < 0);
  return (
    <>
      <Cabecalho titulo="Custas de clientes" descricao="Dinheiro do cliente para guias, cópias e outras despesas do processo. Fica separado da receita do escritório.">{novo}</Cabecalho>
      {negativos.length > 0 && <div className="mb-4"><Alerta>{negativos.length === 1 ? `${negativos[0].cliente} deve ${reais(-negativos[0].saldo)} de custas.` : `${negativos.length} clientes devem ${reais(-soma(negativos, (s) => s.saldo))} de custas adiantadas pelo escritório.`}</Alerta></div>}
      <div className="mb-3"><Busca valor={String(p.q ?? "")} dica="Cliente" /></div>
      <Cartao semMargem>{lista.length ? (
        <table className="tabela"><thead><tr><th>Cliente</th><th>Último movimento</th><th className="num">Entrou</th><th className="num">Saiu</th><th className="num">Saldo</th><th /></tr></thead>
          <tbody>{lista.map((s) => <tr key={s.cliente_id}><td><Link className="elo" href={`?cliente=${s.cliente_id}`}>{s.cliente}</Link></td><td className="tabular-nums">{data(s.ultimo)}</td><td className="num">{reais(s.entrou)}</td><td className="num">{reais(s.saiu)}</td><td className={clsx("num font-medium", s.saldo < 0 && "text-perigo")}>{reais(s.saldo)}</td><td className="num">{s.saldo === 0 ? <Etiqueta tom="ok">Encerrado</Etiqueta> : <BotaoLink pequeno href={`?cliente=${s.cliente_id}`}>Prestar contas</BotaoLink>}</td></tr>)}</tbody>
          <tfoot><tr><td colSpan={4}>Total em poder do escritório</td><td className="num">{reais(soma(lista, (s) => s.saldo))}</td><td /></tr></tfoot></table>
      ) : <Vazio>Lance o adiantamento quando o cliente depositar para custas. O saldo vai baixando a cada despesa.</Vazio>}</Cartao>
    </>
  );
}
