import { Dialogo, Formulario } from "@/componentes/interativo";
import { Campo, Moeda, Texto } from "@/componentes/ui";
import { decimal } from "@/lib/formato";
import { registrarNota } from "./acoes";

export function RegistrarNota({ cliente_id, cliente, contrato_id, titulo_id, recebimento_id, valor, emissao, referencia, sugestao }: { cliente_id: string; cliente: string; contrato_id?: string | null; titulo_id?: string; recebimento_id?: string; valor: number; emissao: string; referencia: string; sugestao: string }) {
  return (
    <Dialogo botao="Registrar nota" titulo={`Nota para ${cliente}`} pequeno>
      <Formulario acao={registrarNota} enviar="Registrar nota">
        {Object.entries({ cliente_id, contrato_id, titulo_id, recebimento_id }).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo rotulo="Número da nota" dica={sugestao ? `A última registrada foi a ${sugestao}.` : undefined}><Texto name="numero" required inputMode="numeric" autoFocus /></Campo>
          <Campo rotulo="Emissão"><Texto name="emissao" type="date" required defaultValue={emissao} /></Campo>
          <Campo rotulo="Valor"><Moeda name="valor" required defaultValue={decimal(valor)} /></Campo>
          <Campo rotulo="Referente a" className="sm:col-span-3"><Texto name="referencia" defaultValue={referencia} /></Campo>
          <Campo rotulo="PDF da nota" className="sm:col-span-3" dica="Opcional. Fica na ficha do cliente e pode ir anexado na mensagem."><input type="file" name="arquivo" accept="application/pdf" className="campo" /></Campo>
        </div>
      </Formulario>
    </Dialogo>
  );
}
