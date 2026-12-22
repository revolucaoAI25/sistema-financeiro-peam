"use client";

import clsx from "clsx";
import { useState } from "react";
import { EditorDistribuicao, EditorRepasses } from "@/componentes/distribuicao";
import { deFatias, fatiasJson, totalFatias, totalRepasse, type LinhaFatia, type LinhaRepasse, type Pessoa } from "@/lib/fatias";
import { Escolha } from "@/componentes/escolha";
import { Formulario } from "@/componentes/interativo";
import { Campo, estiloBotao, Marcar, Moeda, Selecao, Texto } from "@/componentes/ui";
import { data as fdata, decimal, documento, lerValor, mesDe, nomeMes, porcento, reais } from "@/lib/formato";
import { AREAS, CLASSIFICACOES, FORMAS } from "@/lib/rotulos";
import type { Contrato } from "@/lib/tipos";
import { lancarRecebimento } from "./acoes";

type ClienteOpcao = { id: string; nome: string; documento: string | null; area: string };
export type TituloAberto = { id: string; cliente_id: string; contrato_id: string | null; referencia: string; vencimento: string; saldo: number; situacao: string; nota_id: string | null; nota_numero: string | null };
export type NotaAberta = { id: string; cliente_id: string; numero: string; valor: number; emissao: string };
export type Inicial = {
  id?: string; cliente_id: string; contrato_id: string; titulo_id: string; conta_id: string; data: string; valor: string; area: string; classificacao: string; forma: string; comprovante: "nota" | "recibo" | "depois"; nota_id: string; nota_numero: string;
  competencia: string; conta_receita: boolean; conta_comissao: boolean; observacao: string; dist: LinhaFatia[]; repasses: LinhaRepasse[]; linha_id?: string; linha_texto?: string;
};

const repassesDe = (k?: Contrato): LinhaRepasse[] => (k?.contrato_repasses ?? []).map((r) => ({ ...r, percentual: r.percentual ? String(Math.round(r.percentual * 1e4) / 100).replace(".", ",") : "", valor: r.valor ? decimal(r.valor) : "" }));

