"use client";

import clsx from "clsx";
import { BanknoteArrowDown, BanknoteArrowUp, BookOpenCheck, Calculator, ChartNoAxesColumn, CircleQuestionMark, ClipboardList, FileText, Handshake, House, Landmark, ListChecks, LogOut, Menu as IconeMenu, Plus, Receipt, Settings, Upload, Users, Wallet, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { sair } from "@/app/entrar/acoes";
import { BuscaGeral } from "./busca-geral";
import { Marca } from "./marca";

export function Menu({ nome, papel, escritorio, parceiro }: { nome: string; papel: string; escritorio: string; parceiro: string }) {
  const caminho = usePathname();
  const [aberto, setAberto] = useState(false);
  const grupos = [
    { titulo: "", itens: [["/", "Painel", House], ["/tarefas", "Tarefas", ListChecks], ["/clientes", "Clientes", Users]] },
    { titulo: "Entradas", itens: [["/receber", "Contas a receber", BanknoteArrowDown], ["/notas", "Notas fiscais", FileText], ["/receita", "Receita do mês", Receipt]] },
    { titulo: "Saídas", itens: [["/pagar", "Contas a pagar", BanknoteArrowUp], ["/parceiro", parceiro, Handshake]] },
    { titulo: "Banco", itens: [["/contas", "Contas e caixa", Landmark], ["/conciliacao", "Extrato do banco", BookOpenCheck], ["/custas", "Custas de clientes", Wallet]] },
    { titulo: "Fechamento", itens: [["/fechamento", "Comissões", Calculator], ["/resultado", "Resultado", ChartNoAxesColumn], ["/contabilidade", "Contabilidade", ClipboardList]] },
  ] as const;
  const item = (href: string, texto: string, Icone: typeof House) => {
    const ativo = href === "/" ? caminho === "/" : caminho === href || caminho.startsWith(`${href}/`);
    return (
      <li key={href}>
        <Link href={href} onClick={() => setAberto(false)} aria-current={ativo ? "page" : undefined}
          className={clsx("flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 lg:py-1 text-sm", ativo ? "bg-white/14 font-semibold text-white" : "text-white/80 hover:bg-white/8 hover:text-white")}>
          <Icone size={17} strokeWidth={ativo ? 2.2 : 1.8} className="shrink-0" /><span className="truncate">{texto}</span>
        </Link>
      </li>
    );
  };
  return (
    <aside className="nao-imprimir sticky top-0 z-30 bg-marca text-white max-lg:max-h-dvh max-lg:overflow-y-auto lg:flex lg:h-screen lg:flex-col">
      <div className="flex items-center justify-between gap-2 px-4 py-3 lg:px-5 lg:pt-4 lg:pb-3">
        <Link href="/" aria-label={`${escritorio}, ir para o painel`} onClick={() => setAberto(false)}><Marca nome={escritorio} /></Link>
        <button type="button" className="rounded p-1.5 lg:hidden" aria-label={aberto ? "Fechar menu" : "Abrir menu"} aria-expanded={aberto} onClick={() => setAberto(!aberto)}>{aberto ? <X size={20} /> : <IconeMenu size={20} />}</button>
      </div>
      <div className={clsx("min-h-0 flex-1 flex-col lg:flex", aberto ? "flex" : "hidden")}>
        <div className="space-y-2 px-3 pb-3">
          {papel !== "leitura" && <>
            <Link href="/lancar" onClick={() => setAberto(false)} className="flex items-center justify-center gap-1.5 rounded-full bg-areia-clara px-4 py-2 text-sm font-semibold text-marca hover:bg-white"><Plus size={16} /> Lançar recebimento</Link>
            <Link href="/subir" onClick={() => setAberto(false)} aria-current={caminho === "/subir" ? "page" : undefined} className={clsx("flex items-center justify-center gap-1.5 rounded-full border border-areia-clara/60 px-4 py-2 text-sm font-medium text-areia-clara hover:bg-white/10", caminho === "/subir" && "bg-white/14")}><Upload size={16} /> Subir arquivos</Link>
          </>}
          <BuscaGeral />
        </div>
        <nav className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 pb-3">
          {grupos.map((g) => (
            <div key={g.titulo}>
              {g.titulo && <p className="px-2.5 pb-0.5 text-xs text-areia">{g.titulo}</p>}
              <ul className="space-y-0.5">{g.itens.map(([h, t, i]) => item(h, t, i as typeof House))}</ul>
            </div>
          ))}
        </nav>
        <div className="border-t border-white/15 p-3">
          <ul className="space-y-0.5">{item("/ajuda", "Ajuda", CircleQuestionMark)}{item("/configuracoes", "Configurações", Settings)}</ul>
          <div className="mt-1 flex items-center justify-between gap-2 px-2.5 py-1 text-sm">
            <span className="truncate text-white/80">{nome}</span>
            <form action={sair}><button aria-label="Sair" title="Sair" className="rounded p-1 text-white/70 hover:bg-white/10 hover:text-white"><LogOut size={16} /></button></form>
          </div>
        </div>
      </div>
    </aside>
  );
}
