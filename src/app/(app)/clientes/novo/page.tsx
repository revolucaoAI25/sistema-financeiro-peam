import type { Metadata } from "next";
import { Cabecalho } from "@/componentes/ui";
import { FormularioCliente } from "../formulario";

export const metadata: Metadata = { title: "Novo cliente" };

export default function Pagina() {
  return <><Cabecalho titulo="Novo cliente" voltar={{ href: "/clientes", texto: "Clientes" }} /><FormularioCliente /></>;
}
