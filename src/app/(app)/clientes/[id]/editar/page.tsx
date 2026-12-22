import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Cabecalho } from "@/componentes/ui";
import { uma } from "@/lib/dados";
import { banco } from "@/lib/supabase/servidor";
import type { Cliente } from "@/lib/tipos";
import { FormularioCliente } from "../../formulario";

export const metadata: Metadata = { title: "Editar cliente" };

export default async function Pagina({ params }: PageProps<"/clientes/[id]/editar">) {
  const { id } = await params;
  const cliente = uma<Cliente>(await (await banco()).from("clientes").select("*").eq("id", id).maybeSingle());
  if (!cliente) notFound();
  return <><Cabecalho titulo="Editar cliente" voltar={{ href: `/clientes/${id}`, texto: cliente.nome }} /><FormularioCliente cliente={cliente} /></>;
}