export function FormularioRecebimento({ inicial, clientes, contratos, titulos, notas, contas, equipe, caixinhas, parametros }: {
  inicial: Inicial; clientes: ClienteOpcao[]; contratos: Contrato[]; titulos: TituloAberto[]; notas: NotaAberta[]; contas: { id: string; nome: string }[]; equipe: (Pessoa & { reserva: boolean })[]; caixinhas: Pessoa[]; parametros: { imposto: number; reserva_caixa: number; teto_distribuicao: number };
}) {
  const [f, setF] = useState(inicial);
  const mudar = (m: Partial<Inicial>) => setF((a) => ({ ...a, ...m }));
  const meusContratos = contratos.filter((k) => k.cliente_id === f.cliente_id && (k.status !== "encerrado" || k.id === f.contrato_id));
  const meusTitulos = titulos.filter((t) => t.cliente_id === f.cliente_id);
  const minhasNotas = notas.filter((n) => n.cliente_id === f.cliente_id);

  const aplicarContrato = (id: string): Partial<Inicial> => {
    const k = contratos.find((x) => x.id === id);
    if (!k) return { contrato_id: "", dist: [], repasses: [] };
    return { contrato_id: k.id, area: k.area, classificacao: k.classificacao, forma: f.linha_id ? f.forma : k.forma, dist: deFatias(k.contrato_distribuicao), repasses: repassesDe(k), comprovante: k.emite_nota ? (f.comprovante === "recibo" ? "nota" : f.comprovante) : "recibo" };
  };
  const aplicarTitulo = (t: TituloAberto): Partial<Inicial> => ({
    ...(t.contrato_id ? aplicarContrato(t.contrato_id) : {}), titulo_id: t.id, valor: f.linha_id ? f.valor : decimal(t.saldo),
    ...(t.nota_id ? { comprovante: "nota" as const, nota_id: t.nota_id, nota_numero: t.nota_numero ?? "" } : { nota_id: "", nota_numero: "" }),
  });
  const escolherCliente = (id: string) => {
    const cl = clientes.find((x) => x.id === id)!;
    const ks = contratos.filter((k) => k.cliente_id === id && k.status === "ativo");
    const ts = titulos.filter((t) => t.cliente_id === id);
    const mesmoValor = f.linha_id ? ts.filter((t) => t.saldo === lerValor(f.valor)) : [];
    const base: Partial<Inicial> = { cliente_id: id, titulo_id: "", nota_id: "", nota_numero: "", area: cl.area, contrato_id: "", dist: [], repasses: [], comprovante: "nota" };
    const titulo = mesmoValor[0] ?? (ts.length === 1 ? ts[0] : undefined);
    mudar({ ...base, ...(titulo ? aplicarTitulo(titulo) : ks.length === 1 ? aplicarContrato(ks[0].id) : {}) });
  };

  const valor = lerValor(f.valor) || 0;
  const abatido = f.repasses.reduce((t, r) => t + (r.abate_base ? totalRepasse(r, valor, parametros.imposto) : 0), 0);
  const base = Math.max(0, valor - abatido) * (1 - parametros.imposto);
  const pct = totalFatias(f.dist);
  const mesDoDinheiro = f.data ? mesDe(f.data) : "";
  const titulo = titulos.find((t) => t.id === f.titulo_id);

  return (
    <Formulario acao={lancarRecebimento} enviar={f.id ? "Salvar alterações" : "Lançar recebimento"} rodape={!f.id && !f.linha_id && <button type="submit" name="continuar" value="1" className={estiloBotao()}>Lançar e abrir outro</button>}>
      {(["cliente_id", "contrato_id", "titulo_id", "nota_id"] as const).map((n) => <input key={n} type="hidden" name={n} value={f[n]} />)}
      {f.id && <input type="hidden" name="id" value={f.id} />}
      {f.linha_id && <input type="hidden" name="linha_id" value={f.linha_id} />}
      <input type="hidden" name="distribuicao" value={fatiasJson(f.dist)} />
      <input type="hidden" name="repasses" value={JSON.stringify(f.repasses.map((r) => ({ favorecido: r.favorecido, total: totalRepasse(r, valor, parametros.imposto), abate_base: r.abate_base, gera_pagamento: r.gera_pagamento })))} />

      <div className="grid items-start gap-5 xl:grid-cols-[1fr_21rem]">
        <div className="space-y-4">
          <div className="cartao p-5">
            {f.linha_texto && <p className="mb-4 rounded-md bg-verde-claro px-3 py-2 text-sm text-verde">Vindo do extrato: {f.linha_texto}</p>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Cliente" className="sm:col-span-2">
                <Escolha opcoes={clientes.map((x) => ({ valor: x.id, texto: x.nome, detalhe: documento(x.documento) }))} valor={f.cliente_id} aoEscolher={escolherCliente} dica="Digite o nome, CPF ou CNPJ" autoFocus={!f.cliente_id} />
              </Campo>
              {f.cliente_id && (
                <Campo rotulo="Contrato" className="sm:col-span-2" dica={!meusContratos.length ? "Este cliente não tem contrato. Você pode lançar assim mesmo e definir a distribuição abaixo." : undefined}>
                  <Selecao value={f.contrato_id} vazio="Sem contrato" opcoes={meusContratos.map((k) => ({ valor: k.id, texto: k.titulo + (k.status === "ativo" ? "" : ` (${k.status})`) }))} onChange={(e) => mudar({ titulo_id: "", ...aplicarContrato(e.target.value) })} />
                </Campo>
              )}
            </div>
            {meusTitulos.length > 0 && (
              <fieldset className="mt-4">
                <legend className="mb-1 text-[13px] font-medium text-texto">Qual parcela foi paga?</legend>
                <div className="max-h-60 divide-y divide-linha/70 overflow-y-auto rounded-md border border-linha">
                  {meusTitulos.map((t) => (
                    <label key={t.id} className={clsx("flex cursor-pointer items-center gap-3 px-3 py-2 text-sm", f.titulo_id === t.id ? "bg-verde-claro" : "hover:bg-fundo")}>
                      <input type="radio" name="parcela" className="accent-verde" checked={f.titulo_id === t.id} onChange={() => mudar(aplicarTitulo(t))} />
                      <span className="min-w-0 flex-1">{t.referencia}<span className={clsx("block text-xs", t.situacao === "atrasado" ? "text-perigo" : "text-apagado")}>Vence em {fdata(t.vencimento)}{t.nota_numero && ` · NF ${t.nota_numero}`}</span></span>
                      <span className="font-medium tabular-nums">{reais(t.saldo)}</span>
                    </label>
                  ))}
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-fundo"><input type="radio" name="parcela" className="accent-verde" checked={!f.titulo_id} onChange={() => mudar({ titulo_id: "" })} />Nenhuma destas (êxito, sucumbência ou avulso)</label>
                </div>
              </fieldset>
            )}
            <div className="mt-4 grid gap-4 sm:grid-cols-4">
              <Campo rotulo="Valor recebido" dica={titulo && valor > 0 && valor !== titulo.saldo ? (valor < titulo.saldo ? `Faltam ${reais(titulo.saldo - valor)}` : `${reais(valor - titulo.saldo)} a mais`) : undefined}><Moeda name="valor" required value={f.valor} onChange={(e) => mudar({ valor: e.target.value })} /></Campo>
              <Campo rotulo="Data do crédito"><Texto name="data" type="date" required value={f.data} onChange={(e) => mudar({ data: e.target.value })} /></Campo>
              <Campo rotulo="Forma"><Selecao name="forma" opcoes={FORMAS} value={f.forma} onChange={(e) => mudar({ forma: e.target.value })} /></Campo>
              <Campo rotulo="Conta"><Selecao name="conta_id" opcoes={contas.map((x) => ({ valor: x.id, texto: x.nome }))} value={f.conta_id} onChange={(e) => mudar({ conta_id: e.target.value })} /></Campo>
              <Campo rotulo="Área" className="sm:col-span-2"><Selecao name="area" opcoes={AREAS} value={f.area} onChange={(e) => mudar({ area: e.target.value })} /></Campo>
              <Campo rotulo="Classificação" className="sm:col-span-2"><Selecao name="classificacao" opcoes={CLASSIFICACOES} value={f.classificacao} onChange={(e) => mudar({ classificacao: e.target.value })} /></Campo>
            </div>
          </div>

          <div className="cartao p-5">
            <h2 className="mb-3 text-[15px] font-semibold">Nota fiscal</h2>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
              {([["nota", "Tem nota"], ["recibo", "Só recibo"], ["depois", "Emitir depois"]] as const).map(([v, t]) => (
                <label key={v} className="flex items-center gap-2"><input type="radio" name="comprovante" value={v} className="accent-verde" checked={f.comprovante === v} onChange={() => mudar({ comprovante: v })} />{t}</label>
              ))}
            </div>
            {f.comprovante === "nota" && (
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                {minhasNotas.length > 0 && <Campo rotulo="Nota já emitida"><Selecao value={f.nota_id} vazio="Outra nota" opcoes={minhasNotas.map((n) => ({ valor: n.id, texto: `NF ${n.numero} · ${reais(n.valor)} · ${fdata(n.emissao)}` }))} onChange={(e) => mudar({ nota_id: e.target.value, nota_numero: minhasNotas.find((n) => n.id === e.target.value)?.numero ?? "" })} /></Campo>}
                {!(f.nota_id && minhasNotas.some((n) => n.id === f.nota_id)) && <Campo rotulo="Número da nota"><Texto name="nota_numero" inputMode="numeric" value={f.nota_numero} onChange={(e) => mudar({ nota_numero: e.target.value, nota_id: "" })} /></Campo>}
              </div>
            )}
            {f.comprovante === "depois" && <p className="mt-2 text-sm text-texto">O recebimento entra na lista de notas a emitir.</p>}
          </div>

          <div className="cartao p-5">
            <h2 className="mb-3 text-[15px] font-semibold">Distribuição para a equipe</h2>
            <EditorDistribuicao linhas={f.dist} mudar={(dist) => mudar({ dist })} equipe={equipe} caixinhas={caixinhas} teto={parametros.teto_distribuicao} />
            <h3 className="mt-5 mb-2 text-sm font-semibold">Repasses e indicações</h3>
            <EditorRepasses linhas={f.repasses} mudar={(repasses) => mudar({ repasses })} recebido={valor} imposto={parametros.imposto} />
          </div>

          <details className="cartao p-5" open={!f.conta_receita || !f.conta_comissao || (!!f.competencia && `${f.competencia.slice(0, 7)}-01` !== mesDoDinheiro)}>
            <summary className="text-sm font-medium">Observação e casos especiais</summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Observação" className="sm:col-span-2"><Texto name="observacao" value={f.observacao} onChange={(e) => mudar({ observacao: e.target.value })} /></Campo>
              <Campo rotulo="Mês em que conta" dica="Em branco, vale o mês do crédito."><Texto name="competencia" type="month" value={f.competencia.slice(0, 7)} onChange={(e) => mudar({ competencia: e.target.value })} /></Campo>
              <div className="space-y-2 self-end">
                <Marcar name="conta_receita" rotulo="Soma na receita do mês" checked={f.conta_receita} onChange={(e) => mudar({ conta_receita: e.target.checked })} />
                <Marcar name="conta_comissao" rotulo="Gera comissão" checked={f.conta_comissao} onChange={(e) => mudar({ conta_comissao: e.target.checked })} />
              </div>
            </div>
          </details>
        </div>

        <aside className="cartao p-5 xl:sticky xl:top-6">
          <h2 className="mb-3 text-[15px] font-semibold">Como fica</h2>
          <dl className="space-y-1.5 text-sm [&_dd]:tabular-nums [&>div]:flex [&>div]:justify-between [&>div]:gap-3">
            <div><dt>Recebido</dt><dd className="font-medium">{reais(valor)}</dd></div>
            {f.repasses.filter((r) => r.favorecido).map((r, i) => <div key={i} className="text-texto"><dt className="truncate">Repasse a {r.favorecido}</dt><dd>−{reais(totalRepasse(r, valor, parametros.imposto))}</dd></div>)}
            <div className="text-texto"><dt>Imposto ({porcento(parametros.imposto)})</dt><dd>−{reais(Math.max(0, valor - abatido) * parametros.imposto)}</dd></div>
            <div className="text-texto"><dt>Reserva de caixa ({porcento(parametros.reserva_caixa)})</dt><dd>−{reais(base * parametros.reserva_caixa)}</dd></div>
          </dl>
          <hr className="my-3 border-linha" />
          {f.conta_comissao && f.dist.some((x) => x.quem) ? (
            <dl className="space-y-1.5 text-sm [&_dd]:tabular-nums [&>div]:flex [&>div]:justify-between [&>div]:gap-3">
              {f.dist.filter((x) => x.quem).map((x, i) => {
                const p = equipe.find((e) => `p:${e.id}` === x.quem) ?? caixinhas.find((k) => `c:${k.id}` === x.quem);
                const reserva = p && "reserva" in p && !p.reserva ? 0 : parametros.reserva_caixa;
                return <div key={i}><dt className="truncate">{p?.nome}</dt><dd>{reais((base * (1 - reserva) * (lerValor(x.percentual) || 0)) / 100)}</dd></div>;
              })}
            </dl>
          ) : <p className="text-sm text-texto">{f.conta_comissao ? "Sem distribuição: o valor fica todo para o escritório." : "Este recebimento não gera comissão."}</p>}
          {pct > 0 && f.conta_comissao && <p className="mt-3 text-xs text-apagado">Valores com 100% do percentual. Se as despesas do mês pesarem, o fator do fechamento reduz todos na mesma proporção.</p>}
          {mesDoDinheiro && <p className="mt-3 text-xs text-apagado">Conta na receita de {nomeMes(f.competencia ? `${f.competencia.slice(0, 7)}-01` : mesDoDinheiro).toLowerCase()}.</p>}
        </aside>
      </div>
    </Formulario>
  );
}
