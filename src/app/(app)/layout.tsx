import { Avisos } from "@/componentes/interativo";
import { Menu } from "@/componentes/menu";
import { configuracao } from "@/lib/dados";
import { exigirUsuario } from "@/lib/sessao";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const [usuario, cfg] = [await exigirUsuario(), await configuracao()];
  return (
    <Avisos>
      <div className="lg:grid lg:grid-cols-[15rem_1fr]">
        <Menu nome={usuario.nome} papel={usuario.papel} escritorio={cfg.escritorio_nome} parceiro={cfg.parceiro_nome} />
        <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-8"><div className="mx-auto max-w-[84rem]">{children}</div></main>
      </div>
    </Avisos>
  );
}
