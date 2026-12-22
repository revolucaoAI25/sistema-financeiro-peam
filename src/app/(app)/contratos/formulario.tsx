"use client";

import { useState } from "react";
import { EditorDistribuicao, EditorRepasses } from "@/componentes/distribuicao";
import { deFatias, fatiasJson, type LinhaRepasse, type Pessoa } from "@/lib/fatias";
import { Formulario } from "@/componentes/interativo";
import { Area, Campo, Marcar, Moeda, Selecao, Texto } from "@/componentes/ui";
import { decimal, lerValor, reais } from "@/lib/formato";
import { AREAS, CLASSIFICACOES, FORMAS, MODALIDADES } from "@/lib/rotulos";
import type { Cliente, Contrato } from "@/lib/tipos";
import { salvarContrato } from "../clientes/acoes";

export function FormularioContrato({ cliente, contrato, equipe, caixinhas, imposto, teto, hoje }: { cliente: Pick<Cliente, "id" | "area" | "tipo">; contrato?: Contrato; equipe: Pessoa[]; caixinhas: Pessoa[]; imposto: number; teto: number; hoje: string }) {
  const [modalidade, setModalidade] = useState(contrato?.modalidade ?? (cliente.tipo === "publico" ? "mensal" : "parcelado"));
  const [valor, setValor] = useState(contrato?.valor_parcela ? decimal(contrato.valor_parcela) : "");
  const [entrada, setEntrada] = useState(contrato?.valor_entrada ? decimal(contrato.valor_entrada) : "");
  const [parcelas, setParcelas] = useState(String(contrato?.parcelas ?? ""));
  const [dist, setDist] = useState(deFatias(contrato?.contrato_distribuicao ?? []));
  const [repasses, setRepasses] = useState<LinhaRepasse[]>((contrato?.contrato_repasses ?? []).map((r) => ({ ...r, percentual: r.percentual ? String(Math.round(r.percentual * 1e4) / 100).replace(".", ",") : "", valor: r.valor ? decimal(r.valor) : "" })));
  const total = (lerValor(entrada) || 0) + (lerValor(valor) || 0) * (Number(parcelas) || 0);
  return (
    <Formulario acao={salvarContrato} enviar="Salvar contrato" className="max-w-4xl">
      <input type="hidden" name="cliente_id" value={cliente.id} />
      {contrato && <input type="hidden" name="id" value={contrato.id} />}
      <input type="hidden" name="distribuicao" value={fatiasJson(dist)} />
      <input type="hidden" name="repasses" value={JSON.stringify(repasses)} />
      <div className="cartao p-5">
        <h2 className="mb-4 text-[15px] font-semibold">Contrato</h2>
        <div className="grid gap-4 sm:grid-cols-6">
          <Campo rotulo="Nome do contrato" className="sm:col-span-4" dica="Aparece nas parcelas e nas mensagens ao cliente."><Texto name="titulo" required placeholder="Ex.: Assessoria jurídica mensal" defaultValue={contrato?.titulo} /></Campo>
          <Campo rotulo="Nº do processo ou contrato" className="sm:col-span-2"><Texto name="processo" defaultValue={contrato?.processo ?? ""} /></Campo>
          <Campo rotulo="Área" className="sm:col-span-2"><Selecao name="area" opcoes={AREAS} defaultValue={contrato?.area ?? cliente.area} /></Campo>
          <Campo rotulo="Classificação" className="sm:col-span-2"><Selecao name="classificacao" opcoes={CLASSIFICACOES} defaultValue={contrato?.classificacao ?? "honorarios"} /></Campo>
          <Campo rotulo="Situação" className="sm:col-span-2"><Selecao name="status" opcoes={{ ativo: "Ativo", suspenso: "Suspenso", encerrado: "Encerrado" }} defaultValue={contrato?.status ?? "ativo"} /></Campo>
        </div>
      </div>
      <div className="cartao mt-4 p-5">
        <h2 className="mb-4 text-[15px] font-semibold">Cobrança</h2>
        <div className="grid gap-4 sm:grid-cols-6">
          <Campo rotulo="Como é cobrado" className="sm:col-span-3"><Selecao name="modalidade" opcoes={MODALIDADES} value={modalidade} onChange={(e) => setModalidade(e.target.value as Contrato["modalidade"])} /></Campo>
          <Campo rotulo="Forma de pagamento" className="sm:col-span-3"><Selecao name="forma" opcoes={FORMAS} defaultValue={contrato?.forma ?? (cliente.tipo === "publico" ? "boleto" : "pix")} /></Campo>
          {modalidade === "parcelado" && <Campo rotulo="Entrada (R$)" className="sm:col-span-2" dica="Vence na data de início."><Moeda name="valor_entrada" value={entrada} onChange={(e) => setEntrada(e.target.value)} /></Campo>}
          <Campo rotulo={modalidade === "avulso" ? "Valor previsto (R$)" : modalidade === "mensal" ? "Valor mensal (R$)" : "Valor de cada parcela (R$)"} className="sm:col-span-2"><Moeda name="valor_parcela" value={valor} onChange={(e) => setValor(e.target.value)} /></Campo>
          {modalidade === "parcelado" && <Campo rotulo="Parcelas" className="sm:col-span-2" dica={total > 0 ? `Total do contrato: ${reais(total)}` : "Sem contar a entrada."}><Texto name="parcelas" type="number" min={1} max={240} value={parcelas} onChange={(e) => setParcelas(e.target.value)} /></Campo>}
          <Campo rotulo="Vence todo dia" className="sm:col-span-2"><Texto name="dia_vencimento" type="number" min={1} max={31} required defaultValue={contrato?.dia_vencimento ?? 10} /></Campo>
          <Campo rotulo="Início" className="sm:col-span-2"><Texto name="inicio" type="date" required defaultValue={contrato?.inicio ?? hoje} /></Campo>
          <Campo rotulo="Fim" className="sm:col-span-2" dica={modalidade === "mensal" ? "Em branco, continua todo mês." : undefined}><Texto name="fim" type="date" defaultValue={contrato?.fim ?? ""} /></Campo>
        </div>
        <div className="mt-4"><Marcar rotulo="Emite nota fiscal" dica="Desmarque quando o cliente recebe só recibo." name="emite_nota" defaultChecked={contrato?.emite_nota ?? true} /></div>
      </div>
      <div className="cartao mt-4 p-5">
        <h2 className="text-[15px] font-semibold">Distribuição para a equipe</h2>
        <p className="mt-1 mb-4 text-sm text-texto">Vale para cada pagamento deste contrato. Dá para ajustar num recebimento específico na hora de lançar.</p>
        <EditorDistribuicao linhas={dist} mudar={setDist} equipe={equipe} caixinhas={caixinhas} teto={teto} />
        <h3 className="mt-6 mb-1 text-sm font-semibold">Repasse a parceiros e indicações</h3>
        <p className="mb-3 text-sm text-texto">Quando parte do valor vai para quem indicou ou para outro escritório.</p>
        <EditorRepasses linhas={repasses} mudar={setRepasses} imposto={imposto} />
      </div>
      <Campo rotulo="Observações" className="mt-4"><Area name="observacoes" defaultValue={contrato?.observacoes ?? ""} /></Campo>
    </Formulario>
  );
}
