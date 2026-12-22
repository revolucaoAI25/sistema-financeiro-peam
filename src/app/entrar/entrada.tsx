"use client";

import { startTransition, useActionState } from "react";
import { Campo, estiloBotao, Texto } from "@/componentes/ui";
import { entrar } from "./acoes";

export function Entrada({ voltar }: { voltar: string }) {
  const [estado, acao, pendente] = useActionState(entrar, {});
  return (
    // onSubmit para o e-mail continuar preenchido quando a senha estiver errada; action cobre o envio sem JavaScript.
    <form action={acao} onSubmit={(e) => { e.preventDefault(); const dados = new FormData(e.currentTarget); startTransition(() => acao(dados)); }} className="cartao space-y-4 p-5">
      <input type="hidden" name="voltar" value={voltar} />
      <Campo rotulo="E-mail"><Texto name="email" type="email" autoComplete="username" required autoFocus /></Campo>
      <Campo rotulo="Senha"><Texto name="senha" type="password" autoComplete="current-password" required /></Campo>
      {estado.erro && <p role="alert" className="rounded-md bg-perigo-claro px-3 py-2 text-sm text-perigo">{estado.erro}</p>}
      <button className={`${estiloBotao("primario")} w-full`} disabled={pendente}>{pendente ? "Entrando…" : "Entrar"}</button>
    </form>
  );
}
