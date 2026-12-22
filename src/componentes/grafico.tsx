import Link from "next/link";
import { decimal, mesCurto, nomeMes, reais } from "@/lib/formato";

const CORES = { receita: "#9a2560", despesas: "#b9790a" };
export type PontoMes = { mes: string; receita: number; despesas: number };

/** Colunas pareadas por mês. Passar o mouse ou focar mostra os valores; a tabela completa fica em Resultado. */
export function GraficoMeses({ dados }: { dados: PontoMes[] }) {
  const maior = Math.max(1, ...dados.flatMap((d) => [d.receita, d.despesas]));
  const potencia = 10 ** Math.floor(Math.log10(maior));
  const passo = [0.25, 0.5, 1, 2, 2.5].map((x) => x * potencia).find((x) => maior / x <= 4)!;
  const topo = Math.ceil(maior / passo) * passo;
  const marcas = Array.from({ length: Math.round(topo / passo) + 1 }, (_, i) => i * passo);
  const curto = (v: number) => (topo >= 10_000 && v > 0 ? `${(v / 1000).toLocaleString("pt-BR")} mil` : decimal(v).replace(",00", ""));
  return (
    <figure>
      <figcaption className="mb-3 flex gap-4 text-[13px] text-texto">
        {([["receita", "Receita"], ["despesas", "Despesas e comissões"]] as const).map(([k, t]) => <span key={k} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: CORES[k] }} />{t}</span>)}
      </figcaption>
      <div className="flex h-60">
        <div className="relative w-14 shrink-0 text-xs text-apagado tabular-nums">{marcas.map((m) => <span key={m} className="absolute right-2 translate-y-1/2" style={{ bottom: `calc(${(m / topo) * 100}% * 0.9 + 10%)` }}>{curto(m)}</span>)}</div>
        <div className="relative flex min-w-0 flex-1">
          {marcas.map((m) => <span key={m} className="pointer-events-none absolute inset-x-0 border-t border-linha" style={{ bottom: `calc(${(m / topo) * 100}% * 0.9 + 10%)` }} />)}
          {dados.map((d, i) => (
            <Link key={d.mes} href={`/receita?mes=${d.mes.slice(0, 7)}`} aria-label={`${nomeMes(d.mes)}: receita ${reais(d.receita)}, despesas ${reais(d.despesas)}`} className="group relative flex min-w-0 flex-1 flex-col rounded hover:bg-suave/70">
              <span className="flex h-[90%] items-end justify-center gap-0.5 px-[12%]">
                {(["receita", "despesas"] as const).map((k) => <span key={k} className="w-full max-w-5 rounded-t" style={{ height: `${(d[k] / topo) * 100}%`, background: CORES[k] }} />)}
              </span>
              <span className="grid h-[10%] place-items-center overflow-hidden text-xs whitespace-nowrap text-apagado"><span className={dados.length > 8 && i % 2 ? "hidden sm:inline" : ""}>{mesCurto(d.mes)}</span></span>
              <span className={`pointer-events-none absolute top-2 z-10 hidden w-48 rounded-md border border-linha bg-papel p-2.5 text-left text-xs shadow-lg group-hover:block group-focus-visible:block ${i < dados.length / 2 ? "left-1/2" : "right-1/2"}`}>
                <strong className="mb-1 block">{nomeMes(d.mes)}</strong>
                {([["Receita", d.receita], ["Despesas", d.despesas], ["Diferença", d.receita - d.despesas]] as const).map(([t, v]) => <span key={t} className="flex justify-between gap-2 text-texto"><span>{t}</span><span className="tabular-nums">{reais(v)}</span></span>)}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </figure>
  );
}
