"use client";

import { estiloBotao } from "@/componentes/ui";

export default function Erro({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="cartao mx-auto mt-16 max-w-md p-6 text-center">
      <h1 className="text-lg font-semibold">Não foi possível carregar esta tela</h1>
      <p className="mt-2 mb-4 text-sm text-texto">Seus dados estão salvos. Tente de novo; se continuar, avise o suporte dizendo qual tela estava abrindo.</p>
      <button className={estiloBotao("primario")} onClick={reset}>Tentar de novo</button>
    </div>
  );
}
