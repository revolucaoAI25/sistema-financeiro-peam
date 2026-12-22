import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnviarMensagem, type DocumentoAnexo } from "@/componentes/enviar";
import { SituacaoNota, SituacaoTitulo } from "@/componentes/etiquetas";
import { BotaoAcao, Dialogo, Formulario } from "@/componentes/interativo";
import { Abas, Alerta, Area, BotaoLink, Cabecalho, Campo, Cartao, Etiqueta, Numero, Selecao, Texto, Vazio } from "@/componentes/ui";
import { caixinhas, configuracao, equipe, todas, uma } from "@/lib/dados";
import { emailConfigurado, whatsappConfigurado } from "@/lib/envio";
import { data, dataHora, documento, hoje, porcento, reais, soma, somaDias, telefone, plural } from "@/lib/formato";
import { AREAS, CANAIS, CLASSIFICACOES, FORMAS, MODALIDADES, TIPOS_CLIENTE, TIPOS_CUSTA, TIPOS_DOCUMENTO } from "@/lib/rotulos";
import { exigirUsuario, podeLancar } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import type { Cliente, Contrato, Nota, Recebimento, Titulo } from "@/lib/tipos";
import { enviarDocumento, excluirDocumento, salvarObservacoes, situacaoCliente, unirClientes } from "../acoes";

type Documento = DocumentoAnexo & { validade: string | null; tamanho: number | null; contrato_id: string | null };
type Custa = { id: string; data: string; tipo: keyof typeof TIPOS_CUSTA; descricao: string; valor: number };
type Comunicacao = { id: string; tipo: string; canal: string; mensagem: string; situacao: string; erro: string | null; automatica: boolean; criado_em: string };

export async function generateMetadata({ params }: PageProps<"/clientes/[id]">): Promise<Metadata> {
  const { data: x } = await (await banco()).from("clientes").select("nome").eq("id", (await params).id).maybeSingle();
  return { title: x?.nome ?? "Cliente" };
}

