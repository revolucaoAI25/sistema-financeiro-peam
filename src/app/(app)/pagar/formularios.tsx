"use client";

import { useState } from "react";
import { Formulario, type Acao } from "@/componentes/interativo";
import { Campo, Marcar, Moeda, Selecao, Texto } from "@/componentes/ui";
import { centavos, data, decimal, lerValor, reais, semAcento, soma } from "@/lib/formato";
import { FORMAS, GRUPOS, type Grupo } from "@/lib/rotulos";
import type { Categoria, Conta, Despesa } from "@/lib/tipos";
import { salvarDespesa, salvarRecorrente } from "./acoes";

export type Recorrente = { id: string; descricao: string; fornecedor: string | null; categoria_id: string; valor: number; valor_parceiro: number; dia_vencimento: number; forma: string; valor_variavel: boolean; inicio: string; fim: string | null; ativo: boolean };

function Comuns({ d, categorias, parceiro }: { d?: Partial<Pick<Despesa, "descricao" | "fornecedor" | "categoria_id" | "valor" | "valor_parceiro">>; categorias: Categoria[]; parceiro: string }) {
  const [valor, setValor] = useState(d?.valor ? decimal(d.valor) : "");
  const [categoria, setCategoria] = useState(d?.categoria_id ?? "");
  const [divide, setDivide] = useState((d?.valor_parceiro ?? 0) > 0);
  const [parte, setParte] = useState(d?.valor_parceiro ? decimal(d.valor_parceiro) : "");
  const [manual, setManual] = useState((d?.valor_parceiro ?? 0) > 0);
  const cat = categorias.find((x) => x.id === categoria);
  const v = lerValor(valor) || 0;
  const calcular = (val: number, pct: number) => (val && pct ? decimal(centavos(val * pct)) : "");
  const pct = cat?.percentual_parceiro || 0.4;
  const parteAtual = divide ? (manual ? parte : calcular(v, pct)) : "";
  return (
    <>
      <Campo rotulo="Descrição" className="sm:col-span-4"><Texto name="descricao" required defaultValue={d?.descricao} autoFocus={!d} /></Campo>
      <Campo rotulo="Quem recebe" className="sm:col-span-2"><Texto name="fornecedor" defaultValue={d?.fornecedor ?? ""} /></Campo>
      <Campo rotulo="Categoria" className="sm:col-span-3">
        <select name="categoria_id" required className="campo" value={categoria} onChange={(e) => { const n = categorias.find((x) => x.id === e.target.value); setCategoria(e.target.value); setDivide((n?.percentual_parceiro ?? 0) > 0); setManual(false); }}>
          <option value="">Escolha a categoria</option>
          {(Object.keys(GRUPOS) as Grupo[]).map((g) => { const cs = categorias.filter((x) => x.grupo === g && (x.ativo || x.id === categoria)); return cs.length > 0 && <optgroup key={g} label={GRUPOS[g]}>{cs.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</optgroup>; })}
        </select>
      </Campo>
      <Campo rotulo="Valor total" className="sm:col-span-3"><Moeda name="valor" required value={valor} onChange={(e) => setValor(e.target.value)} /></Campo>
      <div className="rounded-md bg-suave p-3 sm:col-span-6">
        <Marcar rotulo={`Dividir com ${parceiro}`} checked={divide} onChange={(e) => { setDivide(e.target.checked); setManual(false); }} />
        {divide && <div className="mt-3 flex flex-wrap items-end gap-4"><Campo rotulo="Parte do parceiro" className="w-40"><Moeda value={parteAtual} onChange={(e) => { setManual(true); setParte(e.target.value); }} /></Campo><p className="pb-2 text-sm text-texto">Fica para o escritório: <strong className="tabular-nums">{reais(v - (lerValor(parteAtual) || 0))}</strong></p></div>}
        <input type="hidden" name="valor_parceiro" value={parteAtual} />
      </div>
    </>
  );
}

export function FormularioDespesa({ despesa, categorias, contas, parceiro, hoje, linha }: { despesa?: Despesa; categorias: Categoria[]; contas: Pick<Conta, "id" | "nome">[]; parceiro: string; hoje: string; linha?: { id: string; data: string; valor: number; conta_id: string; historico: string } }) {
  const [pago, setPago] = useState(!!despesa?.pago_em || !!linha);
  return (
    <Formulario acao={salvarDespesa} enviar={despesa ? "Salvar" : "Lançar despesa"}>
      {despesa && <input type="hidden" name="id" value={despesa.id} />}
      {linha && <input type="hidden" name="linha_id" value={linha.id} />}
      <div className="grid gap-4 sm:grid-cols-6">
        <Comuns d={despesa ?? (linha ? { valor: Math.abs(linha.valor), fornecedor: linha.historico } : undefined)} categorias={categorias} parceiro={parceiro} />
        <Campo rotulo="Vencimento" className="sm:col-span-2"><Texto name="vencimento" type="date" required defaultValue={despesa?.vencimento ?? linha?.data ?? hoje} /></Campo>
        <Campo rotulo="Forma" className="sm:col-span-2"><Selecao name="forma" opcoes={FORMAS} defaultValue={despesa?.forma ?? "pix"} /></Campo>
        {!despesa && !linha && <Campo rotulo="Parcelas" className="sm:col-span-2" dica="O valor informado é o de cada parcela."><Texto name="parcelas" type="number" min={1} max={60} defaultValue={1} /></Campo>}
        <div className="sm:col-span-6"><Marcar name="pago" rotulo="Já foi paga" checked={pago} onChange={(e) => setPago(e.target.checked)} /></div>
        {pago && <><Campo rotulo="Paga em" className="sm:col-span-3"><Texto name="pago_em" type="date" required defaultValue={despesa?.pago_em ?? linha?.data ?? hoje} /></Campo><Campo rotulo="Saiu da conta" className="sm:col-span-3"><Selecao name="conta_id" opcoes={contas.map((x) => ({ valor: x.id, texto: x.nome }))} defaultValue={despesa?.conta_id ?? linha?.conta_id ?? contas[0]?.id} /></Campo></>}
        <Campo rotulo="Observação" className="sm:col-span-6"><Texto name="observacao" defaultValue={despesa?.observacao ?? ""} /></Campo>
      </div>
    </Formulario>
  );
}

export function FormularioRecorrente({ recorrente: r, categorias, parceiro, hoje }: { recorrente?: Recorrente; categorias: Categoria[]; parceiro: string; hoje: string }) {
  return (
    <Formulario acao={salvarRecorrente}>
      {r && <input type="hidden" name="id" value={r.id} />}
      <div className="grid gap-4 sm:grid-cols-6">
        <Comuns d={r} categorias={categorias} parceiro={parceiro} />
        <Campo rotulo="Vence todo dia" className="sm:col-span-3"><Texto name="dia_vencimento" type="number" min={1} max={31} required defaultValue={r?.dia_vencimento ?? 10} /></Campo>
        <Campo rotulo="Forma" className="sm:col-span-3"><Selecao name="forma" opcoes={FORMAS} defaultValue={r?.forma ?? "boleto"} /></Campo>
        <Campo rotulo="Início" className="sm:col-span-3"><Texto name="inicio" type="date" required defaultValue={r?.inicio ?? hoje} /></Campo>
        <Campo rotulo="Fim" className="sm:col-span-3"><Texto name="fim" type="date" defaultValue={r?.fim ?? ""} /></Campo>
        <div className="sm:col-span-6"><Marcar name="valor_variavel" rotulo="O valor muda todo mês" dica="O valor acima vira previsão; confira na hora de pagar." defaultChecked={r?.valor_variavel} /></div>
      </div>
    </Formulario>
  );
}

/** Marca várias despesas e registra o pagamento de uma vez (ex.: folha do dia 10). */
type Marcavel = { id: string; descricao: string; detalhe?: string; valor: number; vencimento: string };
/** Marca várias contas (ou parcelas de clientes) e registra tudo com a mesma data. */
export function Varias({ itens, contas, hoje, acao, verbo, campoData, campoConta }: { itens: Marcavel[]; contas: Pick<Conta, "id" | "nome">[]; hoje: string; acao: Acao; verbo: string; campoData: [string, string]; campoConta: string }) {
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const vistos = itens.filter((d) => semAcento(`${d.descricao} ${d.detalhe ?? ""}`).includes(semAcento(busca)));
  const todos = vistos.length > 0 && vistos.every((d) => marcadas.includes(d.id));
  return (
    <Formulario acao={acao} enviar={marcadas.length ? `${verbo} ${marcadas.length} · ${reais(soma(itens.filter((d) => marcadas.includes(d.id)), (d) => d.valor))}` : verbo}>
      <input type="hidden" name="ids" value={marcadas.join(",")} />
      <div className="mb-3 flex items-center gap-3"><Texto type="search" aria-label="Buscar na lista" placeholder="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} /><button type="button" className="elo shrink-0 text-sm" onClick={() => setMarcadas(todos ? marcadas.filter((x) => !vistos.some((v) => v.id === x)) : [...new Set([...marcadas, ...vistos.map((d) => d.id)])])}>{todos ? "Desmarcar todas" : "Marcar todas"}</button></div>
      <div className="max-h-72 divide-y divide-linha/70 overflow-y-auto rounded-lg border border-linha">
        {vistos.map((d) => (
          <label key={d.id} className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-fundo"><input type="checkbox" className="size-4 accent-marca" checked={marcadas.includes(d.id)} onChange={(e) => setMarcadas(e.target.checked ? [...marcadas, d.id] : marcadas.filter((x) => x !== d.id))} /><span className="min-w-0 flex-1"><span className="block truncate">{d.descricao}</span><span className={`block truncate text-xs ${d.vencimento < hoje ? "text-perigo" : "text-apagado"}`}>{d.vencimento < hoje ? "Venceu" : "Vence"} em {data(d.vencimento)}{d.detalhe && ` · ${d.detalhe}`}</span></span><span className="tabular-nums">{reais(d.valor)}</span></label>
        ))}
        {!vistos.length && <p className="px-3 py-4 text-sm text-texto">Nada encontrado.</p>}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2"><Campo rotulo={campoData[1]}><Texto name={campoData[0]} type="date" required defaultValue={hoje} /></Campo><Campo rotulo={campoConta}><Selecao name="conta_id" opcoes={contas.map((x) => ({ valor: x.id, texto: x.nome }))} /></Campo></div>
    </Formulario>
  );
}
