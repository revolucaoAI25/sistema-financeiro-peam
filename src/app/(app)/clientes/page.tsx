import type { Metadata } from "next";
import Link from "next/link";
import { Busca, Filtro } from "@/componentes/interativo";
import { BotaoLink, Cabecalho, Cartao, Etiqueta, Vazio } from "@/componentes/ui";
import { todas } from "@/lib/dados";
import { digitos, documento, reais, semAcento, telefone } from "@/lib/formato";
import { AREAS } from "@/lib/rotulos";
import { exigirUsuario, podeLancar } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import type { Cliente, Titulo } from "@/lib/tipos";

export const metadata: Metadata = { title: "Clientes" };

export default async function Pagina({ searchParams }: PageProps<"/clientes">) {
  const p = await searchParams;
  const q = String(p.q ?? ""), area = String(p.area ?? ""), situacao = String(p.situacao ?? "");
  const [u, db] = [await exigirUsuario(), await banco()];
  const [clientes, abertos] = await Promise.all([
    todas<Cliente & { contratos: { status: string }[] }>((a, b) => db.from("clientes").select("*, contratos(status)").order("nome").order("id").range(a, b)),
    todas<Pick<Titulo, "cliente_id" | "saldo" | "situacao">>((a, b) => db.from("v_titulos").select("cliente_id, saldo, situacao").in("situacao", ["aberto", "parcial", "atrasado"]).order("id").range(a, b)),
  ]);
  const devendo = new Map<string, number>();
  abertos.filter((t) => t.situacao === "atrasado").forEach((t) => devendo.set(t.cliente_id, (devendo.get(t.cliente_id) ?? 0) + t.saldo));
  const termos = semAcento(q).split(/\s+/).filter(Boolean);
  const lista = clientes.filter((c) => {
    if (situacao === "arquivados" ? c.ativo : !c.ativo) return false;
    if (situacao === "atraso" && !devendo.has(c.id)) return false;
    if (area && c.area !== area) return false;
    const alvo = semAcento(`${c.nome} ${c.contato ?? ""} ${c.email ?? ""} ${c.cidade ?? ""}`);
    return termos.every((t) => alvo.includes(t) || (digitos(t).length > 2 && `${digitos(c.documento)} ${digitos(c.whatsapp)}`.includes(digitos(t))));
  });
  return (
    <>
      <Cabecalho titulo="Clientes">{podeLancar(u) && <BotaoLink href="/clientes/novo" estilo="primario">Novo cliente</BotaoLink>}</Cabecalho>
      <div className="mb-4 flex flex-wrap gap-2">
        <Busca valor={q} dica="Nome, CPF, CNPJ ou telefone" />
        <Filtro nome="area" rotulo="Área" valor={area} opcoes={AREAS} vazio="Todas as áreas" />
        <Filtro nome="situacao" rotulo="Situação" valor={situacao} opcoes={{ atraso: "Com atraso", arquivados: "Arquivados" }} vazio="Ativos" />
      </div>
      <Cartao semMargem>
        {lista.length ? (
          <table className="tabela">
            <thead><tr><th>Cliente</th><th>Área</th><th>Contato</th><th className="num">Contratos ativos</th><th className="num">Em atraso</th></tr></thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id}>
                  <td><Link className="elo" href={`/clientes/${c.id}`}>{c.nome}</Link><span className="block text-xs text-apagado">{documento(c.documento) || "Sem CPF/CNPJ"}</span></td>
                  <td><Etiqueta>{AREAS[c.area]}</Etiqueta></td>
                  <td className="text-texto">{c.whatsapp ? telefone(c.whatsapp) : c.email ?? <span className="text-aviso">Sem contato</span>}</td>
                  <td className="num">{c.contratos.filter((k) => k.status === "ativo").length}</td>
                  <td className="num">{devendo.has(c.id) ? <span className="font-medium text-perigo">{reais(devendo.get(c.id))}</span> : <span className="text-apagado">Em dia</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Vazio acao={!clientes.length && <BotaoLink href="/clientes/novo">Cadastrar o primeiro</BotaoLink>}>{clientes.length ? "Nenhum cliente com esse filtro." : "Os clientes cadastrados aparecem aqui, com contratos, pagamentos e documentos."}</Vazio>}
      </Cartao>
    </>
  );
}
