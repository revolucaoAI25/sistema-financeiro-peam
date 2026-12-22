import type { Metadata } from "next";
import Link from "next/link";
import { Cabecalho, Cartao } from "@/componentes/ui";
import { configuracao } from "@/lib/dados";

export const metadata: Metadata = { title: "Ajuda" };

const L = ({ href, children }: { href: string; children: React.ReactNode }) => <Link className="elo" href={href}>{children}</Link>;

export default async function Pagina() {
  const { parceiro_nome: parceiro } = await configuracao();
  const grupos: { titulo: string; itens: [string, React.ReactNode][] }[] = [
    { titulo: "Entradas", itens: [
      ["Um cliente pagou. O que eu faço?", <>Se for subir o extrato, nada: ele aparece lá para confirmar. Para lançar na hora, use <L href="/lancar">Lançar recebimento</L>. Escolha o cliente, e o contrato já traz a área, a divisão entre os advogados e os repasses. Um lançamento só dá baixa na parcela, entra no caixa e vai para a comissão.</>],
      ["Vários clientes pagaram no mesmo dia", <>Em <L href="/receber">Contas a receber</L>, use Receber várias e marque as parcelas pagas.</>],
      ["Como subo o extrato do mês?", <>Baixe no site do banco e solte em <L href="/subir">Subir arquivos</L>. Serve OFX, PDF, CSV ou Excel, de um dia ou do mês inteiro. Depois confira em <L href="/conciliacao">Extrato do banco</L>: o que o sistema reconheceu já vem marcado. Subir o mesmo período de novo não duplica.</>],
      ["O cliente pagou um valor diferente da parcela", <>Lance o valor que entrou. A parcela fica como parcial e mostra quanto falta. Se for só o restante perdoado, edite o valor da parcela.</>],
      ["Quem está devendo?", <>Em <L href="/receber">Contas a receber</L>, aba Atrasadas. O botão Cobrar abre a mensagem pronta no WhatsApp ou no e-mail e guarda a data da cobrança.</>],
    ] },
    { titulo: "Notas e documentos", itens: [
      ["Como emito uma nota?", <>Em <L href="/notas">Notas fiscais</L>, aba A emitir, o botão Emitir mostra os dados prontos para copiar e o endereço do portal. Depois é só informar o número ou subir o XML.</>],
      ["Prefeitura: nota antes do pagamento", <>Na ficha do cliente, marque “Nota antes do pagamento” e o que ele exige junto (boleto, relatório, CND). A nota aparece na fila todo mês.</>],
      ["Onde guardo contrato e certidão?", <>Solte em <L href="/subir">Subir arquivos</L> ou anexe na ficha do cliente. Com a validade preenchida, a certidão avisa quando está para vencer.</>],
    ] },
    { titulo: "Saídas", itens: [
      ["Contas que se repetem todo mês", <>Cadastre em <L href="/pagar?aba=fixas">Despesas fixas</L>. Elas são criadas sozinhas no começo de cada mês.</>],
      [`Despesa dividida com ${parceiro}`, <>Informe a parte deles ao lançar. O <L href="/parceiro">acerto do mês</L> soma tudo e mostra quanto falta reembolsar.</>],
      ["Tarifa do banco é despesa?", <>Fica no espelho da conta e não entra nas despesas do mês, como já era feito. Ao subir o extrato, isso acontece sozinho.</>],
      ["Dinheiro do cliente para custas do processo", <>Vai em <L href="/custas">Custas de clientes</L>. Não entra na receita nem na comissão.</>],
    ] },
    { titulo: "Fim do mês", itens: [
      ["Como fecho o mês e calculo as comissões?", <>Em <L href="/fechamento">Comissões</L>. Confira a lista de pendências, veja o cálculo de cada advogado e feche. O sistema cria os pagamentos na lista de contas a pagar.</>],
      ["Fechei e achei um erro", <>O administrador pode reabrir o mês em <L href="/fechamento">Comissões</L>, desde que nenhum salário ou comissão dele tenha sido pago. Se já foi, desfaça o pagamento antes.</>],
      ["O que mando para a contabilidade?", <>Em <L href="/contabilidade">Contabilidade</L>, um botão baixa tudo junto: planilha de receita, despesas, espelho das contas, extratos e folha.</>],
    ] },
  ];
  return (
    <>
      <Cabecalho titulo="Ajuda" descricao="Em qualquer tela, Ctrl K busca clientes, notas e funções." />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        {grupos.map((g) => <Cartao key={g.titulo} titulo={g.titulo} semMargem><div className="divide-y divide-linha/70">{g.itens.map(([p, r]) => <details key={p} className="group px-4 py-3 text-sm"><summary className="font-medium marker:text-marca">{p}</summary><p className="mt-2 leading-relaxed text-texto">{r}</p></details>)}</div></Cartao>)}
      </div>
    </>
  );
}
