"use client";

import { Plus, Trash2 } from "lucide-react";
import { porcento, reais } from "@/lib/formato";
import { novoRepasse, totalFatias, totalRepasse, type LinhaFatia, type LinhaRepasse, type Pessoa } from "@/lib/fatias";
import { Campo, estiloBotao, Marcar, Moeda, Selecao, Texto } from "./ui";

export function EditorDistribuicao({ linhas, mudar, equipe, caixinhas, teto = 0.5 }: { linhas: LinhaFatia[]; mudar: (l: LinhaFatia[]) => void; equipe: Pessoa[]; caixinhas: Pessoa[]; teto?: number }) {
  const total = totalFatias(linhas);
  const trocar = (i: number, m: Partial<LinhaFatia>) => mudar(linhas.map((l, j) => (i === j ? { ...l, ...m } : l)));
  return (
    <div>
      <div className="space-y-2">
        {linhas.map((l, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <select aria-label="Quem recebe" className="campo min-w-44 flex-1" value={l.quem} onChange={(e) => trocar(i, { quem: e.target.value })}>
              <option value="">Escolha quem recebe</option>
              <optgroup label="Equipe">{equipe.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.sigla} · {p.nome}</option>)}</optgroup>
              <optgroup label="Caixinhas">{caixinhas.map((c) => <option key={c.id} value={`c:${c.id}`}>{c.sigla} · {c.nome}</option>)}</optgroup>
            </select>
            <div className="relative w-28"><Moeda aria-label="Percentual" placeholder="0" value={l.percentual} onChange={(e) => trocar(i, { percentual: e.target.value })} className="pr-7 text-right" /><span className="pointer-events-none absolute top-2 right-3 text-sm text-apagado">%</span></div>
            <button type="button" aria-label="Remover linha" className="rounded p-2 text-apagado hover:bg-perigo-claro hover:text-perigo" onClick={() => mudar(linhas.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
            {equipe.find((p) => `p:${p.id}` === l.quem)?.socio && <div className="w-full pl-1"><Marcar rotulo="Pagar junto com o pró-labore, fora das parcelas" checked={l.junto_salario} onChange={(e) => trocar(i, { junto_salario: e.target.checked })} /></div>}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-sm">
        <button type="button" className={estiloBotao("discreto", true)} onClick={() => mudar([...linhas, { quem: "", percentual: "", junto_salario: false }])}><Plus size={15} /> Adicionar pessoa</button>
        <span className={total > teto + 1e-9 ? "font-medium text-aviso" : "text-texto"}>
          Equipe {porcento(total)} · escritório {porcento(Math.max(0, 1 - total))}{total > teto + 1e-9 && ` (acima dos ${porcento(teto)} de costume)`}
        </span>
      </div>
    </div>
  );
}

export function EditorRepasses({ linhas, mudar, recebido, imposto }: { linhas: LinhaRepasse[]; mudar: (l: LinhaRepasse[]) => void; recebido?: number; imposto: number }) {
  const trocar = (i: number, m: Partial<LinhaRepasse>) => mudar(linhas.map((l, j) => (i === j ? { ...l, ...m } : l)));
  return (
    <div className="space-y-3">
      {linhas.map((r, i) => (
        <div key={i} className="rounded-md border border-linha p-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_9rem_8rem_auto] sm:items-end">
            <Campo rotulo="Quem recebe o repasse"><Texto value={r.favorecido} onChange={(e) => trocar(i, { favorecido: e.target.value })} /></Campo>
            <Campo rotulo="Tipo"><Selecao opcoes={{ percentual: "Percentual", fixo: "Valor fixo" }} value={r.tipo} onChange={(e) => trocar(i, { tipo: e.target.value as "fixo" })} /></Campo>
            {r.tipo === "fixo"
              ? <Campo rotulo="Valor (R$)"><Moeda value={r.valor} onChange={(e) => trocar(i, { valor: e.target.value })} /></Campo>
              : <Campo rotulo="Percentual (%)"><Moeda value={r.percentual} onChange={(e) => trocar(i, { percentual: e.target.value })} /></Campo>}
            <button type="button" aria-label="Remover repasse" className="mb-0.5 justify-self-start rounded p-2 text-apagado hover:bg-perigo-claro hover:text-perigo" onClick={() => mudar(linhas.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
            {r.tipo === "percentual" && <Marcar rotulo="Calcular depois do imposto" checked={r.apos_imposto} onChange={(e) => trocar(i, { apos_imposto: e.target.checked })} />}
            <Marcar rotulo="Descontar da base das comissões" checked={r.abate_base} onChange={(e) => trocar(i, { abate_base: e.target.checked })} />
            <Marcar rotulo="Criar conta a pagar" checked={r.gera_pagamento} onChange={(e) => trocar(i, { gera_pagamento: e.target.checked })} />
            {recebido !== undefined && <span className="ml-auto text-sm font-medium tabular-nums">{reais(totalRepasse(r, recebido, imposto))}</span>}
          </div>
        </div>
      ))}
      <button type="button" className={estiloBotao("discreto", true)} onClick={() => mudar([...linhas, novoRepasse()])}><Plus size={15} /> Adicionar repasse ou indicação</button>
    </div>
  );
}
