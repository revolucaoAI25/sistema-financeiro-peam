import type { Metadata } from "next";
import Link from "next/link";
import { EnviarMensagem, type DocumentoAnexo } from "@/componentes/enviar";
import { SituacaoNota } from "@/componentes/etiquetas";
import { BotaoAcao, Busca, SeletorMes } from "@/componentes/interativo";
import { Abas, Alerta, BotaoLink, Cabecalho, Cartao, Numero, Vazio } from "@/componentes/ui";
import { configuracao, linhas, todas } from "@/lib/dados";
import { emailConfigurado, whatsappConfigurado } from "@/lib/envio";
import { data, documento, fimDoMes, hoje, lerMes, mesAtual, mesCurto, nomeMes, reais, semAcento, somaMes, soma } from "@/lib/formato";
import { exigirUsuario, podeLancar } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import type { Cliente, Nota, Recebimento, Titulo } from "@/lib/tipos";
import { cancelarNota, marcarRecibo } from "./acoes";
import { EmitirNota, type Tomador } from "./registrar";

export const metadata: Metadata = { title: "Notas fiscais" };

export default async function Pagina({ searchParams }: PageProps<"/notas">) {
  const p = await searchParams;
  const mes = lerMes(p.mes);
  const aba = ["enviar", "abertas", "todas"].includes(String(p.aba)) ? String(p.aba) : "emitir";
  const q = semAcento(String(p.q ?? ""));
  const [u, db, cfg] = [await exigirUsuario(), await banco(), await configuracao()];
  const [antecipadas, semNota, notas, paraEnviar] = await Promise.all([
    todas<Titulo>((a, b) => db.from("v_titulos").select("*").eq("nota_antecipada", true).is("nota_id", null).in("situacao", ["aberto", "parcial", "atrasado"]).lte("vencimento", fimDoMes(mesAtual())).order("vencimento").order("id").range(a, b)),
    todas<Recebimento>((a, b) => db.from("recebimentos").select("*, clientes(nome, documento), notas(numero)").is("nota_id", null).eq("recibo", false).eq("conta_receita", true).eq("importado", false).order("data").order("id").range(a, b)),
    todas<Nota>((a, b) => db.from("v_notas").select("*").order("emissao", { ascending: false }).order("id").range(a, b)),
    todas<Titulo>((a, b) => db.from("v_titulos").select("*").not("nota_id", "is", null).is("enviado_em", null).in("situacao", ["aberto", "parcial", "atrasado"]).order("vencimento").order("id").range(a, b)),
  ]);
  const fila = antecipadas.filter((t) => t.emite_nota !== false);
  const abertas = notas.filter((n) => ["em_aberto", "parcial"].includes(n.situacao)).reverse();
  const numeros = notas.filter((n) => !n.cancelada && n.emissao.slice(0, 4) === hoje().slice(0, 4)).map((n) => Number(n.numero)).filter(Number.isInteger).sort((a, b) => a - b);
  const ultima = numeros.length ? String(numeros[numeros.length - 1]) : "";
  const faltando = numeros.length ? Array.from({ length: Math.min(500, numeros[numeros.length - 1] - numeros[0]) }, (_, i) => numeros[0] + i).filter((n) => !numeros.includes(n) && !notas.some((x) => x.numero === String(n))) : [];
  const docs = paraEnviar.length && aba === "enviar" ? linhas<DocumentoAnexo>(await db.from("documentos").select("id, cliente_id, nome, tipo, criado_em").in("cliente_id", [...new Set(paraEnviar.map((t) => t.cliente_id))]).order("criado_em", { ascending: false }).limit(1000)) : [];
  const pode = podeLancar(u);
  const aEmitir = [...new Set([...fila, ...semNota].map((x) => x.cliente_id))];
  const cadastros = aba === "emitir" && aEmitir.length ? linhas<Cliente>(await db.from("clientes").select("*").in("id", aEmitir.slice(0, 300))) : [];
  const tomador = (id: string): Tomador => { const c = cadastros.find((x) => x.id === id); return { documento: c?.documento ?? null, email: c?.email ?? null, endereco: c?.endereco ? [c.endereco, c.cidade && `${c.cidade}${c.uf ? `/${c.uf}` : ""}`, c.cep && `CEP ${c.cep}`].filter(Boolean).join(", ") : null }; };
  const mostradas = aba === "abertas" ? abertas : notas.filter((n) => n.emissao.slice(0, 7) === mes.slice(0, 7));
  const filtradas = mostradas.filter((n) => !q || semAcento(`${n.cliente} ${n.numero} ${n.referencia ?? ""}`).includes(q));
  return (
    <>
      <Cabecalho titulo="Notas fiscais" descricao="O que emitir, enviar e receber. A emissão é no portal nacional; aqui os dados já saem prontos para copiar.">
        {aba === "todas" && <SeletorMes mes={mes} />}
        <BotaoLink href="/api/planilhas/notas-abertas" prefetch={false}>Notas em aberto (Excel)</BotaoLink>
      </Cabecalho>
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Numero rotulo="A emitir" valor={fila.length + semNota.length} detalhe={`${fila.length} antes do pagamento, ${semNota.length} já recebidas`} />
        <Numero rotulo="Emitidas e ainda não enviadas" valor={paraEnviar.length} />
        <Numero rotulo="Em aberto" valor={reais(soma(abertas, (n) => n.valor - n.recebido))} detalhe={`${abertas.length} notas emitidas sem pagamento`} />
      </div>
      {faltando.length > 0 && faltando.length <= 20 && <div className="mb-4"><Alerta>Números pulados neste ano: {faltando.join(", ")}. Confira se foram canceladas ou se faltou registrar.</Alerta></div>}
      <Abas atual={aba} itens={[
        { id: "emitir", texto: "A emitir", href: "?aba=emitir", total: fila.length + semNota.length }, { id: "enviar", texto: "A enviar", href: "?aba=enviar", total: paraEnviar.length },
        { id: "abertas", texto: "Em aberto", href: "?aba=abertas", total: abertas.length }, { id: "todas", texto: "Todas do mês", href: "?aba=todas" },
      ]} />
      {aba === "emitir" && (
        <div className="space-y-5">
          <Cartao titulo="Antes do pagamento" semMargem>
            {fila.length ? (
              <table className="tabela">
                <thead><tr><th>Cliente</th><th>Referente a</th><th>Vencimento</th><th>Também pede</th><th className="num">Valor</th><th /></tr></thead>
                <tbody>{fila.map((t) => (
                  <tr key={t.id}>
                    <td><Link className="elo" href={`/clientes/${t.cliente_id}`}>{t.cliente}</Link></td><td className="text-texto">{t.referencia}</td><td className="tabular-nums">{data(t.vencimento)}</td>
                    <td className="text-[13px] text-texto">{[t.exige_boleto && "Boleto", t.exige_relatorio && "Relatório", t.exige_cnd && "CND"].filter(Boolean).join(", ") || "Só a nota"}</td>
                    <td className="num font-medium">{reais(t.saldo)}</td>
                    <td className="num">{pode && <EmitirNota cliente_id={t.cliente_id} cliente={t.cliente} contrato_id={t.contrato_id} titulo_id={t.id} valor={t.saldo} emissao={`${t.vencimento.slice(0, 7)}-01`} referencia={`Serviços de ${nomeMes(somaMes(`${t.vencimento.slice(0, 7)}-01`, -1)).toLowerCase()}`} sugestao={ultima} tomador={tomador(t.cliente_id)} />}</td>
                  </tr>
                ))}</tbody>
              </table>
            ) : <Vazio>Nenhuma nota antecipada pendente.</Vazio>}
          </Cartao>
          <Cartao titulo="Já recebidas, faltando a nota" semMargem>
            {semNota.length ? (
              <table className="tabela">
                <thead><tr><th>Cliente</th><th>CPF/CNPJ</th><th>Recebido em</th><th className="num">Valor</th><th /></tr></thead>
                <tbody>{semNota.map((r) => (
                  <tr key={r.id}>
                    <td><Link className="elo" href={`/clientes/${r.cliente_id}`}>{r.clientes.nome}</Link>{r.observacao && <span className="block text-xs text-apagado">{r.observacao}</span>}</td>
                    <td className="tabular-nums">{documento(r.clientes.documento) || <span className="text-aviso">Falta cadastrar</span>}</td><td className="tabular-nums">{data(r.data)}</td><td className="num font-medium">{reais(r.valor)}</td>
                    <td className="num">{pode && <div className="flex justify-end gap-1.5"><EmitirNota cliente_id={r.cliente_id} cliente={r.clientes.nome} contrato_id={r.contrato_id} recebimento_id={r.id} valor={r.valor} emissao={hoje()} referencia={r.observacao ?? "Honorários advocatícios"} sugestao={ultima} tomador={tomador(r.cliente_id)} /><BotaoAcao acao={marcarRecibo} dados={{ id: r.id }} estilo="discreto">É só recibo</BotaoAcao></div>}</td>
                  </tr>
                ))}</tbody>
              </table>
            ) : <Vazio>Todo recebimento já tem nota ou recibo.</Vazio>}
          </Cartao>
        </div>
      )}
      {aba === "enviar" && (
        <Cartao semMargem>
          {paraEnviar.length ? (
            <table className="tabela">
              <thead><tr><th>Cliente</th><th>Nota</th><th>Referente a</th><th>Vencimento</th><th className="num">Valor</th><th /></tr></thead>
              <tbody>{paraEnviar.map((t) => (
                <tr key={t.id}><td><Link className="elo" href={`/clientes/${t.cliente_id}`}>{t.cliente}</Link></td><td>NF {t.nota_numero}</td><td className="text-texto">{t.referencia}</td><td className="tabular-nums">{data(t.vencimento)}</td><td className="num font-medium">{reais(t.saldo)}</td>
                  <td className="num">{pode && <EnviarMensagem titulo={t} cfg={cfg} automatico={{ whatsapp: whatsappConfigurado(), email: emailConfigurado() }} documentos={docs.filter((d) => d.cliente_id === t.cliente_id)} tipoInicial="nota" texto="Enviar nota" />}</td></tr>
              ))}</tbody>
            </table>
          ) : <Vazio>Todas as notas emitidas já foram enviadas.</Vazio>}
        </Cartao>
      )}
      {(aba === "abertas" || aba === "todas") && (
        <>
          <div className="mb-3"><Busca valor={String(p.q ?? "")} dica="Cliente ou número" /></div>
          <Cartao semMargem>
            {filtradas.length ? (
              <table className="tabela">
                <thead><tr><th>Nota</th><th>Emissão</th><th>Cliente</th><th>Situação</th><th className="num">Valor</th><th className="num">Recebido</th><th /></tr></thead>
                <tbody>{filtradas.map((n) => (
                  <tr key={n.id}>
                    <td className="font-medium tabular-nums">{n.arquivo ? <a className="elo" href={`/api/documento/nota?caminho=${encodeURIComponent(n.arquivo)}`} target="_blank">{n.numero}</a> : n.numero}</td>
                    <td className="tabular-nums">{data(n.emissao)}</td><td><Link className="elo" href={`/clientes/${n.cliente_id}`}>{n.cliente}</Link>{n.referencia && <span className="block text-xs text-apagado">{n.referencia}</span>}</td>
                    <td><SituacaoNota n={n} />{["em_aberto", "parcial"].includes(n.situacao) && <span className="mt-0.5 block text-xs text-apagado">Há {n.dias} dias</span>}{n.recebida_em && <span className="mt-0.5 block text-xs text-apagado">Em {data(n.recebida_em)}</span>}</td>
                    <td className="num">{reais(n.valor)}</td><td className="num">{n.recebido ? reais(n.recebido) : "—"}</td>
                    <td className="num">{pode && !n.cancelada && !n.recebido && <BotaoAcao acao={cancelarNota} dados={{ id: n.id }} estilo="discreto" confirmar={`Cancelar a nota ${n.numero}? Cancele também no portal da prefeitura.`}>Cancelar</BotaoAcao>}</td>
                  </tr>
                ))}</tbody>
                <tfoot><tr><td colSpan={4}>{filtradas.length} notas</td><td className="num">{reais(soma(filtradas.filter((n) => !n.cancelada), (n) => n.valor))}</td><td className="num">{reais(soma(filtradas, (n) => n.recebido))}</td><td /></tr></tfoot>
              </table>
            ) : <Vazio>{aba === "abertas" ? "Nenhuma nota em aberto." : `Nenhuma nota emitida em ${mesCurto(mes)}.`}</Vazio>}
          </Cartao>
        </>
      )}
    </>
  );
}
