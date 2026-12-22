"use client";

import clsx from "clsx";
import { useId, useRef, useState } from "react";
import { semAcento } from "@/lib/formato";

export type Opcao = { valor: string; texto: string; detalhe?: string };

/** Campo de busca com lista: digita parte do nome, com ou sem acento, e escolhe. */
export function Escolha({ opcoes, valor, aoEscolher, nome, dica = "Digite para buscar", autoFocus }: { opcoes: Opcao[]; valor: string; aoEscolher: (v: string) => void; nome?: string; dica?: string; autoFocus?: boolean }) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState<string | null>(null);
  const [ativo, setAtivo] = useState(0);
  const lista = useRef<HTMLUListElement>(null);
  const atual = opcoes.find((o) => o.valor === valor);
  const termos = semAcento(busca ?? "").split(/\s+/).filter(Boolean);
  const filtradas = opcoes.filter((o) => termos.every((t) => semAcento(`${o.texto} ${o.detalhe ?? ""}`).includes(t))).slice(0, 60);
  const escolher = (o?: Opcao) => { if (o) aoEscolher(o.valor); setBusca(null); setAberto(false); };
  const mover = (n: number) => { setAberto(true); setAtivo(n); lista.current?.children[n]?.scrollIntoView({ block: "nearest" }); };
  return (
    <div className="relative">
      {nome && <input type="hidden" name={nome} value={valor} />}
      <input
        role="combobox" aria-expanded={aberto} aria-controls={id} aria-autocomplete="list" aria-activedescendant={aberto ? `${id}-${ativo}` : undefined}
        autoComplete="off" autoFocus={autoFocus} className="campo" placeholder={atual ? atual.texto : dica} value={busca ?? atual?.texto ?? ""}
        onFocus={(e) => { e.currentTarget.select(); setAberto(true); setAtivo(0); }}
        onBlur={() => setTimeout(() => { setAberto(false); setBusca(null); }, 120)}
        onChange={(e) => { setBusca(e.target.value); setAberto(true); setAtivo(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); mover(Math.min(ativo + 1, filtradas.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); mover(Math.max(ativo - 1, 0)); }
          else if (e.key === "Enter" && aberto) { e.preventDefault(); escolher(filtradas[ativo]); }
          else if (e.key === "Escape" && aberto) { e.preventDefault(); e.stopPropagation(); setAberto(false); setBusca(null); }
        }}
      />
      {aberto && (
        <ul id={id} ref={lista} role="listbox" className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-linha bg-papel py-1 text-sm shadow-lg">
          {filtradas.map((o, i) => (
            <li key={o.valor} id={`${id}-${i}`} role="option" aria-selected={o.valor === valor} onMouseEnter={() => setAtivo(i)} onMouseDown={(e) => { e.preventDefault(); escolher(o); }}
              className={clsx("cursor-pointer px-3 py-1.5", i === ativo && "bg-marca-claro")}>
              {o.texto}{o.detalhe && <span className="block text-xs text-apagado">{o.detalhe}</span>}
            </li>
          ))}
          {!filtradas.length && <li className="px-3 py-2 text-apagado">Nada encontrado.</li>}
        </ul>
      )}
    </div>
  );
}
