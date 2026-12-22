import type { Metadata } from "next";
import Link from "next/link";
import { Cabecalho, Cartao, Vazio } from "@/componentes/ui";
import { todas } from "@/lib/dados";
import { documento } from "@/lib/formato";
import { exigirUsuario, podeLancar } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import { AreaDeArquivos } from "./area";

export const metadata: Metadata = { title: "Subir arquivos" };

const ACEITOS = [
  ["Extrato do banco", "OFX, PDF do Banco do Brasil, CSV ou Excel. Depois você confirma o que é cada linha, tudo numa tela só."],
  ["Planilha de receita ou de despesas", "O mesmo Excel que o escritório já usa. Você escolhe os meses, e o que já está lançado não duplica."],
  ["Nota fiscal", "O XML baixado do portal. A nota entra na parcela ou no recebimento certo."],
  ["Lista de clientes", "Excel ou CSV com nome e CPF, CNPJ, e-mail ou WhatsApp. Completa o cadastro de quem já existe."],
  ["Contrato, certidão, boleto, comprovante", "PDF, imagem ou Word. Fica na ficha do cliente e pode ir anexado nas mensagens."],
] as const;

export default async function Pagina() {
  const u = await exigirUsuario();
  if (!podeLancar(u)) return <Vazio>Seu usuário só consulta. Peça ao administrador para subir arquivos.</Vazio>;
  const db = await banco();
  const clientes = await todas<{ id: string; nome: string; documento: string | null }>((a, b) => db.from("clientes").select("id, nome, documento").eq("ativo", true).order("nome").order("id").range(a, b));
  return (
    <>
      <Cabecalho titulo="Subir arquivos" />
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_22rem]">
        <AreaDeArquivos clientes={clientes.map((c) => ({ valor: c.id, texto: c.nome, detalhe: documento(c.documento) || undefined }))} />
        <div className="space-y-5">
          <Cartao titulo="O que pode subir" semMargem><dl className="divide-y divide-linha/70">{ACEITOS.map(([t, d]) => <div key={t} className="px-4 py-3"><dt className="text-sm font-medium">{t}</dt><dd className="mt-0.5 text-[13px] text-texto">{d}</dd></div>)}</dl></Cartao>
          <Cartao titulo="Prefere lançar um a um?"><ul className="space-y-2 text-sm"><li><Link className="elo" href="/lancar">Recebimento de um cliente</Link></li><li><Link className="elo" href="/receber">Baixa nas parcelas em aberto</Link></li><li><Link className="elo" href="/pagar">Contas a pagar</Link></li></ul><p className="mt-3 text-[13px] text-apagado">Os dois jeitos se misturam sem duplicar: o que você lançou à mão é reconhecido quando o extrato chega.</p></Cartao>
        </div>
      </div>
    </>
  );
}
