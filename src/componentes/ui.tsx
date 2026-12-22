import clsx from "clsx";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

const ESTILOS = {
  primario: "bg-marca text-white hover:bg-marca-viva border-transparent",
  secundario: "bg-papel text-tinta border-linha hover:bg-suave",
  discreto: "border-transparent text-texto hover:bg-suave",
  perigo: "bg-papel text-perigo border-linha hover:bg-perigo-claro",
};
export type Estilo = keyof typeof ESTILOS;
export const estiloBotao = (estilo: Estilo = "secundario", pequeno = false) =>
  clsx("inline-flex items-center justify-center gap-1.5 rounded-full border font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-55", pequeno ? "px-3 py-1 text-[13px]" : "px-4 py-2 text-sm", ESTILOS[estilo]);

export const BotaoLink = ({ estilo, pequeno, className, ...p }: ComponentProps<typeof Link> & { estilo?: Estilo; pequeno?: boolean }) => <Link className={clsx(estiloBotao(estilo, pequeno), className)} {...p} />;

export function Cabecalho({ titulo, descricao, children, voltar }: { titulo: ReactNode; descricao?: ReactNode; children?: ReactNode; voltar?: { href: string; texto: string } }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {voltar && <Link href={voltar.href} className="nao-imprimir mb-1 inline-block text-sm text-apagado hover:text-tinta">← {voltar.texto}</Link>}
        <h1 className="text-[1.75rem] leading-tight font-bold">{titulo}</h1>
        {descricao && <p className="mt-1 max-w-2xl text-sm text-texto">{descricao}</p>}
      </div>
      {children && <div className="nao-imprimir flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Cartao({ titulo, acoes, children, className, semMargem }: { titulo?: ReactNode; acoes?: ReactNode; children: ReactNode; className?: string; semMargem?: boolean }) {
  return (
    <section className={clsx("cartao", className)}>
      {titulo && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-linha px-4 py-3">
          <h2 className="text-[15px] font-semibold">{titulo}</h2>
          {acoes && <div className="nao-imprimir flex flex-wrap items-center gap-2">{acoes}</div>}
        </div>
      )}
      <div className={semMargem ? "overflow-x-auto" : "p-4"}>{children}</div>
    </section>
  );
}

export function Numero({ rotulo, valor, detalhe, tom, href }: { rotulo: string; valor: ReactNode; detalhe?: ReactNode; tom?: "perigo" | "ok"; href?: string }) {
  const corpo = (
    <>
      <p className="text-[13px] text-texto">{rotulo}</p>
      <p className={clsx("mt-1 text-base leading-snug font-semibold tracking-tight tabular-nums sm:text-[1.35rem]", tom === "perigo" && "text-perigo", tom === "ok" && "text-ok")}>{valor}</p>
      {detalhe && <p className="mt-0.5 text-[13px] text-apagado">{detalhe}</p>}
    </>
  );
  return href ? <Link href={href} className="cartao block px-3 py-3 sm:px-4 sm:py-3.5 transition-colors hover:border-marca-viva/50">{corpo}</Link> : <div className="cartao px-3 py-3 sm:px-4 sm:py-3.5">{corpo}</div>;
}

const TONS = { neutro: "bg-suave text-texto", ok: "bg-ok-claro text-ok", aviso: "bg-aviso-claro text-aviso", perigo: "bg-perigo-claro text-perigo", marca: "bg-marca-claro text-marca" };
export const Etiqueta = ({ tom = "neutro", children }: { tom?: keyof typeof TONS; children: ReactNode }) => <span className={clsx("inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap", TONS[tom])}>{children}</span>;

export const Vazio = ({ children, acao }: { children: ReactNode; acao?: ReactNode }) => (
  <div className="px-4 py-10 text-center text-sm text-texto"><p className="mx-auto max-w-md">{children}</p>{acao && <div className="mt-3">{acao}</div>}</div>
);

export const Alerta = ({ tom = "aviso", children }: { tom?: "aviso" | "perigo" | "ok" | "marca"; children: ReactNode }) => (
  <div className={clsx("rounded-md px-3.5 py-2.5 text-sm", TONS[tom])}>{children}</div>
);

export function Campo({ rotulo, dica, children, className }: { rotulo: string; dica?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={clsx("block", className)}>
      <span className="mb-1 block text-[13px] font-medium text-texto">{rotulo}</span>
      {children}
      {dica && <span className="mt-1 block text-xs text-apagado">{dica}</span>}
    </label>
  );
}
export const Texto = ({ className, ...p }: ComponentProps<"input">) => <input autoComplete="off" className={clsx("campo", className)} {...p} />;
export const Moeda = ({ className, ...p }: ComponentProps<"input">) => <input inputMode="decimal" autoComplete="off" placeholder="0,00" className={clsx("campo tabular-nums", className)} {...p} />;
export const Area = ({ className, ...p }: ComponentProps<"textarea">) => <textarea rows={3} className={clsx("campo", className)} {...p} />;
export function Selecao({ opcoes, vazio, className, ...p }: ComponentProps<"select"> & { opcoes: Record<string, string> | { valor: string; texto: string }[]; vazio?: string }) {
  const lista = Array.isArray(opcoes) ? opcoes : Object.entries(opcoes).map(([valor, texto]) => ({ valor, texto }));
  return (
    <select className={clsx("campo", className)} {...p}>
      {vazio !== undefined && <option value="">{vazio}</option>}
      {lista.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
    </select>
  );
}
export const Marcar = ({ rotulo, dica, ...p }: ComponentProps<"input"> & { rotulo: ReactNode; dica?: string }) => (
  <label className="flex items-start gap-2 text-sm">
    <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-marca" {...p} />
    <span>{rotulo}{dica && <span className="block text-xs text-apagado">{dica}</span>}</span>
  </label>
);

export function Abas({ itens, atual }: { itens: { href: string; texto: string; id: string; total?: number }[]; atual: string }) {
  return (
    <nav className="nao-imprimir mb-4 flex gap-1 overflow-x-auto border-b border-linha">
      {itens.map((i) => (
        <Link key={i.id} href={i.href} scroll={false} aria-current={i.id === atual ? "page" : undefined}
          className={clsx("-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap", i.id === atual ? "border-marca font-semibold text-tinta" : "border-transparent text-texto hover:text-tinta")}>
          {i.texto}{i.total !== undefined && <span className="ml-1.5 text-xs font-normal text-apagado tabular-nums">{i.total}</span>}
        </Link>
      ))}
    </nav>
  );
}
