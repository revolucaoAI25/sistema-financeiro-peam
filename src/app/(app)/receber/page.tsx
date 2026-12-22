import type { Metadata } from "next";
import Link from "next/link";
import { EnviarMensagem, type DocumentoAnexo } from "@/componentes/enviar";
import { SituacaoTitulo } from "@/componentes/etiquetas";
import { BotaoAcao, Busca, Dialogo, Formulario, SeletorMes } from "@/componentes/interativo";
import { Abas, BotaoLink, Cabecalho, Campo, Cartao, Moeda, Numero, Selecao, Texto, Vazio } from "@/componentes/ui";
import { configuracao, contas, linhas, todas } from "@/lib/dados";
import { emailConfigurado, whatsappConfigurado } from "@/lib/envio";
import { data, dataCurta, decimal, fimDoMes, hoje, lerMes, nomeMes, reais, semAcento, soma, plural } from "@/lib/formato";
import { exigirUsuario, podeLancar } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import type { Titulo } from "@/lib/tipos";
import { Varias } from "../pagar/formularios";
import { cancelarTitulo, gerarMes, receberVarias, salvarTitulo } from "./acoes";

export const metadata: Metadata = { title: "Contas a receber" };

export default async function Pagina({ searchParams }: PageProps<"/receber">) {
  const p = await searchParams;
  const mes = lerMes(p.mes);
  const aba = p.aba === "mes" ? "mes" : p.aba === "avencer" ? "avencer" : "atrasadas";
  const q = semAcento(String(p.q ?? ""));
  const [u, db, cfg] = [await exigirUsuario(), await banco(), await configuracao()];
  const [abertos, doMes, clientes] = await Promise.all([
    todas<Titulo>((a, b) => db.from("v_titulos").select("*").in("situacao", ["aberto", "parcial", "atrasado"]).order("vencimento").order("id").range(a, b)),
    todas<Titulo>((a, b) => db.from("v_titulos").select("*").gte("vencimento", mes).lte("vencimento", fimDoMes(mes)).order("vencimento").order("id").range(a, b)),
    todas<{ id: string; nome: string }>((a, b) => db.from("clientes").select("id, nome").eq("ativo", true).order("nome").order("id").range(a, b)),
  ]);
  const atrasadas = abertos.filter((t) => t.situacao === "atrasado");
  const avencer = abertos.filter((t) => t.situacao !== "atrasado");
  const lista = { atrasadas, avencer, mes: doMes }[aba].filter((t) => !q || semAcento(`${t.cliente} ${t.referencia} ${t.nota_numero ?? ""}`).includes(q));
  const vivos = doMes.filter((t) => t.situacao !== "cancelado");
  const ids = [...new Set(lista.map((t) => t.cliente_id))];
  const docs = ids.length ? linhas<DocumentoAnexo>(await db.from("documentos").select("id, cliente_id, nome, tipo, criado_em").in("cliente_id", ids.slice(0, 200)).order("criado_em", { ascending: false }).limit(1000)) : [];
  const automatico = { whatsapp: whatsappConfigurado(), email: emailConfigurado() };
  const pode = podeLancar(u);
  const entradas = (await contas()).filter((x) => x.ativo && x.tipo !== "custas");
  return (
    <>
      <Cabecalho titulo="Contas a receber">
        <SeletorMes mes={mes} />
        {pode && <>
          <BotaoAcao acao={gerarMes} dados={{ mes: mes.slice(0, 7) }} pequeno={false} rotulo="Cria as parcelas mensais, as despesas fixas e as tarefas do mês">Gerar {nomeMes(mes).toLowerCase()}</BotaoAcao>
          {atrasadas.length + avencer.length > 1 && <Dialogo botao="Receber várias" titulo="Registrar vários recebimentos"><Varias acao={receberVarias} verbo="Lançar" campoData={["data", "Recebido em"]} campoConta="Entrou na conta" contas={entradas} hoje={hoje()} itens={[...atrasadas, ...avencer].map((t) => ({ id: t.id, descricao: t.cliente, detalhe: t.referencia, valor: t.saldo, vencimento: t.vencimento }))} /></Dialogo>}
          <Dialogo botao="Cobrança avulsa" titulo="Nova cobrança avulsa">
            <Formulario acao={salvarTitulo} enviar="Criar cobrança">
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo rotulo="Cliente" className="sm:col-span-2"><Selecao name="cliente_id" required vazio="Escolha o cliente" opcoes={clientes.map((x) => ({ valor: x.id, texto: x.nome }))} /></Campo>
                <Campo rotulo="Do que se trata" className="sm:col-span-2"><Texto name="referencia" required /></Campo>
                <Campo rotulo="Valor"><Moeda name="valor" required /></Campo>
                <Campo rotulo="Vencimento"><Texto name="vencimento" type="date" required defaultValue={hoje()} /></Campo>
              </div>
            </Formulario>
          </Dialogo>
        </>}
      </Cabecalho>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Numero rotulo="Em atraso" valor={reais(soma(atrasadas, (t) => t.saldo))} tom={atrasadas.length ? "perigo" : undefined} detalhe={plural(new Set(atrasadas.map((t) => t.cliente_id)).size, "cliente", "clientes")} />
        <Numero rotulo="Atrasadas sem cobrança" valor={atrasadas.filter((t) => !t.ultima_cobranca).length} detalhe="Ninguém falou com o cliente ainda" />
        <Numero rotulo={`Previsto em ${nomeMes(mes).toLowerCase()}`} valor={reais(soma(vivos, (t) => t.valor))} detalhe={plural(vivos.length, "parcela", "parcelas")} />
        <Numero rotulo="Já recebido dessas parcelas" valor={reais(soma(vivos, (t) => Math.min(t.valor, t.valor_pago)))} detalhe={`Falta ${reais(soma(vivos, (t) => Math.max(0, t.saldo)))}`} />
      </div>
      <Abas atual={aba} itens={[
        { id: "atrasadas", texto: "Atrasadas", href: "?aba=atrasadas", total: atrasadas.length }, { id: "avencer", texto: "A vencer", href: "?aba=avencer", total: avencer.length },
        { id: "mes", texto: `Todas de ${nomeMes(mes).toLowerCase()}`, href: `?aba=mes&mes=${mes.slice(0, 7)}`, total: doMes.length },
      ]} />
      <div className="mb-3"><Busca valor={String(p.q ?? "")} dica="Cliente, referência ou nota" /></div>
      <Cartao semMargem>
        {lista.length ? (
          <table className="tabela">
            <thead><tr><th>Vencimento</th><th>Cliente</th><th>Situação</th><th>Nota</th><th className="num">Em aberto</th><th /></tr></thead>
            <tbody>
              {lista.map((t) => (
                <tr key={t.id}>
                  <td className="tabular-nums">{data(t.vencimento)}</td>
                  <td><Link className="elo" href={`/clientes/${t.cliente_id}`}>{t.cliente}</Link><span className="block text-xs text-apagado">{t.referencia}{t.observacao && ` · ${t.observacao}`}</span></td>
                  <td><SituacaoTitulo t={t} />{t.ultima_cobranca && t.situacao === "atrasado" && <span className="mt-0.5 block text-xs text-apagado">Cobrado em {dataCurta(t.ultima_cobranca)}</span>}</td>
                  <td>{t.nota_numero ? <>NF {t.nota_numero}{t.enviado_em && <span className="block text-xs text-apagado">Enviada em {dataCurta(t.enviado_em)}</span>}</> : <span className="text-apagado">{t.emite_nota === false ? "Recibo" : "Sem nota"}</span>}</td>
                  <td className="num font-medium">{t.situacao === "pago" ? <span className="font-normal text-apagado">{reais(t.valor)}</span> : reais(t.saldo)}</td>
                  <td className="num">
                    {pode && !["pago", "cancelado"].includes(t.situacao) && (
                      <div className="flex justify-end gap-1.5">
                        <EnviarMensagem titulo={t} cfg={cfg} automatico={automatico} documentos={docs.filter((d) => d.cliente_id === t.cliente_id)} tipoInicial={t.situacao === "atrasado" ? "cobranca" : t.nota_numero && !t.enviado_em ? "nota" : "lembrete"} texto={t.situacao === "atrasado" ? "Cobrar" : "Enviar"} />
                        <BotaoLink pequeno href={`/lancar?titulo=${t.id}`}>Recebi</BotaoLink>
                        <Dialogo botao="Editar" titulo="Editar parcela" pequeno estilo="discreto">
                          <Formulario acao={salvarTitulo}>
                            <input type="hidden" name="id" value={t.id} />
                            <div className="grid gap-4 sm:grid-cols-2">
                              <Campo rotulo="Referência" className="sm:col-span-2"><Texto name="referencia" required defaultValue={t.referencia} /></Campo>
                              <Campo rotulo="Valor"><Moeda name="valor" required defaultValue={decimal(t.valor)} /></Campo>
                              <Campo rotulo="Vencimento"><Texto name="vencimento" type="date" required defaultValue={t.vencimento} /></Campo>
                              <Campo rotulo="Observação" className="sm:col-span-2"><Texto name="observacao" defaultValue={t.observacao ?? ""} /></Campo>
                            </div>
                          </Formulario>
                          <div className="mt-4 border-t border-linha pt-4"><BotaoAcao acao={cancelarTitulo} dados={{ id: t.id, cancelado: "true" }} estilo="perigo" confirmar="Cancelar esta parcela? Ela deixa de ser cobrada.">Cancelar parcela</BotaoAcao></div>
                        </Dialogo>
                      </div>
                    )}
                    {pode && t.situacao === "cancelado" && <BotaoAcao acao={cancelarTitulo} dados={{ id: t.id, cancelado: "false" }} estilo="discreto">Reabrir</BotaoAcao>}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={4}>{lista.length} parcelas</td><td className="num">{reais(soma(lista.filter((t) => t.situacao !== "cancelado"), (t) => Math.max(0, t.saldo)))}</td><td /></tr></tfoot>
          </table>
        ) : <Vazio>{aba === "atrasadas" && !q ? "Nenhuma parcela atrasada." : "Nenhuma parcela aqui. As mensais aparecem quando o mês é gerado."}</Vazio>}
      </Cartao>
    </>
  );
}
