import type { Metadata } from "next";
import { BotaoAcao, Dialogo, Filtro, SeletorMes } from "@/componentes/interativo";
import { Abas, Alerta, BotaoLink, Cabecalho, Cartao, Etiqueta, Numero, Vazio } from "@/componentes/ui";
import { categorias, configuracao, contas, todas, uma } from "@/lib/dados";
import { pendentesDa } from "@/lib/extrato-servidor";
import { centavos, data, documento, fimDoMes, lerMes, mesDe, nomeMes, reais, soma, somaDias } from "@/lib/formato";
import { exigirUsuario, podeLancar } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import { chaveProposta, propor } from "@/lib/propostas";
import { GRUPOS } from "@/lib/rotulos";
import type { Movimento } from "@/lib/tipos";
import { desfazerConciliacao } from "./acoes";
import { Propostas } from "./propostas";
import { Resolver } from "./resolver";

export const metadata: Metadata = { title: "Extrato do banco" };
type Linha = { id: string; conta_id: string; data: string; valor: number; historico: string; ignorado: boolean; motivo: string | null; movimentos: Pick<Movimento, "id" | "favorecido" | "descricao" | "data" | "valor">[] };

export default async function Pagina({ searchParams }: PageProps<"/conciliacao">) {
  const p = await searchParams;
  const aba = ["mes", "sobrando"].includes(String(p.aba)) ? String(p.aba) : "pendentes";
  const [u, db, lista, cats, cfg] = [await exigirUsuario(), await banco(), await contas(), await categorias(), await configuracao()];
  const bancarias = lista.filter((x) => x.ativo && x.tipo !== "caixa");
  const conta = bancarias.find((x) => x.id === p.conta) ?? bancarias.find((x) => x.pendentes > 0) ?? bancarias[0];
  if (!conta) return <><Cabecalho titulo="Extrato do banco" /><Cartao><Vazio acao={<BotaoLink href="/configuracoes?aba=contas">Cadastrar conta</BotaoLink>}>Cadastre a conta do banco para importar o extrato.</Vazio></Cartao></>;
  const ultima = uma<{ data: string }>(await db.from("extrato_linhas").select("data").eq("conta_id", conta.id).order("data", { ascending: false }).limit(1).maybeSingle());
  const mes = lerMes(p.mes, ultima ? mesDe(ultima.data) : undefined);
  const fim = fimDoMes(mes);
  const [linhas, movimentos, abertas] = await Promise.all([
    todas<Linha>((a, b) => db.from("extrato_linhas").select("*, movimentos(id, favorecido, descricao, data, valor)").eq("conta_id", conta.id).order("data").order("id").range(a, b)),
    todas<Movimento>((a, b) => db.from("movimentos").select("*").eq("conta_id", conta.id).is("extrato_linha_id", null).order("data").order("id").range(a, b)),
    todas<{ id: string; descricao: string; valor: number; vencimento: string }>((a, b) => db.from("despesas").select("id, descricao, valor, vencimento").is("pago_em", null).order("vencimento").order("id").range(a, b)),
  ]);
  const { linhas: pendentes, contexto } = await pendentesDa(db, conta);
  const propostas = propor(pendentes, contexto);
  const doMes = linhas.filter((l) => l.data >= mes && l.data <= fim);
  const resolvidas = doMes.filter((l) => l.ignorado || l.movimentos.length);
  const sobrando = movimentos.filter((m) => m.data >= mes && m.data <= fim);
  const importadoAte = linhas.at(-1)?.data;
  const contasSelecao = lista.filter((x) => x.ativo && x.tipo !== "custas");
  const pode = podeLancar(u);
  const totalBanco = soma(doMes.filter((l) => !l.ignorado), (l) => l.valor);
  const totalLancado = centavos(soma(sobrando, (m) => m.valor) + soma(doMes.flatMap((l) => l.movimentos), (m) => m.valor));
  return (
    <>
      <Cabecalho titulo="Extrato do banco" descricao="Suba o extrato e diga o que é cada linha. O que já estava lançado o sistema casa sozinho.">
        <SeletorMes mes={mes} />
        {bancarias.length > 1 && <Filtro nome="conta" rotulo="Conta" valor={conta.id} opcoes={Object.fromEntries(bancarias.map((x) => [x.id, x.nome]))} />}
        {pode && <BotaoLink estilo="primario" href="/subir">Subir extrato</BotaoLink>}
      </Cabecalho>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Numero rotulo="Linhas a resolver" valor={pendentes.length} detalhe={importadoAte ? `Extrato importado até ${data(importadoAte)}` : "Nenhum extrato importado"} tom={pendentes.length ? undefined : importadoAte ? "ok" : undefined} />
        <Numero rotulo={`Conciliadas em ${nomeMes(mes).toLowerCase()}`} valor={`${resolvidas.length} de ${doMes.length}`} />
        <Numero rotulo="Variação no banco" valor={reais(totalBanco)} detalhe="Sem a aplicação automática" />
        <Numero rotulo="Variação lançada" valor={reais(totalLancado)} detalhe={!doMes.length ? undefined : totalLancado === totalBanco ? "Bate com o banco" : `Diferença de ${reais(centavos(totalBanco - totalLancado))}`} tom={doMes.length ? (totalLancado === totalBanco ? "ok" : "perigo") : undefined} />
      </div>
      <Abas atual={aba} itens={[{ id: "pendentes", texto: "A resolver", total: pendentes.length, href: `?aba=pendentes&conta=${conta.id}&mes=${mes.slice(0, 7)}` }, { id: "sobrando", texto: "Lançado, mas fora do banco", total: sobrando.length, href: `?aba=sobrando&conta=${conta.id}&mes=${mes.slice(0, 7)}` }, { id: "mes", texto: "Resolvidas no mês", total: resolvidas.length, href: `?aba=mes&conta=${conta.id}&mes=${mes.slice(0, 7)}` }]} />
      {aba === "pendentes" && (pendentes.length ? (
        <Propostas key={pendentes.map((l) => l.id).join()} conta_id={conta.id} podeLancar={pode} custas={conta.tipo === "custas"}
          clientes={contexto.clientes.map((x) => ({ valor: x.id, texto: x.nome, detalhe: documento(x.documento) || undefined }))}
          categorias={cats.filter((x) => x.ativo).map((x) => ({ valor: x.id, texto: x.nome, detalhe: GRUPOS[x.grupo] }))}
          linhas={pendentes.map((l) => {
            const s = propostas.get(l.id);
            const inicial = s?.tipo === "receber" ? new URLSearchParams({ linha: l.id, cliente: s.cliente_id, ...(s.contrato_id && { contrato: s.contrato_id }), ...(s.titulo_id && { titulo: s.titulo_id }) }).toString() : undefined;
            return {
              ...l, proposta: s ? { tipo: s.tipo, texto: s.texto, motivo: s.motivo, confianca: s.confianca, chave: chaveProposta(s), cliente_id: s.tipo === "receber" ? s.cliente_id : undefined, sem_contrato: s.tipo === "receber" && !s.contrato_id } : null,
              resolver: pode && <Dialogo botao="Outra opção" titulo="O que é esta linha?" pequeno estilo="discreto" largo><Resolver linha={l} lancar={inicial} livres={movimentos.filter((m) => m.data >= somaDias(l.data, -45) && m.data <= somaDias(l.data, 45))} abertas={abertas} categorias={cats} contas={contasSelecao} parceiro={cfg.parceiro_nome} /></Dialogo>,
            };
          })} />
      ) : <Cartao><Vazio acao={pode && !importadoAte && <BotaoLink estilo="primario" href="/subir">Subir extrato</BotaoLink>}>{importadoAte ? "Tudo que está no banco já tem lançamento." : "Suba o extrato do banco para começar. Serve OFX, PDF, CSV ou Excel."}</Vazio></Cartao>)}
      {aba === "sobrando" && <>{sobrando.length > 0 && importadoAte && <div className="mb-3"><Alerta>Se o extrato do mês já foi importado inteiro, estes lançamentos podem estar com data, valor ou conta errados.</Alerta></div>}<Cartao semMargem>{sobrando.length ? <table className="tabela"><thead><tr><th>Data</th><th>Favorecido</th><th>Descrição</th><th className="num">Valor</th></tr></thead><tbody>{sobrando.map((m) => <tr key={m.id}><td className="tabular-nums">{data(m.data)}</td><td className="font-medium">{m.favorecido}</td><td className="text-texto">{m.descricao}</td><td className="num">{reais(m.valor)}</td></tr>)}</tbody></table> : <Vazio>Todo lançamento do mês tem linha correspondente no banco.</Vazio>}</Cartao></>}
      {aba === "mes" && <Cartao semMargem>{resolvidas.length ? <table className="tabela"><thead><tr><th>Data</th><th>Histórico do banco</th><th>Lançamento</th><th className="num">Valor</th><th /></tr></thead><tbody>{resolvidas.map((l) => <tr key={l.id}><td className="tabular-nums">{data(l.data)}</td><td>{l.historico}</td><td className="text-texto">{l.ignorado ? <Etiqueta>{l.motivo ?? "Ignorada"}</Etiqueta> : l.movimentos.map((m) => m.favorecido).join(", ")}</td><td className="num">{reais(l.valor)}</td><td className="num">{pode && <BotaoAcao acao={desfazerConciliacao} dados={{ id: l.id }} estilo="discreto">Desfazer</BotaoAcao>}</td></tr>)}</tbody></table> : <Vazio>Nada conciliado neste mês.</Vazio>}</Cartao>}
    </>
  );
}
