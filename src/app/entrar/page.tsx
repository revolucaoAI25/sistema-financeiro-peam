import type { Metadata } from "next";
import Image from "next/image";
import { Marca } from "@/componentes/marca";
import { Entrada } from "./entrada";

export const metadata: Metadata = { title: "Entrar" };

export default async function Pagina({ searchParams }: PageProps<"/entrar">) {
  const p = await searchParams;
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <div className="relative flex min-h-56 flex-col justify-end overflow-hidden bg-marca-funda p-8 lg:p-12">
        <Image src="/escritorio.webp" alt="Entrada do escritório" fill priority sizes="(min-width: 1024px) 52vw, 100vw" className="object-cover" />
        <div className="absolute inset-0 bg-linear-to-t from-marca-funda via-marca/45 to-transparent" />
        <div className="relative"><Marca nome="Paulo Eduardo Mello Advogados Associados" grande /></div>
      </div>
      <div className="grid place-items-center p-6">
        <div className="w-full max-w-sm">
          <h1 className="text-3xl font-bold">Sistema financeiro</h1>
          <p className="mt-1 mb-6 text-sm text-texto">Entre com o e-mail cadastrado pelo escritório.</p>
          {p["sem-acesso"] && <p className="mb-4 rounded-md bg-aviso-claro px-3 py-2 text-sm text-aviso">Seu acesso não está ativo. Fale com o administrador.</p>}
          <Entrada voltar={typeof p.voltar === "string" ? p.voltar : ""} />
        </div>
      </div>
    </main>
  );
}
