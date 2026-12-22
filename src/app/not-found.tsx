import { BotaoLink } from "@/componentes/ui";

export default function NaoEncontrado() {
  return (
    <main className="grid min-h-screen place-items-center p-6 text-center">
      <div><h1 className="text-xl font-semibold">Página não encontrada</h1><p className="mt-2 mb-4 text-sm text-texto">O registro pode ter sido excluído.</p><BotaoLink href="/" estilo="primario">Ir para o painel</BotaoLink></div>
    </main>
  );
}
