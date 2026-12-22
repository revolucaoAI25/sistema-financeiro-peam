"use client";

import { useState } from "react";
import { Formulario } from "@/componentes/interativo";
import { Area, Campo, Marcar, Selecao, Texto } from "@/componentes/ui";
import { documento, telefone } from "@/lib/formato";
import { AREAS, CANAIS, TIPOS_CLIENTE } from "@/lib/rotulos";
import type { Cliente } from "@/lib/tipos";
import { salvarCliente } from "./acoes";

export function FormularioCliente({ cliente }: { cliente?: Cliente }) {
  const [tipo, setTipo] = useState(cliente?.tipo ?? "pf");
  const [area, setArea] = useState(cliente?.area ?? "privado");
  const [exige, setExige] = useState({ nota_antecipada: !!cliente?.nota_antecipada, exige_boleto: !!cliente?.exige_boleto, exige_relatorio: !!cliente?.exige_relatorio, exige_cnd: !!cliente?.exige_cnd });
  const marca = (k: keyof typeof exige) => ({ name: k, checked: exige[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setExige({ ...exige, [k]: e.target.checked }) });
  return (
    <Formulario acao={salvarCliente} enviar={cliente ? "Salvar alterações" : "Cadastrar e incluir contrato"} className="cartao max-w-3xl p-5">
      {cliente && <input type="hidden" name="id" value={cliente.id} />}
      <div className="grid gap-4 sm:grid-cols-6">
        <Campo rotulo="Tipo" className="sm:col-span-2">
          <Selecao name="tipo" opcoes={TIPOS_CLIENTE} value={tipo} onChange={(e) => {
            const t = e.target.value as Cliente["tipo"];
            setTipo(t);
            // Órgão público costuma receber a nota antes de pagar e pedir relatório.
            if (!cliente && t === "publico") { setArea("publico"); setExige({ nota_antecipada: true, exige_boleto: true, exige_relatorio: true, exige_cnd: false }); }
          }} />
        </Campo>
        <Campo rotulo="Nome completo ou razão social" className="sm:col-span-4"><Texto name="nome" required defaultValue={cliente?.nome} autoFocus /></Campo>
        <Campo rotulo={tipo === "pf" ? "CPF" : "CNPJ"} className="sm:col-span-2"><Texto name="documento" defaultValue={documento(cliente?.documento)} /></Campo>
        <Campo rotulo="Área" className="sm:col-span-2" dica="Seção da planilha de receita."><Selecao name="area" opcoes={AREAS} value={area} onChange={(e) => setArea(e.target.value as Cliente["area"])} /></Campo>
        <Campo rotulo="Pessoa de contato" className="sm:col-span-2"><Texto name="contato" defaultValue={cliente?.contato ?? ""} /></Campo>
        <Campo rotulo="WhatsApp" className="sm:col-span-2"><Texto name="whatsapp" type="tel" placeholder="(31) 99999-9999" defaultValue={telefone(cliente?.whatsapp)} /></Campo>
        <Campo rotulo="E-mail" className="sm:col-span-2"><Texto name="email" type="email" defaultValue={cliente?.email ?? ""} /></Campo>
        <Campo rotulo="Enviar notas e cobranças por" className="sm:col-span-2"><Selecao name="canal" opcoes={CANAIS} defaultValue={cliente?.canal ?? "whatsapp"} /></Campo>
        <Campo rotulo="Telefone fixo" className="sm:col-span-2"><Texto name="telefone" defaultValue={cliente?.telefone ?? ""} /></Campo>
        <Campo rotulo="CEP" className="sm:col-span-1"><Texto name="cep" defaultValue={cliente?.cep ?? ""} /></Campo>
        <Campo rotulo="Endereço" className="sm:col-span-3"><Texto name="endereco" defaultValue={cliente?.endereco ?? ""} /></Campo>
        <Campo rotulo="Cidade" className="sm:col-span-3"><Texto name="cidade" defaultValue={cliente?.cidade ?? ""} /></Campo>
        <Campo rotulo="UF" className="sm:col-span-1"><Texto name="uf" maxLength={2} defaultValue={cliente?.uf ?? ""} /></Campo>
      </div>
      <fieldset className="mt-5">
        <legend className="mb-2 text-[13px] font-medium text-texto">O que este cliente exige</legend>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <Marcar rotulo="Nota antes do pagamento" dica="Entra na fila de emissão do dia 1." {...marca("nota_antecipada")} />
          <Marcar rotulo="Boleto" {...marca("exige_boleto")} />
          <Marcar rotulo="Relatório mensal de serviços" {...marca("exige_relatorio")} />
          <Marcar rotulo="Certidões (CND) atualizadas" {...marca("exige_cnd")} />
        </div>
      </fieldset>
      <Campo rotulo="Observações" className="mt-4"><Area name="observacoes" defaultValue={cliente?.observacoes ?? ""} /></Campo>
    </Formulario>
  );
}
