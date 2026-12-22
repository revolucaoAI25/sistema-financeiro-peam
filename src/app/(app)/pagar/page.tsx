import type { Metadata } from "next";
import { BotaoAcao, Busca, Dialogo, Formulario, SeletorMes } from "@/componentes/interativo";
import { Abas, BotaoLink, Cabecalho, Campo, Cartao, Etiqueta, Moeda, Numero, Selecao, Texto, Vazio } from "@/componentes/ui";
import { categorias, configuracao, contas, despesasDoMes, linhas, todas } from "@/lib/dados";
import { data, dataCurta, decimal, hoje, lerMes, mesAtual, nomeMes, reais, semAcento, soma, somaDias, plural } from "@/lib/formato";
import { GRUPOS, type Grupo } from "@/lib/rotulos";
import { exigirUsuario, podeLancar } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import type { Despesa } from "@/lib/tipos";
import { gerarMes } from "../receber/acoes";
import { desfazerPagamento, excluirDespesa, pagarDespesa, pagarVarias, situacaoRecorrente } from "./acoes";
import { FormularioDespesa, FormularioRecorrente, Varias, type Recorrente } from "./formularios";

export const metadata: Metadata = { title: "Contas a pagar" };

export default async function Pagina({ searchParams }: PageProps<"/pagar">) {
  const p = await searchParams;
  const mes = lerMes(p.mes);
  const aba = ["mes", "fixas"].includes(String(p.aba)) ? String(p.aba) : "abertas";
  const q = semAcento(String(p.q ?? ""));
  const [u, db] = [await exigirUsuario(), await banco()];
  const [doMes, abertas, cats, listaContas, cfg, fixas] = await Promise.all([
    despesasDoMes(mes), todas<Despesa>((a, b) => db.from("despesas").select("*, categorias(nome, grupo)").is("pago_em", null).order("vencimento").order("id").range(a, b)),
    categorias(), contas(), configuracao(), db.from("recorrentes").select("*").order("ativo", { ascending: false }).order("dia_vencimento").order("descricao").then((r) => linhas<Recorrente>(r)),
  ]);
  const saidas = listaContas.filter((x) => x.ativo && x.tipo !== "custas");
  const h = hoje();
  const pagas = doMes.filter((d) => d.pago_em);
  const vencidas = abertas.filter((d) => d.vencimento < h);
  const semana = abertas.filter((d) => d.vencimento >= h && d.vencimento <= somaDias(h, 7));
  const pode = podeLancar(u);
  const lista = (aba === "mes" ? doMes : abertas).filter((d) => !q || semAcento(`${d.descricao} ${d.fornecedor ?? ""} ${d.categorias.nome}`).includes(q));
  const grupos = (Object.keys(GRUPOS) as Grupo[]).filter((g) => doMes.some((d) => d.categorias.grupo === g));

  const tabela = (ds: Despesa[]) => (
    <table className="tabela">
      <thead><tr><th>{aba === "mes" ? "Data" : "Vencimento"}</th><th>Despesa</th><th>Categoria</th><th>Situação</th><th className="num">Valor</th><th /></tr></thead>
      <tbody>{ds.map((d) => (
        <tr key={d.id}>
          <td className="tabular-nums">{data(aba === "mes" ? (d.pago_em ?? d.vencimento) : d.vencimento)}</td>
          <td><span className="font-medium">{d.descricao}</span>{d.total_parcelas && ` (${d.parcela}/${d.total_parcelas})`}{d.fornecedor && d.fornecedor !== d.descricao && <span className="block text-xs text-apagado">{d.fornecedor}</span>}</td>
          <td className="text-texto">{d.categorias.nome}</td>
          <td>{d.pago_em ? <Etiqueta tom="ok">Paga em {dataCurta(d.pago_em)}</Etiqueta> : d.vencimento < h ? <Etiqueta tom="perigo">Vencida</Etiqueta> : d.vencimento === h ? <Etiqueta tom="aviso">Vence hoje</Etiqueta> : <Etiqueta>A pagar</Etiqueta>}</td>
          <td className="num font-medium">{reais(d.valor)}{d.valor_parceiro > 0 && <span className="block text-xs font-normal text-apagado">{reais(d.valor_parceiro)} do parceiro</span>}</td>
          <td className="num">{pode && (
            <div className="flex justify-end gap-1.5">
              {!d.pago_em && <Dialogo botao="Pagar" titulo={`Pagar ${d.descricao}`} pequeno>
                <Formulario acao={pagarDespesa} enviar="Registrar pagamento">
                  <input type="hidden" name="id" value={d.id} />
                  <div className="grid gap-4 sm:grid-cols-3"><Campo rotulo="Valor pago"><Moeda name="valor" required defaultValue={decimal(d.valor)} /></Campo><Campo rotulo="Pago em"><Texto name="pago_em" type="date" required defaultValue={h} /></Campo><Campo rotulo="Saiu da conta"><Selecao name="conta_id" opcoes={saidas.map((x) => ({ valor: x.id, texto: x.nome }))} /></Campo></div>
                </Formulario>
              </Dialogo>}
              {d.pago_em && <BotaoAcao acao={desfazerPagamento} dados={{ id: d.id }} estilo="discreto" confirmar="Desfazer este pagamento?">Desfazer</BotaoAcao>}
              {!d.fechamento_id && !d.recebimento_id && <><Dialogo botao="Editar" titulo="Editar despesa" pequeno estilo="discreto" largo><FormularioDespesa despesa={d} categorias={cats} contas={saidas} parceiro={cfg.parceiro_nome} hoje={h} /></Dialogo><BotaoAcao acao={excluirDespesa} dados={{ id: d.id }} estilo="discreto" confirmar={`Excluir ${d.descricao}?`}>Excluir</BotaoAcao></>}
            </div>
          )}</td>
        </tr>
      ))}</tbody>
      <tfoot><tr><td colSpan={4}>Total</td><td className="num">{reais(soma(ds, (d) => d.valor))}</td><td /></tr></tfoot>
    </table>
  );
  return (
    <>
      <Cabecalho titulo="Contas a pagar">
        <SeletorMes mes={mes} />
        <BotaoLink href={`/api/planilhas/despesas?mes=${mes.slice(0, 7)}`} prefetch={false}>Baixar Excel</BotaoLink>
        {pode && <>
          {abertas.length > 1 && <Dialogo botao="Pagar várias" titulo="Registrar vários pagamentos"><Varias acao={pagarVarias} verbo="Registrar" campoData={["pago_em", "Pago em"]} campoConta="Saiu da conta" itens={abertas.map(({ id, descricao, valor, vencimento }) => ({ id, descricao, valor, vencimento }))} contas={saidas} hoje={h} /></Dialogo>}
          <Dialogo botao="Lançar despesa" titulo="Nova despesa" estilo="primario" largo><FormularioDespesa categorias={cats} contas={saidas} parceiro={cfg.parceiro_nome} hoje={h} /></Dialogo>
        </>}
      </Cabecalho>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Numero rotulo="Vencidas" valor={reais(soma(vencidas, (d) => d.valor))} tom={vencidas.length ? "perigo" : undefined} detalhe={plural(vencidas.length, "conta", "contas")} />
        <Numero rotulo="Vencem em 7 dias" valor={reais(soma(semana, (d) => d.valor))} detalhe={plural(semana.length, "conta", "contas")} />
        <Numero rotulo={`Pago em ${nomeMes(mes).toLowerCase()}`} valor={reais(soma(pagas, (d) => d.valor))} detalhe={plural(pagas.length, "pagamento", "pagamentos")} />
        <Numero rotulo={`${cfg.parceiro_nome} reembolsa`} valor={reais(soma(pagas, (d) => d.valor_parceiro))} detalhe="Parte das despesas divididas" href={`/parceiro?mes=${mes.slice(0, 7)}`} />
      </div>
      <Abas atual={aba} itens={[{ id: "abertas", texto: "A pagar", href: `?aba=abertas&mes=${mes.slice(0, 7)}`, total: abertas.length }, { id: "mes", texto: `Todas de ${nomeMes(mes).toLowerCase()}`, href: `?aba=mes&mes=${mes.slice(0, 7)}`, total: doMes.length }, { id: "fixas", texto: "Despesas fixas", href: `?aba=fixas&mes=${mes.slice(0, 7)}`, total: fixas.filter((f) => f.ativo).length }]} />
      {aba !== "fixas" && <div className="mb-3"><Busca valor={String(p.q ?? "")} dica="Descrição, fornecedor ou categoria" /></div>}
      {aba === "abertas" && <Cartao semMargem>{lista.length ? tabela(lista) : <Vazio acao={pode && <BotaoAcao acao={gerarMes} dados={{ mes: mesAtual().slice(0, 7) }}>Gerar despesas fixas do mês</BotaoAcao>}>Nenhuma conta em aberto.</Vazio>}</Cartao>}
      {aba === "mes" && (lista.length ? <div className="space-y-5">{grupos.map((g) => { const ds = lista.filter((d) => d.categorias.grupo === g); return ds.length > 0 && <Cartao key={g} titulo={GRUPOS[g]} semMargem>{tabela(ds)}</Cartao>; })}</div> : <Cartao><Vazio>Nenhuma despesa em {nomeMes(mes).toLowerCase()}.</Vazio></Cartao>)}
      {aba === "fixas" && (
        <Cartao titulo="Despesas que se repetem todo mês" semMargem acoes={pode && <Dialogo botao="Nova despesa fixa" titulo="Nova despesa fixa" pequeno largo><FormularioRecorrente categorias={cats} parceiro={cfg.parceiro_nome} hoje={h} /></Dialogo>}>
          {fixas.length ? (
            <table className="tabela">
              <thead><tr><th>Dia</th><th>Despesa</th><th>Categoria</th><th className="num">Valor</th><th className="num">Parte do parceiro</th><th /></tr></thead>
              <tbody>{fixas.map((f) => (
                <tr key={f.id} className={f.ativo ? "" : "opacity-60"}><td className="tabular-nums">{f.dia_vencimento}</td><td className="font-medium">{f.descricao}{!f.ativo && <> <Etiqueta>Desativada</Etiqueta></>}</td><td className="text-texto">{cats.find((x) => x.id === f.categoria_id)?.nome}</td><td className="num">{reais(f.valor)}{f.valor_variavel && <span className="block text-xs text-apagado">previsão</span>}</td><td className="num">{f.valor_parceiro ? reais(f.valor_parceiro) : "—"}</td>
                  <td className="num">{pode && <div className="flex justify-end gap-1.5"><Dialogo botao="Editar" titulo="Editar despesa fixa" pequeno estilo="discreto" largo><FormularioRecorrente recorrente={f} categorias={cats} parceiro={cfg.parceiro_nome} hoje={h} /></Dialogo><BotaoAcao acao={situacaoRecorrente} dados={{ id: f.id, ativo: String(!f.ativo) }} estilo="discreto">{f.ativo ? "Desativar" : "Reativar"}</BotaoAcao></div>}</td></tr>
              ))}</tbody>
              <tfoot><tr><td colSpan={3}>Total por mês</td><td className="num">{reais(soma(fixas.filter((f) => f.ativo), (f) => f.valor))}</td><td className="num">{reais(soma(fixas.filter((f) => f.ativo), (f) => f.valor_parceiro))}</td><td /></tr></tfoot>
            </table>
          ) : <Vazio>Cadastre aqui condomínio, luz, internet, contador e outras contas que voltam todo mês.</Vazio>}
        </Cartao>
      )}
    </>
  );
}
