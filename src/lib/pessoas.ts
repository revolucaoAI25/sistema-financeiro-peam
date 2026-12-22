import type { Caixinha, Profissional } from "./tipos";

/** Quem pode aparecer na distribuição. `usados` mantém visíveis pessoas inativas já presentes num contrato. */
export const pessoas = (equipe: Profissional[], usados: (string | null)[] = []) =>
  equipe.filter((p) => (p.ativo && p.recebe_comissao) || usados.includes(p.id)).map((p) => ({ id: p.id, sigla: p.sigla, nome: p.nome + (p.ativo ? "" : " (inativo)"), socio: p.tipo === "socio" }));
export const potes = (c: Caixinha[]) => c.filter((x) => x.ativo).map(({ id, sigla, nome }) => ({ id, sigla, nome }));
