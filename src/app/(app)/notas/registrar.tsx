"use client";

import { Check, Copy, ExternalLink } from "lucide-react";
import { useState } from "react";
import { Dialogo, Formulario } from "@/componentes/interativo";
import { Alerta, Campo, estiloBotao, Moeda, Texto } from "@/componentes/ui";
import { decimal, documento } from "@/lib/formato";
import { registrarNota } from "./acoes";

const PORTAL = "https://www.nfse.gov.br/EmissorNacional";
export type Tomador = { documento: string | null; email: string | null; endereco: string | null };

function Copiavel({ rotulo, valor }: { rotulo: string; valor: string }) {
  const [feito, setFeito] = useState(false);
  return (
    <button type="button" onClick={async () => { await navigator.clipboard.writeText(valor); setFeito(true); setTimeout(() => setFeito(false), 1500); }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-suave" aria-label={`Copiar ${rotulo}`}>
      <span className="min-w-0 flex-1 text-sm"><span className="block text-xs text-apagado">{rotulo}</span><span className="block break-words">{valor}</span></span>
      {feito ? <Check size={16} className="shrink-0 text-ok" /> : <Copy size={16} className="shrink-0 text-apagado" />}
    </button>
  );
}

/** Dois passos na mesma janela: copiar os dados para o portal e registrar a nota que saiu de lá. */
export function EmitirNota({ cliente_id, cliente, contrato_id, titulo_id, recebimento_id, valor, emissao, referencia, sugestao, tomador: t }: { cliente_id: string; cliente: string; contrato_id?: string | null; titulo_id?: string; recebimento_id?: string; valor: number; emissao: string; referencia: string; sugestao: string; tomador: Tomador }) {
  const [xml, setXml] = useState(false);
  return (
    <Dialogo botao="Emitir" titulo={`Nota para ${cliente}`} pequeno>
      <h3 className="mb-2 text-sm font-semibold">1. Emita no portal</h3>
      {!t.documento && <div className="mb-2"><Alerta>Falta o CPF ou CNPJ no cadastro deste cliente.</Alerta></div>}
      <div className="rounded-lg border border-linha p-1">
        {([["CPF ou CNPJ", documento(t.documento)], ["Nome", cliente], ["E-mail", t.email], ["Endereço", t.endereco], ["Descrição do serviço", referencia], ["Valor", decimal(valor)]] as const).map(([r, v]) => v && <Copiavel key={r} rotulo={r} valor={v} />)}
      </div>
      <a href={PORTAL} target="_blank" rel="noreferrer" className={`${estiloBotao("secundario")} mt-3`}>Abrir o Emissor Nacional <ExternalLink size={15} /></a>
      <h3 className="mt-6 mb-3 border-t border-linha pt-5 text-sm font-semibold">2. Registre aqui</h3>
      <Formulario acao={registrarNota} enviar="Registrar nota">
        {Object.entries({ cliente_id, contrato_id, titulo_id, recebimento_id }).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
        <Campo rotulo="Arquivo da nota" dica="Com o XML, o número, a data e o valor entram sozinhos. O PDF fica na ficha do cliente e pode ir anexado na mensagem."><input type="file" name="arquivo" accept=".pdf,.xml,application/pdf,text/xml" className="campo" onChange={(e) => setXml(/\.xml$/i.test(e.target.files?.[0]?.name ?? ""))} /></Campo>
        {!xml && <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Campo rotulo="Número da nota" dica={sugestao ? `A última registrada foi a ${sugestao}.` : undefined}><Texto name="numero" required inputMode="numeric" /></Campo>
          <Campo rotulo="Emissão"><Texto name="emissao" type="date" required defaultValue={emissao} /></Campo>
          <Campo rotulo="Valor"><Moeda name="valor" required defaultValue={decimal(valor)} /></Campo>
        </div>}
        <Campo rotulo="Referente a" className="mt-4"><Texto name="referencia" defaultValue={referencia} /></Campo>
      </Formulario>
    </Dialogo>
  );
}
