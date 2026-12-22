"use client";

import clsx from "clsx";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { semAcento } from "@/lib/formato";

type Achado = { href: string; texto: string; detalhe: string };
/** Telas e ações, com as palavras que a pessoa usaria para procurar. */
const TELAS: (Achado & { palavras?: string })[] = [
  { href: "/subir", texto: "Subir arquivos", detalhe: "Extrato, planilha, nota ou documento", palavras: "importar enviar ofx pdf excel xml conciliar" },
  { href: "/lancar", texto: "Lançar recebimento", detalhe: "Um cliente pagou", palavras: "entrada novo pagamento cliente pagou" },
  { href: "/pagar", texto: "Contas a pagar", detalhe: "Despesas e pagamentos", palavras: "despesa boleto pagar luz condominio fornecedor" },
  { href: "/clientes/novo", texto: "Cadastrar cliente", detalhe: "Cliente novo", palavras: "novo cliente adicionar" },
  { href: "/clientes", texto: "Clientes", detalhe: "Cadastro, contratos e documentos" },
  { href: "/receber", texto: "Contas a receber", detalhe: "Parcelas, atrasos e cobrança", palavras: "inadimplencia devendo cobrar atrasado parcela" },
  { href: "/notas", texto: "Notas fiscais", detalhe: "Emitir, enviar e acompanhar", palavras: "nf nfse recibo emitir" },
  { href: "/receita", texto: "Receita do mês", detalhe: "Todos os recebimentos", palavras: "planilha receita entrada" },
  { href: "/conciliacao", texto: "Extrato do banco", detalhe: "Dizer o que é cada linha", palavras: "conciliacao conciliar ofx" },
  { href: "/contas", texto: "Contas e caixa", detalhe: "Saldo e espelho", palavras: "money espelho saldo dinheiro transferencia" },
  { href: "/custas", texto: "Custas de clientes", detalhe: "Dinheiro que não é do escritório", palavras: "adiantamento reembolso processo" },
  { href: "/parceiro", texto: "Acerto com o escritório parceiro", detalhe: "Despesas divididas", palavras: "rossi sejas divisao rateio 40%" },
  { href: "/fechamento", texto: "Comissões", detalhe: "Fechar o mês", palavras: "fechamento distribuicao advogados regra de tres salario" },
  { href: "/resultado", texto: "Resultado", detalhe: "Receita menos despesas", palavras: "lucro relatorio dre" },
  { href: "/contabilidade", texto: "Contabilidade", detalhe: "Pacote do mês para o contador", palavras: "contador enviar zip" },
  { href: "/tarefas", texto: "Tarefas", detalhe: "O que fazer e quando", palavras: "prazo lembrete agenda" },
  { href: "/configuracoes", texto: "Configurações", detalhe: "Equipe, contas, regras e usuários", palavras: "senha usuario percentual imposto" },
  { href: "/ajuda", texto: "Ajuda", detalhe: "Como fazer cada coisa", palavras: "duvida manual tutorial" },
];

export function BuscaGeral() {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [achados, setAchados] = useState<Achado[]>([]);
  const [ativo, setAtivo] = useState(0);
  const abrir = () => { setQ(""); setAchados([]); setAtivo(0); ref.current?.showModal(); };
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (ref.current?.open) ref.current.close(); else if (!document.querySelector("dialog[open]")) abrir(); } };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);
  useEffect(() => {
    if (q.trim().length < 2) return;
    const parar = new AbortController();
    const t = setTimeout(() => fetch(`/api/busca?q=${encodeURIComponent(q)}`, { signal: parar.signal }).then((r) => (r.ok ? r.json() : [])).then(setAchados).catch(() => {}), 180);
    return () => { clearTimeout(t); parar.abort(); };
  }, [q]);
  const termos = semAcento(q).split(/\s+/).filter(Boolean);
  const telas = TELAS.filter((t) => { const alvo = semAcento(`${t.texto} ${t.detalhe} ${t.palavras ?? ""}`); return termos.every((x) => alvo.includes(x)); }).slice(0, q ? 5 : 8);
  const lista = [...(q.trim().length < 2 ? [] : achados), ...telas];
  const ir = (a?: Achado) => { if (!a) return; ref.current?.close(); router.push(a.href); };
  return (
    <>
      <button type="button" onClick={abrir} className="flex w-full items-center gap-2.5 rounded-lg border border-white/20 px-3 py-1.5 text-left text-sm text-white/80 hover:bg-white/10 hover:text-white"><Search size={16} aria-hidden /><span className="flex-1">Buscar</span><kbd className="font-sans text-xs text-white/60 max-lg:hidden">Ctrl K</kbd></button>
      <dialog ref={ref} aria-label="Buscar" onClick={(e) => e.target === e.currentTarget && ref.current?.close()} className="mt-[10vh] mb-auto w-[calc(100vw-1.5rem)] max-w-xl rounded-xl bg-papel p-0 text-tinta shadow-2xl">
        <div className="flex items-center gap-3 border-b border-linha px-4">
          <Search size={18} className="text-apagado" aria-hidden />
          <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setAtivo(0); }} aria-label="Buscar" placeholder="Cliente, número da nota ou o que você quer fazer" className="w-full bg-transparent py-3.5 text-[15px] outline-none"
            onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setAtivo(Math.min(ativo + 1, lista.length - 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setAtivo(Math.max(ativo - 1, 0)); } else if (e.key === "Enter") { e.preventDefault(); ir(lista[ativo]); } }} />
        </div>
        <ul className="max-h-[55vh] overflow-y-auto p-2">
          {lista.map((a, i) => <li key={a.href + a.texto}><button type="button" onMouseEnter={() => setAtivo(i)} onClick={() => ir(a)} className={clsx("flex w-full items-baseline justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm", i === ativo && "bg-marca-claro")}><span className="font-medium">{a.texto}</span><span className="truncate text-[13px] text-apagado">{a.detalhe}</span></button></li>)}
          {!lista.length && <li className="px-3 py-6 text-center text-sm text-texto">Nada encontrado para “{q}”.</li>}
        </ul>
      </dialog>
    </>
  );
}
