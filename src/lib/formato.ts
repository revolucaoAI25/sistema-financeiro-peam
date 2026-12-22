const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const numero = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

export const reais = (v: number | string | null | undefined) => moeda.format(Number(v ?? 0));
export const decimal = (v: number | string | null | undefined) => numero.format(Number(v ?? 0));
export const porcento = (v: number, casas = 2) =>
  `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: casas })}%`;

/** Arredonda para centavos sem o erro clássico de ponto flutuante (1,005 vira 1,01). */
export function centavos(v: number) {
  return Math.sign(v) * (Math.round((Math.abs(v) + 1e-9) * 100) / 100) || 0;
}
export const soma = <T>(itens: T[], f: (i: T) => number | string | null) => centavos(itens.reduce((t, i) => t + Number(f(i) ?? 0), 0));

/** Aceita "1.234,56", "1234,56", "1234.56" e "R$ 1.234". Devolve NaN se não for número. */
export function lerValor(texto: string): number {
  let t = texto.replace(/[R$\s\u00a0%]/g, "");
  if (t === "") return NaN;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

// ---- datas: sempre texto AAAA-MM-DD, para o fuso do servidor nunca mudar o dia
export function hoje(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}
export const data = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");
export const dataCurta = (d: string | null | undefined) => data(d).slice(0, 5);
export function dataHora(d: string | null | undefined) {
  return d ? new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "";
}

/** Mês é sempre o primeiro dia: "2026-11-01". Na URL, "2026-11". */
export const mesDe = (d: string) => `${d.slice(0, 7)}-01`;
export const mesAtual = () => mesDe(hoje());
export function somaMes(mes: string, n: number) {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 10);
}
export function somaDias(d: string, n: number) {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
export const fimDoMes = (mes: string) => somaDias(somaMes(mes, 1), -1);
export const diaNoMes = (mes: string, dia: number) => {
  const fim = fimDoMes(mes);
  return dia >= Number(fim.slice(8)) ? fim : `${mes.slice(0, 7)}-${String(dia).padStart(2, "0")}`;
};
export const nomeMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;
export const mesCurto = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1].slice(0, 3)}/${mes.slice(2, 4)}`;
export function lerMes(v: string | string[] | undefined, padrao = mesAtual()) {
  return typeof v === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(v) ? `${v}-01` : padrao;
}

export const digitos = (t: string | null | undefined) => (t ?? "").replace(/\D/g, "");
export function documento(d: string | null | undefined) {
  const n = digitos(d);
  if (n.length === 11) return n.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (n.length === 14) return n.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return d ?? "";
}
export function documentoValido(d: string) {
  const n = digitos(d);
  if (![11, 14].includes(n.length) || /^(\d)\1+$/.test(n)) return false;
  const digito = (base: string, pesos: number[]) => {
    const r = pesos.reduce((s, p, i) => s + p * Number(base[i]), 0) % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const pesos = (t: number) =>
    n.length === 11 ? Array.from({ length: t }, (_, i) => t + 1 - i) : Array.from({ length: t }, (_, i) => ((t - 1 - i) % 8) + 2);
  const c = n.length - 2;
  return digito(n, pesos(c)) === Number(n[c]) && digito(n, pesos(c + 1)) === Number(n[c + 1]);
}
export function telefone(t: string | null | undefined) {
  const n = digitos(t).replace(/^55(?=\d{10,11}$)/, "");
  return n.length >= 10 ? n.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3") : (t ?? "");
}
export const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const nomeArquivo = (t: string) => semAcento(t).replace(/[^a-z0-9.]+/g, "-").replace(/^-|-$/g, "");

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
