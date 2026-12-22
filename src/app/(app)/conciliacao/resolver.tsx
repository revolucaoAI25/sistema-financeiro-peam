"use client";

import { useState } from "react";
import { Formulario } from "@/componentes/interativo";
import { BotaoLink, Campo, Texto } from "@/componentes/ui";
import { centavos, dataCurta, reais, semAcento } from "@/lib/formato";
import type { Categoria, Conta, Movimento } from "@/lib/tipos";
import { lancarMovimento } from "../contas/acoes";
import { FormularioDespesa } from "../pagar/formularios";
import { conciliarLinha, ignorarLinha, pagarPeloExtrato } from "./acoes";

type Linha = { id: string; data: string; valor: number; historico: string; conta_id: string };
type AbertaPagar = { id: string; descricao: string; valor: number; vencimento: string };

/** Uma linha do banco sem par: achar o lançamento, dar baixa numa conta ou lançar na hora. */
export function Resolver({ linha, livres, abertas, categorias, contas, parceiro, lancar }: { lancar?: string; linha: Linha; livres: Movimento[]; abertas: AbertaPagar[]; categorias: Categoria[]; contas: Pick<Conta, "id" | "nome">[]; parceiro: string }) {
  const entrada = linha.valor > 0;
  const [modo, setModo] = useState<"achar" | "pagar" | "nova" | "outro" | "ignorar">("achar");
  const [marcados, setMarcados] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [despesa, setDespesa] = useState("");
  const filtra = (t: string) => semAcento(t).includes(semAcento(busca));
  const possiveis = livres.filter((m) => Math.sign(m.valor) === Math.sign(linha.valor) && filtra(`${m.favorecido} ${m.descricao} ${m.valor}`)).sort((a, b) => Math.abs(a.valor - linha.valor) - Math.abs(b.valor - linha.valor));
  const contasAPagar = abertas.filter((d) => filtra(`${d.descricao} ${d.valor}`)).sort((a, b) => Math.abs(a.valor + linha.valor) - Math.abs(b.valor + linha.valor));
  const total = centavos(livres.filter((m) => marcados.includes(m.id)).reduce((t, m) => t + m.valor, 0));
  const abas = [["achar", "Já está lançado"], ...(entrada ? [] : [["pagar", "Dar baixa numa conta"], ["nova", "Lançar despesa"]]), ["outro", "Outro movimento"], ["ignorar", "Ignorar"]] as [typeof modo, string][];
  const buscar = <Texto type="search" aria-label="Buscar" placeholder="Buscar por nome ou valor" value={busca} onChange={(e) => setBusca(e.target.value)} className="mb-2" />;
  return (
    <div>
      <p className="mb-4 rounded-md bg-suave px-3 py-2 text-sm">{dataCurta(linha.data)} · <strong className="tabular-nums">{reais(linha.valor)}</strong> · {linha.historico}</p>
      {entrada && <div className="mb-4 rounded-md border border-linha p-3"><p className="mb-2 text-sm">Quer conferir a nota, a divisão ou os repasses antes de lançar?</p><BotaoLink estilo="primario" pequeno href={`/lancar?${lancar ?? `linha=${linha.id}`}`}>Abrir o lançamento completo</BotaoLink></div>}
      <div className="mb-4 flex flex-wrap gap-1.5">{abas.map(([v, t]) => <button key={v} type="button" onClick={() => { setModo(v); setBusca(""); }} className={`rounded-md px-3 py-1.5 text-sm ${modo === v ? "bg-marca-claro font-semibold text-marca" : "text-texto hover:bg-suave"}`}>{t}</button>)}</div>
      {modo === "achar" && (
        <Formulario key="achar" acao={conciliarLinha} enviar="Conciliar">
          <input type="hidden" name="linha_id" value={linha.id} /><input type="hidden" name="movimentos" value={marcados.join(",")} />
          {buscar}
          <div className="max-h-64 divide-y divide-linha/70 overflow-y-auto rounded-md border border-linha">
            {possiveis.slice(0, 80).map((m) => <label key={m.id} className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-fundo"><input type="checkbox" className="size-4 accent-marca" checked={marcados.includes(m.id)} onChange={(e) => setMarcados(e.target.checked ? [...marcados, m.id] : marcados.filter((x) => x !== m.id))} /><span className="min-w-0 flex-1">{m.favorecido}<span className="block text-xs text-apagado">{dataCurta(m.data)} · {m.descricao}</span></span><span className="tabular-nums">{reais(m.valor)}</span></label>)}
            {!possiveis.length && <p className="px-3 py-4 text-sm text-texto">Nenhum lançamento livre perto desta data.</p>}
          </div>
          {marcados.length > 0 && <p className={`mt-2 text-sm ${total === linha.valor ? "text-ok" : "text-aviso"}`}>Marcados: {reais(total)}{total !== linha.valor && `. Diferença de ${reais(centavos(linha.valor - total))}.`}</p>}
        </Formulario>
      )}
      {modo === "pagar" && (
        <Formulario key="pagar" acao={pagarPeloExtrato} enviar="Dar baixa e conciliar">
          <input type="hidden" name="linha_id" value={linha.id} />
          {buscar}
          <div className="max-h-64 divide-y divide-linha/70 overflow-y-auto rounded-md border border-linha">
            {contasAPagar.slice(0, 80).map((d) => <label key={d.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-fundo"><input type="radio" name="despesa_id" value={d.id} className="accent-marca" checked={despesa === d.id} onChange={() => setDespesa(d.id)} /><span className="min-w-0 flex-1">{d.descricao}<span className="block text-xs text-apagado">Vence em {dataCurta(d.vencimento)}</span></span><span className="tabular-nums">{reais(d.valor)}</span></label>)}
            {!contasAPagar.length && <p className="px-3 py-4 text-sm text-texto">Nenhuma conta em aberto.</p>}
          </div>
          <p className="mt-2 text-xs text-apagado">A data e o valor do banco passam a valer.</p>
        </Formulario>
      )}
      {modo === "nova" && <FormularioDespesa key="nova" linha={linha} categorias={categorias} contas={contas} parceiro={parceiro} hoje={linha.data} />}
      {modo === "outro" && (
        <Formulario key="outro" acao={lancarMovimento} enviar="Registrar e conciliar">
          {Object.entries({ linha_id: linha.id, conta_id: linha.conta_id, data: linha.data, valor: Math.abs(linha.valor).toFixed(2), sentido: entrada ? "entrada" : "saida", favorecido: linha.historico }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <Campo rotulo="Descrição" dica="Não entra na receita nem nas despesas. Para custa de cliente ou reembolso do parceiro, lance na tela própria e volte aqui."><Texto name="descricao" required /></Campo>
        </Formulario>
      )}
      {modo === "ignorar" && <Formulario key="ignorar" acao={ignorarLinha} enviar="Ignorar linha"><input type="hidden" name="id" value={linha.id} /><Campo rotulo="Por que ignorar?"><Texto name="motivo" required placeholder="Ex.: estorno no mesmo dia" /></Campo></Formulario>}
    </div>
  );
}
