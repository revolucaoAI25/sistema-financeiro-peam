import "server-only";
import ExcelJS from "exceljs";

export type Folha = ExcelJS.Worksheet;
export const MOEDA = '#,##0.00;[Red]-#,##0.00';
export const novo = () => { const w = new ExcelJS.Workbook(); w.created = new Date(); return w; };
/** Datas vão como data de verdade, à meia-noite UTC, para o Excel não recuar um dia. */
export const dia = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00Z`) : null);
export const gravar = async (w: ExcelJS.Workbook) => Buffer.from(await w.xlsx.writeBuffer());

const fina = { style: "thin" as const, color: { argb: "FFBFBFBF" } };
export const BORDA = { top: fina, left: fina, bottom: fina, right: fina };
export function larguras(f: Folha, l: number[], inicio = 1) { l.forEach((w, i) => (f.getColumn(inicio + i).width = w)); }
export function titulo(f: Folha, linha: number, texto: string, ate: number, de = 1) {
  f.mergeCells(linha, de, linha, ate);
  const c = f.getCell(linha, de);
  c.value = texto; c.font = { bold: true, size: 12 }; c.alignment = { horizontal: "center" };
}
export function cabecalho(f: Folha, linha: number, textos: string[], de = 1) {
  textos.forEach((t, i) => { const c = f.getCell(linha, de + i); c.value = t; c.font = { bold: true }; c.border = BORDA; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2ECEA" } }; });
}
export function linha(f: Folha, n: number, valores: ExcelJS.CellValue[], de = 1, formatos: Record<number, string> = {}, negrito = false) {
  valores.forEach((v, i) => { const c = f.getCell(n, de + i); c.value = v; c.border = BORDA; if (formatos[i]) c.numFmt = formatos[i]; if (negrito) c.font = { bold: true }; });
}
/** Soma com o resultado já gravado, para abrir certo até em leitor que não recalcula. */
export const somaFormula = (intervalo: string, resultado: number) => ({ formula: `SUM(${intervalo})`, result: resultado });
