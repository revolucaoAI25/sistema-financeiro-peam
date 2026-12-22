"use client";

import clsx from "clsx";
import { useState, type ReactNode } from "react";
import { Escolha, type Opcao } from "@/componentes/escolha";
import { Formulario } from "@/componentes/interativo";
import { Etiqueta } from "@/componentes/ui";
import { data, plural, reais, soma } from "@/lib/formato";
import { confirmarPropostas } from "./acoes";

export type LinhaProposta = { id: string; data: string; valor: number; historico: string; resolver: ReactNode; proposta: { tipo: "lancado" | "receber" | "pagar" | "despesa" | "parceiro" | "movimento"; texto: string; motivo: string; confianca: "certa" | "provavel"; chave: string; cliente_id?: string; sem_contrato?: boolean } | null };
type Mudanca = { cliente_id?: string; categoria_id?: string; descricao?: string };
const O_QUE = { lancado: "Já lançado", receber: "Recebimento", pagar: "Baixa em conta", despesa: "Nova despesa", parceiro: "Reembolso", movimento: "Só no espelho" } as const;
const GRUPOS = [["tarifa", "Tarifas do banco", "Já marcadas. Ficam só no espelho da conta."], ["certa", "Reconhecidas", "Já marcadas. Confira por cima e confirme."], ["provavel", "Parecem ser", "Marque as que estiverem certas ou troque o cliente."], ["nada", "Diga o que são", "Escolha o cliente ou a categoria. O sistema aprende e reconhece da próxima vez."]] as const;

/** Tira do histórico o que o banco repete, para virar uma descrição legível. */
const limpar = (h: string) => h.split(" - ").filter((p) => !/^(pix|enviado|recebido|pagamento de boleto|transfer|ted|cobran)/i.test(p.trim())).join(" ").replace(/\d{2}\/\d{2}( \d{2}:\d{2})?/g, "").replace(/\b\d{6,}\b/g, "").replace(/\s+/g, " ").trim() || h;

const Recolher = ({ se, texto, children }: { se: boolean; texto: string; children: ReactNode }) => (se ? <details><summary className="px-4 py-3 text-sm text-texto">{texto}</summary><div className="border-t border-linha">{children}</div></details> : children);

