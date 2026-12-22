import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Cabecalho } from "@/componentes/ui";
import { caixinhas, equipe, parametrosDo, uma } from "@/lib/dados";
import { hoje, mesAtual } from "@/lib/formato";
import { pessoas, potes } from "@/lib/pessoas";
import { banco } from "@/lib/supabase/servidor";
import type { Cliente } from "@/lib/tipos";
import { FormularioContrato } from "../formulario";

export const metadata: Metadata = { title: "Novo contrato" };

export default async function Pagina({ searchParams }: PageProps<"/contratos/novo">) {
  const { cliente: id } = await searchParams;
  if (typeof id !== "string") redirect("/clientes");
  const [cliente, eq, cx, par] = await Promise.all([(await banco()).from("clientes").select("*").eq("id", id).maybeSingle().then((r) => uma<Cliente>(r)), equipe(), caixinhas(), parametrosDo(mesAtual())]);
  if (!cliente) notFound();
  return <><Cabecalho titulo="Novo contrato" voltar={{ href: `/clientes/${id}`, texto: cliente.nome }} /><FormularioContrato cliente={cliente} equipe={pessoas(eq)} caixinhas={potes(cx)} imposto={par.imposto} teto={par.teto_distribuicao} hoje={hoje()} /></>;
}
