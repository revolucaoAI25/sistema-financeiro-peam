import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { usuarioAtual, type Usuario } from "./sessao";
import { banco } from "./supabase/servidor";
import { lerValor } from "./formato";

export type Resultado = { ok?: string; erro?: string; ir?: string; abrir?: string; em?: number };
export class Aviso extends Error {}

type Db = Awaited<ReturnType<typeof banco>>;

/** Mensagens do Postgres viram frases que ajudam quem está usando. */
export function traduzErro(e: { code?: string; message: string }) {
  if (e.code === "P0001") return e.message;
  if (e.code === "42501") return "Seu usuário não tem permissão para fazer isso.";
  if (e.code === "23505") {
    if (e.message.includes("clientes_documento")) return "Já existe um cliente com este CPF ou CNPJ.";
    if (e.message.includes("notas_numero")) return "Já existe uma nota com este número neste ano.";
    return "Já existe um registro igual a este.";
  }
  if (e.code === "23503") return "Não dá para excluir: há lançamentos ligados a este registro. Você pode desativá-lo.";
  if (e.code === "23514") return "Algum valor informado não é aceito. Confira os campos.";
  console.error("erro no banco", e.code, e.message);
  return "Não foi possível salvar agora. Tente de novo em instantes.";
}
export function conferir<T>(r: { data: T; error: { code?: string; message: string } | null }): T {
  if (r.error) throw new Aviso(traduzErro(r.error));
  return r.data;
}

/** Toda ação do servidor passa por aqui: confere o acesso, trata erros e atualiza as telas. */
export async function executar(papel: "lancar" | "admin" | "ler", f: (db: Db, u: Usuario) => Promise<Resultado | string | void>): Promise<Resultado> {
  const em = Date.now();
  try {
    const u = await usuarioAtual();
    if (!u) return { erro: "Sua sessão terminou. Entre de novo.", em };
    if ((papel === "lancar" && u.papel === "leitura") || (papel === "admin" && u.papel !== "admin")) return { erro: "Seu usuário não tem permissão para fazer isso.", em };
    const r = await f(await banco(), u);
    revalidatePath("/", "layout");
    return { ...(typeof r === "string" ? { ok: r } : (r ?? { ok: "Salvo." })), em };
  } catch (e) {
    if (e instanceof Aviso) return { erro: e.message, em };
    if (e instanceof z.ZodError) return { erro: e.issues[0].message, em };
    console.error(e);
    return { erro: "Algo deu errado do nosso lado. Nada foi salvo; tente de novo.", em };
  }
}

// ------------------------------------------------- leitura de formulários
const vazio = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
export const c = {
  texto: (nome: string) => z.string({ error: `Preencha: ${nome}.` }).trim().min(1, `Preencha: ${nome}.`).max(2000, `${nome}: texto longo demais.`),
  textoOpcional: z.preprocess(vazio, z.string().trim().max(5000).nullable().default(null)),
  id: (nome: string) => z.uuid({ error: `Escolha: ${nome}.` }),
  idOpcional: z.preprocess(vazio, z.uuid().nullable().default(null)),
  data: (nome: string) => z.string({ error: `Informe: ${nome}.` }).regex(/^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, `Informe uma data válida em ${nome}.`),
  dataOpcional: z.preprocess(vazio, z.string().regex(/^(19|20)\d\d-\d\d-\d\d$/, "Data inválida.").nullable().default(null)),
  mes: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])(-01)?$/, "Mês inválido.").transform((m) => `${m.slice(0, 7)}-01`),
  valor: (nome: string) =>
    z.preprocess((v) => (typeof v === "string" ? lerValor(v) : v), z.number({ error: `Informe um valor em ${nome}, como 1.234,56.` }).positive(`${nome}: o valor precisa ser maior que zero.`).max(1e9, `${nome}: valor alto demais.`)).transform((v) => Math.round(v * 100) / 100),
  valorOpcional: (nome: string) =>
    z.preprocess((v) => (v == null || vazio(v) === null ? 0 : typeof v === "string" ? lerValor(v) : v), z.number({ error: `Informe um valor em ${nome}, como 1.234,56.` }).min(0, `${nome}: o valor não pode ser negativo.`).max(1e9)).transform((v) => Math.round(v * 100) / 100),
  /** Digitado como 12,5 e guardado como 0,125. */
  percentual: (nome: string) =>
    z.preprocess((v) => (v == null || vazio(v) === null ? 0 : typeof v === "string" ? lerValor(v) : v), z.number({ error: `Informe um percentual em ${nome}.` }).min(0).max(100, `${nome}: o máximo é 100%.`)).transform((v) => Math.round(v * 1000) / 1e5),
  inteiro: (nome: string, min: number, max: number) => z.coerce.number({ error: `Informe um número em ${nome}.` }).int(`${nome}: use um número inteiro.`).min(min, `${nome}: mínimo ${min}.`).max(max, `${nome}: máximo ${max}.`),
  marcado: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
  opcao: <T extends Record<string, string>>(o: T, nome: string) => z.enum(Object.keys(o) as [keyof T & string, ...(keyof T & string)[]], { error: `Escolha: ${nome}.` }),
};
export const ler = <T extends z.ZodTypeAny>(esquema: T, form: FormData): z.infer<T> => esquema.parse(Object.fromEntries(form));
export { z };
