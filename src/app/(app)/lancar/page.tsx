import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { deFatias } from "@/lib/fatias";
import { Alerta, BotaoLink, Cabecalho, Vazio } from "@/componentes/ui";
import { caixinhas, contas, equipe, parametrosDo, recebimento, todas, uma } from "@/lib/dados";
import { data as fdata, decimal, hoje, mesDe, nomeMes, reais } from "@/lib/formato";
import { pessoas, potes } from "@/lib/pessoas";
import { exigirUsuario, podeLancar } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import type { Contrato, Titulo } from "@/lib/tipos";
import { FormularioRecebimento, type Inicial, type NotaAberta } from "./formulario";

export const metadata: Metadata = { title: "Lançar recebimento" };

export default async function Pagina({ searchParams }: PageProps<"/lancar">) {
  const p = await searchParams;
  const texto = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
  const u = await exigirUsuario();
  if (!podeLancar(u)) return <Vazio>Seu usuário só consulta. Peça ao administrador para lançar.</Vazio>;
  const db = await banco();
  const editando = texto("id") ? await recebimento(texto("id")) : null;
  if (texto("id") && !editando) notFound();
  const [clientes, contratos, titulos, notas, listaContas, eq, cx, linha] = await Promise.all([
    todas<{ id: string; nome: string; documento: string | null; area: string; ativo: boolean }>((a, b) => db.from("clientes").select("id, nome, documento, area, ativo").order("nome").order("id").range(a, b)),
    todas<Contrato>((a, b) => db.from("contratos").select("*, contrato_distribuicao(*), contrato_repasses(*)").order("criado_em", { ascending: false }).order("id").range(a, b)),
    todas<Titulo>((a, b) => db.from("v_titulos").select("id, cliente_id, contrato_id, referencia, vencimento, saldo, situacao, nota_id, nota_numero").in("situacao", ["aberto", "parcial", "atrasado"]).order("vencimento").order("id").range(a, b)),
    todas<NotaAberta>((a, b) => db.from("v_notas").select("id, cliente_id, numero, valor, emissao").in("situacao", ["em_aberto", "parcial"]).order("emissao").order("id").range(a, b)),
    contas(), equipe(), caixinhas(),
    texto("linha") ? db.from("extrato_linhas").select("*").eq("id", texto("linha")).maybeSingle().then((r) => uma<{ id: string; conta_id: string; data: string; valor: number; historico: string }>(r)) : null,
  ]);
  const ativas = listaContas.filter((x) => x.ativo && x.tipo !== "custas");
  if (!ativas.length) return <Vazio acao={<BotaoLink href="/configuracoes?aba=contas">Cadastrar conta</BotaoLink>}>Cadastre primeiro a conta bancária do escritório.</Vazio>;

  const par = await parametrosDo(mesDe(editando?.data ?? linha?.data ?? hoje()));
  let inicial: Inicial;
  if (editando) {
    const r = editando;
    inicial = {
      id: r.id, cliente_id: r.cliente_id, contrato_id: r.contrato_id ?? "", titulo_id: r.titulo_id ?? "", conta_id: r.conta_id, data: r.data, valor: decimal(r.valor), area: r.area, classificacao: r.classificacao, forma: r.forma,
      comprovante: r.nota_id ? "nota" : r.recibo ? "recibo" : "depois", nota_id: r.nota_id ?? "", nota_numero: r.notas?.numero ?? "", competencia: r.competencia === mesDe(r.data) ? "" : r.competencia, conta_receita: r.conta_receita, conta_comissao: r.conta_comissao, observacao: r.observacao ?? "",
      dist: deFatias(r.recebimento_distribuicao), repasses: r.recebimento_repasses.map((x) => ({ favorecido: x.favorecido, tipo: "fixo" as const, percentual: "", valor: decimal(x.valor), apos_imposto: true, abate_base: x.abate_base, gera_pagamento: true })),
    };
    if (r.titulo_id && !titulos.some((t) => t.id === r.titulo_id)) {
      const t = uma<Titulo>(await db.from("v_titulos").select("*").eq("id", r.titulo_id).maybeSingle());
      if (t) titulos.unshift(t);
    }
    // Ao editar, a parcela volta a dever o que este recebimento tinha quitado.
    const t = titulos.find((x) => x.id === r.titulo_id);
    if (t) t.saldo = Math.round((t.saldo + r.valor) * 100) / 100;
  } else {
    const titulo = titulos.find((t) => t.id === texto("titulo"));
    const contrato = contratos.find((k) => k.id === (titulo?.contrato_id ?? texto("contrato")));
    const cliente = clientes.find((x) => x.id === (titulo?.cliente_id ?? contrato?.cliente_id ?? texto("cliente")));
    inicial = {
      cliente_id: cliente?.id ?? "", contrato_id: contrato?.id ?? "", titulo_id: titulo?.id ?? "", conta_id: linha?.conta_id ?? ativas[0].id, data: linha?.data ?? (/^20\d\d-\d\d-\d\d$/.test(texto("data")) ? texto("data") : hoje()), valor: linha ? decimal(linha.valor) : titulo ? decimal(titulo.saldo) : "",
      area: contrato?.area ?? cliente?.area ?? "privado", classificacao: contrato?.classificacao ?? "honorarios", forma: contrato?.forma ?? "pix", comprovante: contrato && !contrato.emite_nota ? "recibo" : "nota", nota_id: titulo?.nota_id ?? "", nota_numero: titulo?.nota_numero ?? "",
      competencia: "", conta_receita: true, conta_comissao: true, observacao: "", dist: deFatias(contrato?.contrato_distribuicao ?? []),
      repasses: (contrato?.contrato_repasses ?? []).map((r) => ({ ...r, percentual: r.percentual ? String(Math.round(r.percentual * 1e4) / 100).replace(".", ",") : "", valor: r.valor ? decimal(r.valor) : "" })),
      linha_id: linha?.id, linha_texto: linha ? `${fdata(linha.data)} · ${reais(linha.valor)} · ${linha.historico}` : undefined,
    };
  }
  const usados = inicial.dist.map((d) => d.quem.slice(2));
  const fechado = editando && uma<{ id: string }>(await db.from("fechamentos").select("id").eq("competencia", editando.competencia).maybeSingle());
  return (
    <>
      <Cabecalho titulo={editando ? "Editar recebimento" : "Lançar recebimento"} descricao={editando ? undefined : "Um lançamento só: dá baixa na parcela, entra no caixa, vincula a nota e já separa a parte de cada advogado."} voltar={editando ? { href: `/receita?mes=${editando.competencia.slice(0, 7)}`, texto: "Receita do mês" } : undefined} />
      {fechado && <div className="mb-4"><Alerta>{nomeMes(editando!.competencia)} já está fechado. Para alterar, o administrador precisa reabrir o fechamento.</Alerta></div>}
      <FormularioRecebimento key={texto("t") + inicial.cliente_id + (inicial.id ?? "") + (inicial.linha_id ?? "")} inicial={inicial}
        clientes={clientes.filter((x) => x.ativo || x.id === inicial.cliente_id)} contratos={contratos} titulos={titulos} notas={notas}
        contas={ativas} equipe={pessoas(eq, usados).map((x) => ({ ...x, reserva: eq.find((e) => e.id === x.id)!.aplica_reserva }))} caixinhas={potes(cx)} parametros={par} />
    </>
  );
}