export function Propostas({ conta_id, linhas, clientes, categorias, podeLancar, custas }: { conta_id: string; linhas: LinhaProposta[]; clientes: Opcao[]; categorias: Opcao[]; podeLancar: boolean; custas: boolean }) {
  const [marcadas, setMarcadas] = useState(() => new Set(linhas.filter((l) => l.proposta?.confianca === "certa").map((l) => l.id)));
  const [mudancas, setMudancas] = useState<Record<string, Mudanca>>({});
  const marcar = (ids: string[], sim: boolean) => setMarcadas((m) => { const n = new Set(m); ids.forEach((i) => (sim ? n.add(i) : n.delete(i))); return n; });
  const mudar = (id: string, m: Mudanca) => { setMudancas((x) => ({ ...x, [id]: { ...x[id], ...m } })); marcar([id], true); };
  const definida = (l: LinhaProposta) => !!l.proposta || !!mudancas[l.id]?.cliente_id || !!mudancas[l.id]?.categoria_id;
  const itens = linhas.filter((l) => marcadas.has(l.id) && definida(l));
  const envio = itens.map((l) => { const m = mudancas[l.id]; return { linha: l.id, chave: l.proposta?.chave, ...(m?.cliente_id && m.cliente_id !== l.proposta?.cliente_id ? { cliente_id: m.cliente_id } : {}), ...(m?.categoria_id ? { categoria_id: m.categoria_id, descricao: m.descricao || limpar(l.historico) } : {}) }; });
  const corpo = GRUPOS.map(([g, titulo, dica]) => {
    const ls = linhas.filter((l) => (l.proposta?.tipo === "movimento" ? "tarifa" : (l.proposta?.confianca ?? "nada")) === g);
    if (!ls.length) return null;
    const possiveis = ls.filter(definida);
    return (
      <section key={g} className="cartao overflow-clip">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-linha px-4 py-3">
          <div><h2 className="text-[15px] font-semibold">{titulo} <span className="font-normal text-apagado tabular-nums">{ls.length}</span></h2><p className="text-[13px] text-texto">{dica}</p></div>
          {podeLancar && possiveis.length > 1 && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-marca" checked={possiveis.every((l) => marcadas.has(l.id))} onChange={(e) => marcar(possiveis.map((l) => l.id), e.target.checked)} />Marcar todas</label>}
        </div>
        <Recolher se={g === "tarifa"} texto={`Ver as ${ls.length}, no total de ${reais(soma(ls, (l) => -l.valor))}`}><ul className="divide-y divide-linha/70">
          {ls.map((l) => {
            const p = l.proposta, m = mudancas[l.id] ?? {}, entrada = l.valor > 0, marcada = marcadas.has(l.id) && definida(l), trocou = !!m.cliente_id && m.cliente_id !== p?.cliente_id;
            return (
              <li key={l.id} className={clsx("grid gap-x-4 gap-y-2 px-4 py-3 lg:grid-cols-[1.25rem_minmax(0,1fr)_8rem_minmax(0,1.15fr)_auto] lg:items-center", marcada && "bg-marca-claro/45")}>
                <input type="checkbox" aria-label={`Confirmar ${l.historico}, ${reais(l.valor)}`} disabled={!podeLancar || !definida(l)} checked={marcada} onChange={(e) => marcar([l.id], e.target.checked)} className="size-4 accent-marca max-lg:absolute max-lg:mt-1" />
                <div className="min-w-0 text-sm max-lg:pl-8"><span className="block break-words">{l.historico}</span><span className="text-xs text-apagado tabular-nums">{data(l.data)}</span></div>
                <span className={clsx("text-sm font-semibold tabular-nums max-lg:pl-8 lg:text-right", entrada && "text-ok")}>{reais(l.valor)}</span>
                <div className="min-w-0 text-sm max-lg:pl-8">
                  {entrada && !custas && (!p || p.tipo === "receber") ? <>
                    <Escolha opcoes={clientes} valor={m.cliente_id ?? p?.cliente_id ?? ""} aoEscolher={(v) => mudar(l.id, { cliente_id: v })} dica="Quem pagou?" />
                    {trocou ? <span className="mt-1 block text-xs text-apagado">A baixa entra na parcela em aberto deste cliente, se houver.</span> : p && <span className="mt-1 block text-xs text-apagado">{p.motivo}{p.sem_contrato && ". Sem contrato: falta dizer quem divide a comissão"}</span>}
                  </> : p && !m.categoria_id ? <><span className="flex flex-wrap items-center gap-1.5"><Etiqueta tom={p.confianca === "certa" ? "ok" : "neutro"}>{O_QUE[p.tipo]}</Etiqueta><span>{p.texto}</span></span><span className="mt-0.5 block text-xs text-apagado">{p.motivo}</span></>
                    : custas ? <span className="text-apagado">Lance em Custas de clientes e volte aqui.</span>
                    : <div className="grid gap-2 sm:grid-cols-2"><input className="campo" aria-label="Descrição da despesa" value={m.descricao ?? limpar(l.historico)} onChange={(e) => setMudancas((x) => ({ ...x, [l.id]: { ...x[l.id], descricao: e.target.value } }))} /><Escolha opcoes={categorias} valor={m.categoria_id ?? ""} aoEscolher={(v) => mudar(l.id, { categoria_id: v })} dica="Categoria da despesa" /></div>}
                </div>
                <div className="max-lg:pl-8 lg:text-right">{l.resolver}</div>
              </li>
            );
          })}
        </ul></Recolher>
      </section>
    );
  });
  if (!podeLancar) return <div className="space-y-5">{corpo}</div>;
  return (
    <Formulario acao={confirmarPropostas} semBotoes={(pendente) => (
      <div className="sticky bottom-3 z-10 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-cartao bg-marca px-4 py-3 text-white shadow-lg">
        <p className="text-sm">{itens.length ? <><strong>{plural(itens.length, "linha marcada", "linhas marcadas")}</strong> · entram {reais(soma(itens.filter((l) => l.valor > 0), (l) => l.valor))} · saem {reais(soma(itens.filter((l) => l.valor < 0), (l) => -l.valor))}</> : "Marque as linhas que estão certas."}</p>
        <button type="submit" disabled={!itens.length || pendente} className="rounded-full bg-areia-clara px-5 py-2 text-sm font-semibold text-marca hover:bg-white disabled:opacity-60">{pendente ? "Lançando…" : "Confirmar marcadas"}</button>
      </div>
    )}>
      <input type="hidden" name="conta_id" value={conta_id} /><input type="hidden" name="itens" value={JSON.stringify(envio)} />
      <div className="space-y-5">{corpo}</div>
    </Formulario>
  );
}
