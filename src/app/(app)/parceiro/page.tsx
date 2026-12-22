import type { Metadata } from "next";
import { BotaoAcao, Dialogo, Formulario, Imprimir, SeletorMes } from "@/componentes/interativo";
import { Cabecalho, Campo, Cartao, Moeda, Numero, Selecao, Texto, Vazio } from "@/componentes/ui";
import { configuracao, contas, despesasDoMes, linhas } from "@/lib/dados";
import { centavos, data, decimal, hoje, lerMes, nomeMes, porcento, reais, soma } from "@/lib/formato";
import { GRUPOS, type Grupo } from "@/lib/rotulos";
import { exigirUsuario, podeLancar } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import { excluirAcerto, salvarAcerto } from "./acoes";

export const metadata: Metadata = { title: "Escritório parceiro" };
type Acerto = { id: string; tipo: "adicional" | "credito" | "recebido"; descricao: string; valor: number; data: string | null };
const TIPO = { adicional: "Somar ao que ele deve (obra, compra)", credito: "Abater do que ele deve (indicação, crédito)", recebido: "Ele pagou o reembolso" };

export default async function Pagina({ searchParams }: PageProps<"/parceiro">) {
  const mes = lerMes((await searchParams).mes);
  const [u, cfg, ds, listaContas, acertos] = await Promise.all([exigirUsuario(), configuracao(), despesasDoMes(mes), contas(), banco().then((db) => db.from("parceiro_lancamentos").select("*").eq("competencia", mes).order("criado_em")).then((r) => linhas<Acerto>(r))]);
  const divididas = ds.filter((d) => d.pago_em && d.valor_parceiro > 0);
  const de = (t: Acerto["tipo"]) => soma(acertos.filter((a) => a.tipo === t), (a) => a.valor);
  const despesas = soma(divididas, (d) => d.valor_parceiro);
  const devido = centavos(despesas + de("adicional") - de("credito"));
  const falta = centavos(devido - de("recebido"));
  const pode = podeLancar(u);
  return (
    <>
      <Cabecalho titulo={cfg.parceiro_nome} descricao={`Despesas divididas de ${nomeMes(mes).toLowerCase()} e o que falta reembolsar.`}>
        <SeletorMes mes={mes} /><Imprimir />
        {pode && <Dialogo botao="Lançar acerto" titulo={`Acerto com ${cfg.parceiro_nome}`} estilo="primario"><Formulario acao={salvarAcerto}>
          <input type="hidden" name="mes" value={mes.slice(0, 7)} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="O que é" className="sm:col-span-2"><Selecao name="tipo" opcoes={TIPO} defaultValue="recebido" /></Campo>
            <Campo rotulo="Descrição"><Texto name="descricao" required defaultValue={`Reembolso ${nomeMes(mes).toLowerCase()}`} /></Campo><Campo rotulo="Valor"><Moeda name="valor" required defaultValue={falta > 0 ? decimal(falta) : ""} /></Campo>
            <Campo rotulo="Data" dica="Só para reembolso recebido."><Texto name="data" type="date" defaultValue={hoje()} /></Campo><Campo rotulo="Conta" dica="Só para reembolso recebido."><Selecao name="conta_id" opcoes={listaContas.filter((x) => x.ativo).map((x) => ({ valor: x.id, texto: x.nome }))} /></Campo>
          </div>
        </Formulario></Dialogo>}
      </Cabecalho>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Numero rotulo="Parte nas despesas" valor={reais(despesas)} detalhe={`${divididas.length} despesas divididas`} /><Numero rotulo="Outros acertos" valor={reais(centavos(de("adicional") - de("credito")))} /><Numero rotulo="Total devido" valor={reais(devido)} /><Numero rotulo={falta <= 0 && devido > 0 ? "Quitado" : "Falta receber"} valor={reais(Math.max(0, falta))} tom={falta > 0 ? "perigo" : devido > 0 ? "ok" : undefined} /></div>
      <div className="space-y-5">
        <Cartao titulo="Despesas divididas" semMargem>{divididas.length ? (
          <table className="tabela"><thead><tr><th>Paga em</th><th>Despesa</th><th className="num">Valor total</th><th className="num">Parte</th><th className="num">Valor da parte</th></tr></thead>
            {(Object.keys(GRUPOS) as Grupo[]).filter((g) => divididas.some((d) => d.categorias.grupo === g)).map((g) => { const gs = divididas.filter((d) => d.categorias.grupo === g); return (
              <tbody key={g}><tr><td colSpan={4} className="bg-fundo text-[13px] font-medium">{GRUPOS[g]}</td><td className="num bg-fundo text-[13px] font-medium">{reais(soma(gs, (d) => d.valor_parceiro))}</td></tr>{gs.map((d) => <tr key={d.id}><td className="tabular-nums">{data(d.pago_em)}</td><td>{d.descricao}</td><td className="num text-texto">{reais(d.valor)}</td><td className="num text-texto">{porcento(d.valor_parceiro / d.valor, 0)}</td><td className="num font-medium">{reais(d.valor_parceiro)}</td></tr>)}</tbody>
            ); })}
            <tfoot><tr><td colSpan={2}>Total</td><td className="num">{reais(soma(divididas, (d) => d.valor))}</td><td /><td className="num">{reais(despesas)}</td></tr></tfoot></table>
        ) : <Vazio>Nenhuma despesa dividida foi paga neste mês. Ao lançar uma despesa, marque “Dividir com {cfg.parceiro_nome}”.</Vazio>}</Cartao>
        {acertos.length > 0 && <Cartao titulo="Outros acertos e reembolsos" semMargem><table className="tabela"><tbody>{acertos.map((a) => <tr key={a.id}><td>{a.descricao}</td><td className="text-texto">{{ adicional: "Soma ao devido", credito: "Abatimento", recebido: `Recebido em ${data(a.data)}` }[a.tipo]}</td><td className="num font-medium">{a.tipo === "adicional" ? "" : "−"}{reais(a.valor)}</td><td className="num nao-imprimir">{pode && <BotaoAcao acao={excluirAcerto} dados={{ id: a.id }} estilo="discreto" confirmar="Excluir este lançamento?">Excluir</BotaoAcao>}</td></tr>)}</tbody></table></Cartao>}
      </div>
    </>
  );
}
