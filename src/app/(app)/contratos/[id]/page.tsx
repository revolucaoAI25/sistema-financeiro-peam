import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BotaoAcao } from "@/componentes/interativo";
import { Cabecalho } from "@/componentes/ui";
import { caixinhas, equipe, parametrosDo, uma } from "@/lib/dados";
import { hoje, mesAtual } from "@/lib/formato";
import { pessoas, potes } from "@/lib/pessoas";
import { banco } from "@/lib/supabase/servidor";
import type { Cliente, Contrato } from "@/lib/tipos";
import { excluirContrato } from "../../clientes/acoes";
import { FormularioContrato } from "../formulario";

export const metadata: Metadata = { title: "Contrato" };

export default async function Pagina({ params }: PageProps<"/contratos/[id]">) {
  const { id } = await params;
  const [contrato, eq, cx, par] = await Promise.all([
    (await banco()).from("contratos").select("*, contrato_distribuicao(*), contrato_repasses(*), clientes(*)").eq("id", id).maybeSingle().then((r) => uma<Contrato & { clientes: Cliente }>(r)), equipe(), caixinhas(), parametrosDo(mesAtual()),
  ]);
  if (!contrato) notFound();
  return (
    <>
      <Cabecalho titulo={contrato.titulo} voltar={{ href: `/clientes/${contrato.cliente_id}`, texto: contrato.clientes.nome }} descricao="Ao mudar valor, dia ou parcelas, só as parcelas futuras ainda não enviadas são refeitas.">
        <BotaoAcao acao={excluirContrato} dados={{ id, cliente: contrato.cliente_id }} estilo="perigo" pequeno={false} confirmar="Excluir este contrato e as parcelas em aberto?">Excluir</BotaoAcao>
      </Cabecalho>
      <FormularioContrato cliente={contrato.clientes} contrato={contrato} equipe={pessoas(eq, contrato.contrato_distribuicao.map((d) => d.profissional_id))} caixinhas={potes(cx)} imposto={par.imposto} teto={par.teto_distribuicao} hoje={hoje()} />
    </>
  );
}
