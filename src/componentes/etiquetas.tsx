import type { Nota, Titulo } from "@/lib/tipos";
import { Etiqueta } from "./ui";

export function SituacaoTitulo({ t }: { t: Pick<Titulo, "situacao" | "dias_atraso"> }) {
  if (t.situacao === "atrasado") return <Etiqueta tom="perigo">{t.dias_atraso === 1 ? "1 dia de atraso" : `${t.dias_atraso} dias de atraso`}</Etiqueta>;
  const m = { aberto: ["neutro", "A vencer"], parcial: ["aviso", "Pago em parte"], pago: ["ok", "Pago"], cancelado: ["neutro", "Cancelada"] } as const;
  return <Etiqueta tom={m[t.situacao][0]}>{m[t.situacao][1]}</Etiqueta>;
}
export function SituacaoNota({ n }: { n: Pick<Nota, "situacao"> }) {
  const m = { em_aberto: ["aviso", "Em aberto"], parcial: ["aviso", "Recebida em parte"], recebida: ["ok", "Recebida"], cancelada: ["neutro", "Cancelada"] } as const;
  return <Etiqueta tom={m[n.situacao][0]}>{m[n.situacao][1]}</Etiqueta>;
}
