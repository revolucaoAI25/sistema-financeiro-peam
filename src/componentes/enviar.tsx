"use client";

import { useState } from "react";
import { enviarMensagem } from "@/app/(app)/receber/acoes";
import { data } from "@/lib/formato";
import { montarMensagem, type TipoMensagem } from "@/lib/mensagens";
import { TIPOS_DOCUMENTO } from "@/lib/rotulos";
import type { Configuracao, Titulo } from "@/lib/tipos";
import { Dialogo, Formulario } from "./interativo";
import { Area, Campo, Marcar, Selecao, type Estilo } from "./ui";

export type DocumentoAnexo = { id: string; cliente_id: string; nome: string; tipo: string; criado_em: string };

export function EnviarMensagem({ titulo, cfg, automatico, documentos, tipoInicial, texto = "Enviar", estilo }: { titulo: Titulo; cfg: Configuracao; automatico: { whatsapp: boolean; email: boolean }; documentos: DocumentoAnexo[]; tipoInicial: TipoMensagem; texto?: string; estilo?: Estilo }) {
  return <Dialogo botao={texto} titulo={`Mensagem para ${titulo.cliente}`} pequeno estilo={estilo}><Conteudo {...{ titulo, cfg, automatico, documentos, tipoInicial }} /></Dialogo>;
}

function Conteudo({ titulo: t, cfg, automatico, documentos, tipoInicial }: Omit<Parameters<typeof EnviarMensagem>[0], "texto" | "estilo">) {
  const [tipo, setTipo] = useState(tipoInicial);
  const [canal, setCanal] = useState(t.canal === "email" ? "email" : "whatsapp");
  const [mensagem, setMensagem] = useState(() => montarMensagem(tipoInicial, t, cfg));
  const [anexos, setAnexos] = useState<string[]>([]);
  const direto = canal === "whatsapp" ? automatico.whatsapp : canal === "email" && automatico.email;
  const pendencias = [t.exige_relatorio && "relatório de serviços", t.exige_cnd && "certidões atualizadas", t.exige_boleto && "boleto"].filter(Boolean);
  return (
    <Formulario acao={enviarMensagem} enviar={canal === "telefone" ? "Registrar ligação" : direto ? "Enviar agora" : canal === "whatsapp" ? "Abrir no WhatsApp" : "Abrir no e-mail"}>
      <input type="hidden" name="id" value={t.id} />
      <input type="hidden" name="anexos" value={anexos.join(",")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Assunto"><Selecao name="tipo" opcoes={{ nota: "Envio da nota", lembrete: "Lembrete de vencimento", cobranca: "Cobrança de atraso" }} value={tipo} onChange={(e) => { const v = e.target.value as TipoMensagem; setTipo(v); setMensagem(montarMensagem(v, t, cfg)); }} /></Campo>
        <Campo rotulo="Por onde" dica={canal === "whatsapp" && !t.whatsapp ? "Cliente sem WhatsApp cadastrado." : canal === "email" && !t.email ? "Cliente sem e-mail cadastrado." : undefined}><Selecao name="canal" opcoes={{ whatsapp: "WhatsApp", email: "E-mail", telefone: "Falei por telefone" }} value={canal} onChange={(e) => setCanal(e.target.value)} /></Campo>
      </div>
      <Campo rotulo={canal === "telefone" ? "O que foi combinado" : "Mensagem"} className="mt-4"><Area name="mensagem" rows={9} required value={mensagem} onChange={(e) => setMensagem(e.target.value)} /></Campo>
      {tipo === "nota" && pendencias.length > 0 && <p className="mt-3 rounded-md bg-latao-claro px-3 py-2 text-sm text-latao">Este cliente pede também: {pendencias.join(", ")}.</p>}
      {canal !== "telefone" && documentos.length > 0 && (
        <fieldset className="mt-4">
          <legend className="mb-2 text-[13px] font-medium text-texto">{direto ? "Anexar documentos do cliente" : "Documentos do cliente (baixe na ficha para anexar à mão)"}</legend>
          <div className="max-h-40 space-y-2 overflow-y-auto">
            {documentos.map((d) => <Marcar key={d.id} disabled={!direto} rotulo={d.nome} dica={`${TIPOS_DOCUMENTO[d.tipo as "nota"]} · ${data(d.criado_em)}`} checked={anexos.includes(d.id)} onChange={(e) => setAnexos(e.target.checked ? [...anexos, d.id] : anexos.filter((x) => x !== d.id))} />)}
          </div>
        </fieldset>
      )}
    </Formulario>
  );
}
