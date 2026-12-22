"use client";

import clsx from "clsx";
import { BanknoteArrowDown, BanknoteArrowUp, BookOpenCheck, Calculator, ChartNoAxesColumn, ClipboardList, FileText, Handshake, House, Landmark, ListChecks, LogOut, Menu as IconeMenu, Plus, Receipt, Settings, Users, Wallet, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { sair } from "@/app/entrar/acoes";
import { estiloBotao } from "./ui";

export function Menu({ nome, papel, escritorio, parceiro }: { nome: string; papel: string; escritorio: string; parceiro: string }) {
  const caminho = usePathname();
  const [aberto, setAberto] = useState(false);
  const grupos = [
    { titulo: "", itens: [["/", "Painel", House], ["/tarefas", "Tarefas", ListChecks], ["/clientes", "Clientes", Users]] },
    { titulo: "Entradas", itens: [["/receber", "Contas a receber", BanknoteArrowDown], ["/notas", "Notas fiscais", FileText], ["/receita", "Receita do mês", Receipt]] },
    { titulo: "Saídas", itens: [["/pagar", "Contas a pagar", BanknoteArrowUp], ["/parceiro", parceiro, Handshake]] },
    { titulo: "Banco", itens: [["/contas", "Contas e caixa", Landmark], ["/conciliacao", "Conciliação", BookOpenCheck], ["/custas", "Custas de clientes", Wallet]] },
    { titulo: "Fechamento", itens: [["/fechamento", "Comissões", Calculator], ["/resultado", "Resultado", ChartNoAxesColumn], ["/contabilidade", "Contabilidade", ClipboardList]] },
  ] as const;
  const item = (href: string, texto: string, Icone: typeof House) => {
    const ativo = href === "/" ? caminho === "/" : caminho === href || caminho.startsWith(`${href}/`);
    return (
      <li key={href}>
        <Link href={href} onClick={() => setAberto(false)} aria-current={ativo ? "page" : undefined}
          className={clsx("flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm", ativo ? "bg-verde-claro font-semibold text-verde" : "text-texto hover:bg-suave hover:text-tinta")}>
          <Icone size={17} strokeWidth={ativo ? 2.2 : 1.8} className="shrink-0" /><span className="truncate">{texto}</span>
        </Link>
      </li>
    );
  };
  return (
    <aside className="nao-imprimir border-b border-linha bg-papel lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:border-r lg:border-b-0">
      <div className="flex items-center justify-between gap-2 px-4 py-3.5">
        <span className="line-clamp-2 text-sm leading-snug font-semibold text-verde">{escritorio}</span>
        <button type="button" className="rounded p-1.5 lg:hidden" aria-label={aberto ? "Fechar menu" : "Abrir menu"} aria-expanded={aberto} onClick={() => setAberto(!aberto)}>{aberto ? <X size={20} /> : <IconeMenu size={20} />}</button>
      </div>
      <div className={clsx("min-h-0 flex-1 flex-col lg:flex", aberto ? "flex" : "hidden")}>
        {papel !== "leitura" && <div className="px-3 pb-3"><Link href="/lancar" onClick={() => setAberto(false)} className={`${estiloBotao("primario")} w-full`}><Plus size={16} /> Lançar recebimento</Link></div>}
        <nav className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-3 pb-3">
          {grupos.map((g) => (
            <div key={g.titulo}>
              {g.titulo && <p className="px-2.5 pb-1 text-xs text-apagado">{g.titulo}</p>}
              <ul className="space-y-0.5">{g.itens.map(([h, t, i]) => item(h, t, i as typeof House))}</ul>
            </div>
          ))}
        </nav>
        <div className="border-t border-linha p-3">
          <ul>{item("/configuracoes", "Configurações", Settings)}</ul>
          <div className="mt-1 flex items-center justify-between gap-2 px-2.5 py-1 text-sm">
            <span className="truncate text-texto">{nome}</span>
            <form action={sair}><button aria-label="Sair" title="Sair" className="rounded p-1 text-apagado hover:bg-suave hover:text-tinta"><LogOut size={16} /></button></form>
          </div>
        </div>
      </div>
    </aside>
  );
}