export default async function Pagina({ params, searchParams }: PageProps<"/clientes/[id]">) {
  const { id } = await params;
  const aba = String((await searchParams).aba ?? "contratos");
  const [u, db] = [await exigirUsuario(), await banco()];
  const c = uma<Cliente>(await db.from("clientes").select("*").eq("id", id).maybeSingle());
  if (!c) notFound();
  const de = <T,>(tabela: string, campos: string, ordem: string, crescente = false) => todas<T>((a, b) => db.from(tabela).select(campos).eq("cliente_id", id).order(ordem, { ascending: crescente }).order("id").range(a, b));
  const [contratos, titulos, recebimentos, notas, docs, custas, mensagens, cfg, eq, cx] = await Promise.all([
    de<Contrato>("contratos", "*, contrato_distribuicao(*), contrato_repasses(*)", "inicio"), de<Titulo>("v_titulos", "*", "vencimento"),
    de<Recebimento>("recebimentos", "*, clientes(nome, documento), notas(numero), recebimento_distribuicao(*), recebimento_repasses(*)", "data"), de<Nota>("v_notas", "*", "emissao"), de<Documento>("documentos", "*", "criado_em"),
    de<Custa>("custas", "*", "data"), de<Comunicacao>("comunicacoes", "*", "criado_em"), configuracao(), equipe(), caixinhas(),
  ]);
  const outros = aba === "observacoes" ? await todas<{ id: string; nome: string; documento: string | null }>((a, b) => db.from("clientes").select("id, nome, documento").neq("id", id).order("nome").order("id").range(a, b)) : [];
  const sigla = new Map([...eq, ...cx].map((x) => [x.id, x.sigla]));
  const abertos = titulos.filter((t) => ["aberto", "parcial", "atrasado"].includes(t.situacao)).reverse();
  const atrasados = abertos.filter((t) => t.situacao === "atrasado");
  const saldoCustas = soma(custas, (x) => (["adiantamento", "reembolso"].includes(x.tipo) ? x.valor : -x.valor));
  const vencendo = docs.filter((d) => d.validade && d.validade <= somaDias(hoje(), 15));
  const pode = podeLancar(u);
  const contato = [c.contato, telefone(c.whatsapp), c.email, c.telefone].filter(Boolean).join(" · ");
  return (
    <>
      <Cabecalho titulo={<>{c.nome} {!c.ativo && <Etiqueta>Arquivado</Etiqueta>}</>} voltar={{ href: "/clientes", texto: "Clientes" }}
        descricao={<>{TIPOS_CLIENTE[c.tipo]} · {AREAS[c.area]}{c.documento && ` · ${documento(c.documento)}`}<br />{contato || <span className="text-latao">Sem telefone nem e-mail cadastrado</span>}{` · Prefere ${CANAIS[c.canal].replace("E-mail", "e-mail")}`}</>}>
        {pode && <>
          <BotaoLink href={`/clientes/${id}/editar`}>Editar</BotaoLink>
          <BotaoLink href={`/contratos/novo?cliente=${id}`}>Novo contrato</BotaoLink>
          <BotaoLink href={`/lancar?cliente=${id}`} estilo="primario">Lançar recebimento</BotaoLink>
        </>}
      </Cabecalho>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Numero rotulo="Já pagou" valor={reais(soma(recebimentos, (r) => r.valor))} detalhe={recebimentos.length ? `${recebimentos.length} pagamentos, último em ${data(recebimentos[0].data)}` : "Nenhum pagamento"} />
        <Numero rotulo="Em atraso" valor={reais(soma(atrasados, (t) => t.saldo))} tom={atrasados.length ? "perigo" : undefined} detalhe={atrasados.length ? `Desde ${data(atrasados[0].vencimento)}` : "Em dia"} />
        <Numero rotulo="A vencer" valor={reais(soma(abertos.filter((t) => t.situacao !== "atrasado"), (t) => t.saldo))} detalhe={plural(abertos.length - atrasados.length, "parcela", "parcelas")} />
        <Numero rotulo="Saldo de custas" valor={reais(saldoCustas)} tom={saldoCustas < 0 ? "perigo" : undefined} detalhe={custas.length ? "Dinheiro do cliente para despesas" : "Sem movimento"} href={`/custas?cliente=${id}`} />
      </div>
      {vencendo.length > 0 && <div className="mb-4"><Alerta>{vencendo.map((d) => `${d.nome} ${d.validade! < hoje() ? "venceu" : "vence"} em ${data(d.validade)}`).join(". ")}.</Alerta></div>}
      <Abas atual={aba} itens={([["contratos", "Contratos", contratos.length], ["parcelas", "Parcelas", titulos.length], ["pagamentos", "Pagamentos", recebimentos.length], ["notas", "Notas", notas.length], ["documentos", "Documentos", docs.length], ["mensagens", "Mensagens", mensagens.length], ["observacoes", "Observações"]] as const).map(([i, t, n]) => ({ id: i, texto: t, total: n, href: `?aba=${i}` }))} />

      {aba === "contratos" && (contratos.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {contratos.map((k) => {
            const meus = titulos.filter((t) => t.contrato_id === k.id && t.situacao !== "cancelado");
            const recebido = soma(recebimentos.filter((r) => r.contrato_id === k.id), (r) => r.valor);
            const total = soma(meus, (t) => t.valor);
            return (
              <Cartao key={k.id} titulo={<>{k.titulo} {k.status !== "ativo" && <Etiqueta>{k.status === "suspenso" ? "Suspenso" : "Encerrado"}</Etiqueta>}</>} acoes={pode && <BotaoLink pequeno href={`/contratos/${k.id}`}>Editar</BotaoLink>}>
                <p className="text-sm">{MODALIDADES[k.modalidade]}{k.valor_parcela > 0 && <> de <strong className="tabular-nums">{reais(k.valor_parcela)}</strong></>}{k.modalidade === "parcelado" && ` × ${k.parcelas}${k.valor_entrada ? ` mais entrada de ${reais(k.valor_entrada)}` : ""}`}{k.modalidade !== "avulso" && `, todo dia ${k.dia_vencimento}`}</p>
                <p className="mt-1 text-sm text-texto">{CLASSIFICACOES[k.classificacao as "honorarios"]} · {AREAS[k.area]} · {FORMAS[k.forma as "pix"]} · desde {data(k.inicio)}{k.processo && ` · ${k.processo}`}</p>
                <p className="mt-2 text-sm text-texto">{k.contrato_distribuicao.map((d) => `${sigla.get(d.profissional_id ?? d.caixinha_id ?? "")} ${porcento(d.percentual)}`).join(" · ") || <span className="text-latao">Sem distribuição definida</span>}{k.contrato_repasses.map((r) => ` · Repasse a ${r.favorecido}: ${r.tipo === "fixo" ? reais(r.valor) : porcento(r.percentual ?? 0)}`)}</p>
                {k.modalidade === "parcelado" && total > 0 && <div className="mt-3"><div className="h-1.5 overflow-hidden rounded-full bg-suave"><div className="h-full rounded-full bg-verde-vivo" style={{ width: `${Math.min(100, (recebido / total) * 100)}%` }} /></div><p className="mt-1 text-xs text-apagado tabular-nums">{reais(recebido)} de {reais(total)}</p></div>}
                {k.observacoes && <p className="mt-2 text-sm whitespace-pre-line text-texto">{k.observacoes}</p>}
              </Cartao>
            );
          })}
        </div>
      ) : <Cartao><Vazio acao={pode && <BotaoLink href={`/contratos/novo?cliente=${id}`}>Incluir contrato</BotaoLink>}>O contrato define as parcelas, a nota e a parte de cada advogado.</Vazio></Cartao>)}

      {aba === "parcelas" && <Cartao semMargem>{titulos.length ? (
        <table className="tabela"><thead><tr><th>Vencimento</th><th>Referência</th><th>Situação</th><th>Nota</th><th className="num">Valor</th><th className="num">Pago</th><th /></tr></thead>
          <tbody>{titulos.map((t) => (
            <tr key={t.id}><td className="tabular-nums">{data(t.vencimento)}</td><td>{t.referencia}</td><td><SituacaoTitulo t={t} /></td><td>{t.nota_numero ? `NF ${t.nota_numero}` : "—"}</td><td className="num">{reais(t.valor)}</td><td className="num">{t.valor_pago ? reais(t.valor_pago) : "—"}</td>
              <td className="num">{pode && ["aberto", "parcial", "atrasado"].includes(t.situacao) && <div className="flex justify-end gap-1.5"><EnviarMensagem titulo={t} cfg={cfg} automatico={{ whatsapp: whatsappConfigurado(), email: emailConfigurado() }} documentos={docs} tipoInicial={t.situacao === "atrasado" ? "cobranca" : t.nota_numero && !t.enviado_em ? "nota" : "lembrete"} /><BotaoLink pequeno href={`/lancar?titulo=${t.id}`}>Recebi</BotaoLink></div>}</td></tr>
          ))}</tbody></table>
      ) : <Vazio>Nenhuma parcela. Elas nascem do contrato.</Vazio>}</Cartao>}

      {aba === "pagamentos" && <Cartao semMargem>{recebimentos.length ? (
        <table className="tabela"><thead><tr><th>Data</th><th>Contrato</th><th>Classificação</th><th>Forma</th><th>Nota</th><th className="num">Valor</th><th /></tr></thead>
          <tbody>{recebimentos.map((r) => <tr key={r.id}><td className="tabular-nums">{data(r.data)}</td><td>{contratos.find((k) => k.id === r.contrato_id)?.titulo ?? "Avulso"}{r.observacao && <span className="block text-xs text-apagado">{r.observacao}</span>}</td><td>{CLASSIFICACOES[r.classificacao as "honorarios"]}</td><td>{FORMAS[r.forma as "pix"]}</td><td>{r.notas ? `NF ${r.notas.numero}` : r.recibo ? "Recibo" : <Etiqueta tom="aviso">Emitir</Etiqueta>}</td><td className="num font-medium">{reais(r.valor)}</td><td className="num">{pode && <BotaoLink pequeno estilo="discreto" href={`/lancar?id=${r.id}`}>Editar</BotaoLink>}</td></tr>)}</tbody>
          <tfoot><tr><td colSpan={5}>Total</td><td className="num">{reais(soma(recebimentos, (r) => r.valor))}</td><td /></tr></tfoot></table>
      ) : <Vazio>Nenhum pagamento registrado.</Vazio>}</Cartao>}

      {aba === "notas" && <Cartao semMargem>{notas.length ? (
        <table className="tabela"><thead><tr><th>Nota</th><th>Emissão</th><th>Referente a</th><th>Situação</th><th className="num">Valor</th></tr></thead>
          <tbody>{notas.map((n) => <tr key={n.id}><td className="font-medium">{n.arquivo ? <a className="elo" target="_blank" href={`/api/documento/nota?caminho=${encodeURIComponent(n.arquivo)}`}>{n.numero}</a> : n.numero}</td><td className="tabular-nums">{data(n.emissao)}</td><td>{n.referencia ?? "—"}</td><td><SituacaoNota n={n} /></td><td className="num">{reais(n.valor)}</td></tr>)}</tbody></table>
      ) : <Vazio>Nenhuma nota registrada.</Vazio>}</Cartao>}

      {aba === "documentos" && <Cartao titulo="Documentos" semMargem acoes={pode && (
        <Dialogo botao="Anexar" titulo="Anexar documento" pequeno>
          <Formulario acao={enviarDocumento} enviar="Anexar">
            <input type="hidden" name="cliente_id" value={id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Arquivo" className="sm:col-span-2" dica="PDF, imagem, Word ou Excel, até 4 MB."><input type="file" name="arquivo" required className="campo" accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xlsx" /></Campo>
              <Campo rotulo="Tipo"><Selecao name="tipo" opcoes={TIPOS_DOCUMENTO} defaultValue="contrato" /></Campo>
              <Campo rotulo="Validade" dica="Para certidões. O sistema avisa antes de vencer."><Texto name="validade" type="date" /></Campo>
              {contratos.length > 0 && <Campo rotulo="Contrato" className="sm:col-span-2"><Selecao name="contrato_id" vazio="Do cliente em geral" opcoes={contratos.map((k) => ({ valor: k.id, texto: k.titulo }))} /></Campo>}
            </div>
          </Formulario>
        </Dialogo>
      )}>{docs.length ? (
        <table className="tabela"><thead><tr><th>Documento</th><th>Tipo</th><th>Contrato</th><th>Incluído em</th><th>Validade</th><th /></tr></thead>
          <tbody>{docs.map((d) => <tr key={d.id}><td><a className="elo" target="_blank" href={`/api/documento/${d.id}`}>{d.nome}</a></td><td>{TIPOS_DOCUMENTO[d.tipo as "nota"]}</td><td className="text-texto">{contratos.find((k) => k.id === d.contrato_id)?.titulo ?? "—"}</td><td className="tabular-nums">{data(d.criado_em)}</td><td className="tabular-nums">{d.validade ? data(d.validade) : "—"}</td><td className="num">{pode && <BotaoAcao acao={excluirDocumento} dados={{ id: d.id }} estilo="discreto" confirmar={`Excluir ${d.nome}? O arquivo é apagado de vez.`}>Excluir</BotaoAcao>}</td></tr>)}</tbody></table>
      ) : <Vazio>Contratos, notas, boletos e relatórios deste cliente ficam aqui.</Vazio>}</Cartao>}

      {aba === "mensagens" && <Cartao semMargem>{mensagens.length ? (
        <ul className="divide-y divide-linha/70">{mensagens.map((m) => <li key={m.id} className="px-4 py-3 text-sm"><p className="flex flex-wrap items-center gap-2"><strong>{{ nota: "Nota enviada", lembrete: "Lembrete", cobranca: "Cobrança", outro: "Mensagem" }[m.tipo]}</strong><span className="text-texto">por {{ whatsapp: "WhatsApp", email: "e-mail", telefone: "telefone", outro: "outro meio" }[m.canal]} · {dataHora(m.criado_em)}</span>{m.automatica && <Etiqueta>Automática</Etiqueta>}{m.situacao === "falhou" && <Etiqueta tom="perigo">Não saiu</Etiqueta>}</p><p className="mt-1 max-w-prose whitespace-pre-line text-texto">{m.mensagem}</p>{m.erro && <p className="mt-1 text-xs text-perigo">{m.erro}</p>}</li>)}</ul>
      ) : <Vazio>Notas, lembretes e cobranças enviados ficam registrados aqui.</Vazio>}</Cartao>}

      {aba === "observacoes" && <Cartao>{pode ? (
        <><Formulario acao={salvarObservacoes} enviar="Salvar observações"><input type="hidden" name="id" value={id} /><Area name="observacoes" rows={8} aria-label="Observações" defaultValue={c.observacoes ?? ""} placeholder="Combinados, particularidades, quem procurar." /></Formulario>
          <div className="mt-6 flex flex-wrap gap-2 border-t border-linha pt-4"><Dialogo botao="Unir cadastro duplicado" titulo="Unir cadastro duplicado" pequeno><Formulario acao={unirClientes} enviar="Unir cadastros"><input type="hidden" name="fica" value={id} />
            <p className="mb-4 text-sm text-texto">Contratos, pagamentos, notas e documentos do outro cadastro passam para {c.nome}. O outro cadastro é apagado. Não dá para desfazer.</p>
            <Campo rotulo="Cadastro que será absorvido"><Selecao name="sai" required vazio="Escolha" opcoes={outros.map((x) => ({ valor: x.id, texto: x.documento ? `${x.nome} (${documento(x.documento)})` : x.nome }))} /></Campo></Formulario></Dialogo><BotaoAcao acao={situacaoCliente} dados={{ id, ativo: String(!c.ativo) }} estilo={c.ativo ? "perigo" : "secundario"} confirmar={c.ativo ? "Arquivar este cliente? Ele sai das listas, mas o histórico fica." : undefined}>{c.ativo ? "Arquivar cliente" : "Reativar cliente"}</BotaoAcao></div></>
      ) : <p className="text-sm whitespace-pre-line">{c.observacoes || "Sem observações."}</p>}</Cartao>}
    </>
  );
}
