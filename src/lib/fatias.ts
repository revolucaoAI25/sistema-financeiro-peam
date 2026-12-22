import { lerValor } from "./formato";

export type LinhaFatia = { quem: string; percentual: string; junto_salario: boolean };
export type LinhaRepasse = { favorecido: string; tipo: "percentual" | "fixo"; percentual: string; valor: string; apos_imposto: boolean; abate_base: boolean; gera_pagamento: boolean };
export type Pessoa = { id: string; sigla: string; nome: string; socio?: boolean };

const num = (t: string) => { const v = lerValor(t); return Number.isNaN(v) ? 0 : v; };
export const totalFatias = (l: LinhaFatia[]) => Math.round(l.reduce((t, x) => t + num(x.percentual), 0) * 1000) / 1e5;
/** "quem" é p:<id> para pessoa e c:<id> para caixinha. */
export const fatiasJson = (l: LinhaFatia[]) => JSON.stringify(l.filter((x) => x.quem).map((x) => ({ profissional_id: x.quem.startsWith("p:") ? x.quem.slice(2) : null, caixinha_id: x.quem.startsWith("c:") ? x.quem.slice(2) : null, percentual: x.percentual, junto_salario: x.junto_salario })));
export const deFatias = (f: { profissional_id: string | null; caixinha_id: string | null; percentual: number; junto_salario?: boolean }[]): LinhaFatia[] =>
  f.map((x) => ({ quem: x.profissional_id ? `p:${x.profissional_id}` : `c:${x.caixinha_id}`, percentual: String(Math.round(x.percentual * 1e5) / 1e3).replace(".", ","), junto_salario: !!x.junto_salario }));
export const novoRepasse = (): LinhaRepasse => ({ favorecido: "", tipo: "percentual", percentual: "20", valor: "", apos_imposto: true, abate_base: true, gera_pagamento: true });
export const totalRepasse = (r: LinhaRepasse, recebido: number, imposto: number) =>
  Math.round((r.tipo === "fixo" ? num(r.valor) : (recebido * num(r.percentual) * (r.apos_imposto ? 1 - imposto : 1)) / 100) * 100 + 1e-7) / 100;
