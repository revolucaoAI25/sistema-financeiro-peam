import clsx from "clsx";
import type { Metadata } from "next";
import { BotaoAcao, Dialogo, Filtro, Formulario, SeletorMes } from "@/componentes/interativo";
import { Abas, Alerta, BotaoLink, Cabecalho, Campo, Cartao, Etiqueta, Numero, Selecao, Vazio } from "@/componentes/ui";
import { categorias, configuracao, contas, todas } from "@/lib/dados";
import { sugerir } from "@/lib/conciliacao";
import { centavos, data, dataCurta, fimDoMes, lerMes, nomeMes, reais, soma, somaDias } from "@/lib/formato";
import { exigirUsuario, podeLancar } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import type { Movimento } from "@/lib/tipos";
import { conciliarAutomatico, conciliarLinha, desfazerConciliacao, importarExtrato } from "./acoes";
import { Resolver } from "./resolver";

export const metadata: Metadata = { title: "Conciliação" };
type Linha = { id: string; conta_id: string; data: string; valor: number; historico: string; ignorado: boolean; motivo: string | null; movimentos: Pick<Movimento, "id" | "favorecido" | "descricao" | "data" | "valor">[] };

export default async function Pagina({ searchParams }: PageProps<"/conciliacao">) {
  const p = await searchParams;
  const mes = lerMes(p.mes);
  const aba = ["mes", "sobrando"].includes(String(p.aba)) ? String(p.aba) : "pendentes";
  const [u, db, lista, cats, cfg] = [await exigirUsuario(), await banco(), await contas(), await categorias(), await configuracao()];
  const bancarias = lista.filter((x) => x.ativo && x.tipo !== "caixa");
  const conta = bancarias.find((x) => x.id === p.conta) ?? bancarias.find((x) => x.pendentes > 0) ?? bancarias[0];
  if (!conta) return <><Cabecalho titulo="Conciliação" /><Cartao><Vazio acao={<BotaoLink href="/configuracoes?aba=contas">Cadastrar conta</BotaoLink>}>Cadastre a conta do banco para importar o extrato.</Vazio></Cartao></>;
  const fim = fimDoMes(mes);
  const [linhas, movimentos, abertas] = await Promise.all([
    todas<Linha>((a, b) => db.from("extrato_linhas").select("*, movimentos(id, favorecido, descricao, data, valor)").eq("conta_id", conta.id).order("data").order("id").range(a, b)),
    todas<Movimento>((a, b) => db.from("movimentos").select("*").eq("conta_id", conta.id).is("extrato_linha_id", null).order("data").order("id").range(a, b)),
    todas<{ id: string; descricao: string; valor: number; vencimento: string }>((a, b) => db.from("despesas").select("id, descricao, valor, vencimento").is("pago_em", null).order("vencimento").order("id").range(a, b)),
  ]);
  const pendentes = linhas.filter((l) => !l.ignorado && !l.movimentos.length);
  const sugestoes = sugerir(pendentes, movimentos);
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
      <Cabecalho titulo="Conciliação" descricao="Compara o extrato do banco com o que foi lançado. O que o sistema tem certeza, ele casa sozinho.">
        <SeletorMes mes={mes} />
        {bancarias.length > 1 && <Filtro nome="conta" rotulo="Conta" valor={conta.id} opcoes={Object.fromEntries(bancarias.map((x) => [x.id, x.nome]))} />}
        {pode && <Dialogo botao="Importar extrato" titulo="Importar extrato do banco" estilo="primario"><Formulario acao={importarExtrato} enviar="Importar">
          <div className="space-y-4"><Campo rotulo="Conta"><Selecao name="conta_id" opcoes={bancarias.map((x) => ({ valor: x.id, texto: x.nome }))} defaultValue={conta.id} /></Campo><Campo rotulo="Arquivo OFX" dica="No Banco do Brasil: Extrato, Salvar, formato OFX (Money). Pode importar o mesmo período de novo: nada duplica."><input type="file" name="arquivo" accept=".ofx,.OFX" required className="campo" /></Campo></div>
        </Formulario></Dialogo>}
      </Cabecalho>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Numero rotulo="Linhas a resolver" valor={pendentes.length} detalhe={importadoAte ? `Extrato importado até ${data(importadoAte)}` : "Nenhum extrato importado"} tom={pendentes.length ? undefined : importadoAte ? "ok" : undefined} />
        <Numero rotulo={`Conciliadas em ${nomeMes(mes).toLowerCase()}`} valor={`${resolvidas.length} de ${doMes.length}`} />
        <Numero rotulo="Variação no banco" valor={reais(totalBanco)} detalhe="Sem a aplicação automática" />
        <Numero rotulo="Variação lançada" valor={reais(totalLancado)} detalhe={!doMes.length ? undefined : totalLancado === totalBanco ? "Bate com o banco" : `Diferença de ${reais(centavos(totalBanco - totalLancado))}`} tom={doMes.length ? (totalLancado === totalBanco ? "ok" : "perigo") : undefined} />
      </div>
      <Abas atual={aba} itens={[{ id: "pendentes", texto: "A resolver", total: pendentes.length, href: `?aba=pendentes&conta=${conta.id}&mes=${mes.slice(0, 7)}` }, { id: "sobrando", texto: "Lançado, mas fora do banco", total: sobrando.length, href: `?aba=sobrando&conta=${conta.id}&mes=${mes.slice(0, 7)}` }, { id: "mes", texto: "Resolvidas no mês", total: resolvidas.length, href: `?aba=mes&conta=${conta.id}&mes=${mes.slice(0, 7)}` }]} />
      {aba === "pendentes" && (
        <Cartao titulo="Linhas do banco sem lançamento" semMargem acoes={pode && pendentes.length > 0 && <BotaoAcao acao={conciliarAutomatico} dados={{ conta_id: conta.id }}>Conciliar as certas</BotaoAcao>}>
          {pendentes.length ? (
            <table className="tabela"><thead><tr><th>Data</th><th>Histórico do banco</th><th className="num">Valor</th><th>Sugestão</th><th /></tr></thead>
              <tbody>{pendentes.map((l) => {
                const s = sugestoes.get(l.id);
                const ms = s ? movimentos.filter((m) => s.movimentos.includes(m.id)) : [];
                return (
                  <tr key={l.id}><td className="tabular-nums">{data(l.data)}</td><td>{l.historico}</td><td className={clsx("num font-medium", l.valor > 0 && "text-ok")}>{reais(l.valor)}</td>
                    <td className="text-texto">{ms.length ? ms.map((m) => <span key={m.id} className="block">{m.favorecido} <span className="text-xs text-apagado">{dataCurta(m.data)} · {m.descricao}</span></span>) : <span className="text-apagado">Nenhuma</span>}</td>
                    <td className="num">{pode && <div className="flex justify-end gap-1.5">{s && <BotaoAcao acao={conciliarLinha} dados={{ linha_id: l.id, movimentos: s.movimentos.join(",") }}>Confirmar</BotaoAcao>}<Dialogo botao="Resolver" titulo="Resolver linha do extrato" pequeno estilo={s ? "discreto" : "secundario"} largo><Resolver linha={l} livres={movimentos.filter((m) => m.data >= somaDias(l.data, -45) && m.data <= somaDias(l.data, 45))} abertas={abertas} categorias={cats} contas={contasSelecao} parceiro={cfg.parceiro_nome} /></Dialogo></div>}</td></tr>
                );
              })}</tbody></table>
          ) : <Vazio>{importadoAte ? "Tudo que está no banco já tem lançamento." : "Importe o arquivo OFX do banco para começar."}</Vazio>}
        </Cartao>
      )}
      {aba === "sobrando" && <>{sobrando.length > 0 && importadoAte && <div className="mb-3"><Alerta>Se o extrato do mês já foi importado inteiro, estes lançamentos podem estar com data, valor ou conta errados.</Alerta></div>}<Cartao semMargem>{sobrando.length ? <table className="tabela"><thead><tr><th>Data</th><th>Favorecido</th><th>Descrição</th><th className="num">Valor</th></tr></thead><tbody>{sobrando.map((m) => <tr key={m.id}><td className="tabular-nums">{data(m.data)}</td><td className="font-medium">{m.favorecido}</td><td className="text-texto">{m.descricao}</td><td className="num">{reais(m.valor)}</td></tr>)}</tbody></table> : <Vazio>Todo lançamento do mês tem linha correspondente no banco.</Vazio>}</Cartao></>}
      {aba === "mes" && <Cartao semMargem>{resolvidas.length ? <table className="tabela"><thead><tr><th>Data</th><th>Histórico do banco</th><th>Lançamento</th><th className="num">Valor</th><th /></tr></thead><tbody>{resolvidas.map((l) => <tr key={l.id}><td className="tabular-nums">{data(l.data)}</td><td>{l.historico}</td><td className="text-texto">{l.ignorado ? <Etiqueta>{l.motivo ?? "Ignorada"}</Etiqueta> : l.movimentos.map((m) => m.favorecido).join(", ")}</td><td className="num">{reais(l.valor)}</td><td className="num">{pode && <BotaoAcao acao={desfazerConciliacao} dados={{ id: l.id }} estilo="discreto">Desfazer</BotaoAcao>}</td></tr>)}</tbody></table> : <Vazio>Nada conciliado neste mês.</Vazio>}</Cartao>}
    </>
  );
}
