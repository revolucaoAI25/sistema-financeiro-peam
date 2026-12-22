import type { Metadata } from "next";
import { Entrada } from "./entrada";

export const metadata: Metadata = { title: "Entrar" };

export default async function Pagina({ searchParams }: PageProps<"/entrar">) {
  const p = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold">Sistema financeiro</h1>
        <p className="mt-1 mb-6 text-sm text-texto">Entre com o e-mail cadastrado pelo escritório.</p>
        {p["sem-acesso"] && <p className="mb-4 rounded-md bg-latao-claro px-3 py-2 text-sm text-latao">Seu acesso não está ativo. Fale com o administrador.</p>}
        <Entrada voltar={typeof p.voltar === "string" ? p.voltar : ""} />
      </div>
    </main>
  );
}
