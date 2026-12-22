"use client";

import clsx from "clsx";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, startTransition, useActionState, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import type { Resultado } from "@/lib/acao";
import { mesAtual, nomeMes, somaMes } from "@/lib/formato";
import { estiloBotao, type Estilo } from "./ui";

// ------------------------------------------------------------- avisos
type Recado = { id: number; texto: string; erro: boolean };
const ContextoAviso = createContext<(texto: string, erro?: boolean) => void>(() => {});
export const useAviso = () => useContext(ContextoAviso);
export function Avisos({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<Recado[]>([]);
  const proximo = useRef(0);
  const avisar = (texto: string, erro = false) => {
    const id = ++proximo.current;
    setLista((l) => [...l.slice(-2), { id, texto, erro }]);
    setTimeout(() => setLista((l) => l.filter((x) => x.id !== id)), erro ? 9000 : 4500);
  };
  return (
    <ContextoAviso.Provider value={avisar}>
      {children}
      <div aria-live="polite" className="nao-imprimir pointer-events-none fixed right-4 top-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
        {lista.map((r) => (
          <div key={r.id} role={r.erro ? "alert" : "status"} className={clsx("pointer-events-auto flex items-start justify-between gap-3 rounded-md px-3.5 py-2.5 text-sm text-white shadow-lg", r.erro ? "bg-perigo" : "bg-marca")}>
            <span>{r.texto}</span>
            <button type="button" aria-label="Fechar aviso" onClick={() => setLista((l) => l.filter((x) => x.id !== r.id))}><X size={16} /></button>
          </div>
        ))}
      </div>
    </ContextoAviso.Provider>
  );
}

function useResultado() {
  const avisar = useAviso();
  const router = useRouter();
  return (r: Resultado) => {
    if (r.erro) avisar(r.erro, true);
    if (r.ok) avisar(r.ok);
    if (r.abrir) window.open(r.abrir, "_blank", "noopener");
    if (r.ir) router.push(r.ir);
  };
}

// --------------------------------------------------------- formulários
const FecharDialogo = createContext<(() => void) | null>(null);
export type Acao = (anterior: Resultado, form: FormData) => Promise<Resultado>;

export function Formulario({ acao, children, enviar = "Salvar", className, rodape, estilo = "primario", semBotoes }: { semBotoes?: (pendente: boolean) => ReactNode; acao: Acao; children: ReactNode; enviar?: string; className?: string; rodape?: ReactNode; estilo?: Estilo }) {
  const fechar = useContext(FecharDialogo);
  const tratar = useResultado();
  // O retorno é tratado aqui, e não num efeito: a linha da tabela que contém este formulário
  // pode sumir da tela no mesmo instante em que a ação dá certo (ex.: conta paga).
  const [estado, despachar, pendente] = useActionState(async (anterior: Resultado, dados: FormData) => {
    const r = await acao(anterior, dados);
    if (!r.erro) { tratar(r); fechar?.(); } // o erro aparece dentro do formulário, junto do que foi digitado
    return r;
  }, {});
  return (
    <form
      className={className}
      // onSubmit em vez de action: o React limparia os campos mesmo quando dá erro.
      onSubmit={(e) => {
        e.preventDefault();
        const botao = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        const dados = new FormData(e.currentTarget, botao);
        startTransition(() => despachar(dados));
      }}
    >
      {children}
      {estado.erro && <p role="alert" className="mt-4 rounded-md bg-perigo-claro px-3 py-2 text-sm text-perigo">{estado.erro}</p>}
      {semBotoes ? semBotoes(pendente) : (
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
        {rodape}
        {fechar && <button type="button" onClick={fechar} className={estiloBotao("discreto")}>Cancelar</button>}
        <button type="submit" disabled={pendente} className={estiloBotao(estilo)}>{pendente ? "Salvando…" : enviar}</button>
      </div>
      )}
    </form>
  );
}

export function Dialogo({ botao, titulo, children, estilo, pequeno, largo, rotulo, abertoInicial }: { botao: ReactNode; titulo: string; children: ReactNode; estilo?: Estilo; pequeno?: boolean; largo?: boolean; rotulo?: string; abertoInicial?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [aberto, setAberto] = useState(!!abertoInicial);
  useEffect(() => {
    if (aberto) ref.current?.showModal();
  }, [aberto]);
  const fechar = () => { ref.current?.close(); setAberto(false); };
  return (
    <>
      <button type="button" aria-label={rotulo} title={rotulo} className={estiloBotao(estilo, pequeno)} onClick={() => setAberto(true)}>{botao}</button>
      {aberto && (
        <dialog ref={ref} aria-label={titulo} onClose={() => setAberto(false)} className={clsx("w-[calc(100vw-1.5rem)] rounded-xl bg-papel p-0 text-left font-normal whitespace-normal text-tinta shadow-2xl", largo ? "max-w-3xl" : "max-w-xl")}>
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-linha bg-papel px-5 py-3.5">
            <h2 className="text-base font-semibold">{titulo}</h2>
            <button type="button" aria-label="Fechar" onClick={fechar} className="rounded p-1 text-apagado hover:bg-suave"><X size={18} /></button>
          </div>
          <div className="p-5"><FecharDialogo.Provider value={fechar}>{children}</FecharDialogo.Provider></div>
        </dialog>
      )}
    </>
  );
}

/** Botão que executa uma ação do servidor; pergunta antes quando não dá para desfazer. */
export function BotaoAcao({ acao, dados, children, confirmar, estilo, pequeno = true, rotulo, className }: { acao: Acao; dados?: Record<string, string>; children: ReactNode; confirmar?: string; estilo?: Estilo; pequeno?: boolean; rotulo?: string; className?: string }) {
  const [pendente, iniciar] = useTransition();
  const tratar = useResultado();
  return (
    <button type="button" disabled={pendente} aria-label={rotulo} title={rotulo} className={clsx(estiloBotao(estilo, pequeno), className)}
      onClick={() => {
        if (confirmar && !window.confirm(confirmar)) return;
        const f = new FormData();
        Object.entries(dados ?? {}).forEach(([k, v]) => f.set(k, v));
        iniciar(async () => tratar(await acao({}, f)));
      }}>
      {children}
    </button>
  );
}

// ------------------------------------------------------- navegação/filtros
export function useFiltro() {
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  return (mudancas: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    Object.entries(mudancas).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    router.replace(`${caminho}${p.size ? `?${p}` : ""}`, { scroll: false });
  };
}
export function SeletorMes({ mes, nome = "mes" }: { mes: string; nome?: string }) {
  const filtrar = useFiltro();
  const ir = (m: string) => filtrar({ [nome]: m.slice(0, 7) });
  const seta = "rounded-md p-2 text-texto hover:bg-suave";
  return (
    <div className="flex items-center rounded-md border border-linha bg-papel">
      <button type="button" aria-label="Mês anterior" className={seta} onClick={() => ir(somaMes(mes, -1))}><ChevronLeft size={16} /></button>
      <label className="relative px-1 text-sm font-medium">
        <span className="block min-w-36 text-center">{nomeMes(mes)}</span>
        <input type="month" aria-label="Escolher mês" value={mes.slice(0, 7)} max={somaMes(mesAtual(), 24).slice(0, 7)} onClick={(e) => e.currentTarget.showPicker?.()} onChange={(e) => /^20\d\d-\d\d$/.test(e.target.value) && ir(e.target.value)} className="absolute inset-0 w-full cursor-pointer opacity-0" />
      </label>
      <button type="button" aria-label="Próximo mês" className={seta} onClick={() => ir(somaMes(mes, 1))}><ChevronRight size={16} /></button>
    </div>
  );
}
export function Busca({ valor, dica }: { valor: string; dica: string }) {
  const filtrar = useFiltro();
  const tempo = useRef<ReturnType<typeof setTimeout>>(undefined);
  return <input type="search" aria-label={dica} placeholder={dica} defaultValue={valor} className="campo max-w-xs" onChange={(e) => { const v = e.target.value; clearTimeout(tempo.current); tempo.current = setTimeout(() => filtrar({ q: v || null }), 300); }} />;
}
export function Filtro({ nome, valor, opcoes, vazio, rotulo }: { nome: string; valor: string; opcoes: Record<string, string>; vazio?: string; rotulo: string }) {
  const filtrar = useFiltro();
  return (
    <select aria-label={rotulo} value={valor} onChange={(e) => filtrar({ [nome]: e.target.value || null })} className="campo w-auto">
      {vazio !== undefined && <option value="">{vazio}</option>}
      {Object.entries(opcoes).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );
}
export const Imprimir = ({ children = "Imprimir ou salvar PDF" }: { children?: ReactNode }) => <button type="button" onClick={() => window.print()} className={estiloBotao()}>{children}</button>;
