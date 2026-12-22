"use server";

import { Aviso, c, executar, z } from "@/lib/acao";
import { podeLancar, usuarioAtual } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import { analisarArquivo, gravarArquivo, type Analise, type Gravado } from "@/lib/subir";

const arquivoDe = (form: FormData) => { const a = form.get("arquivo"); if (!(a instanceof File)) throw new Aviso("Escolha um arquivo."); return a; };

/** Só lê e mostra o que achou. Nada é gravado. */
export async function analisar(form: FormData): Promise<{ analise?: Analise; erro?: string }> {
  const u = await usuarioAtual();
  if (!u || !podeLancar(u)) return { erro: "Seu usuário não tem permissão para subir arquivos." };
  try { return { analise: await analisarArquivo(await banco(), arquivoDe(form)) }; }
  catch (e) { if (!(e instanceof Aviso)) console.error(e); return { erro: e instanceof Aviso || (e instanceof Error && /OFX/.test(e.message)) ? e.message : "Não consegui ler este arquivo." }; }
}
const Escolhas = z.object({
  conta_id: z.uuid().nullish(), meses: z.array(c.mes).optional(), antigos: z.array(c.mes).optional(), notas: z.array(z.object({ indice: z.number().int().min(0), cliente_id: z.uuid() })).optional(),
  cliente_id: z.uuid().nullish(), documento: z.enum(["contrato", "proposta", "nota", "boleto", "comprovante", "relatorio", "certidao", "outro"]).optional(), validade: c.dataOpcional,
});
export async function gravar(form: FormData): Promise<{ feito?: Gravado; erro?: string }> {
  let feito: Gravado | undefined;
  const r = await executar("lancar", async (db) => { feito = await gravarArquivo(db, arquivoDe(form), Escolhas.parse(JSON.parse(String(form.get("escolhas") ?? "{}")))); return feito.ok; });
  return r.erro ? { erro: r.erro } : { feito };
}
