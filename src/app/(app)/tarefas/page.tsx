import type { Metadata } from "next";
import Link from "next/link";
import { BotaoAcao, Dialogo, Formulario } from "@/componentes/interativo";
import { Abas, Area, Cabecalho, Campo, Cartao, Etiqueta, Selecao, Texto, Vazio } from "@/componentes/ui";
import { linhas, todas } from "@/lib/dados";
import { data, dataCurta, hoje, somaDias } from "@/lib/formato";
import { exigirUsuario, podeLancar } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import { concluirTarefa, excluirTarefa, salvarTarefa } from "./acoes";

export const metadata: Metadata = { title: "Tarefas" };
type Tarefa = { id: string; titulo: string; descricao: string | null; vencimento: string; prioridade: string; responsavel_id: string | null; cliente_id: string | null; link: string | null; concluida_em: string | null; clientes: { nome: string } | null; perfis: { nome: string } | null };

export default async function Pagina({ searchParams }: PageProps<"/tarefas">) {
  const aba = (await searchParams).aba === "feitas" ? "feitas" : "abertas";
  const [u, db] = [await exigirUsuario(), await banco()];
  const consulta = db.from("tarefas").select("*, clientes(nome), perfis(nome)");
  const [lista, pessoas, clientes] = await Promise.all([
    (aba === "feitas" ? consulta.not("concluida_em", "is", null).order("concluida_em", { ascending: false }).limit(100) : consulta.is("concluida_em", null).order("vencimento").limit(500)).then((r) => linhas<Tarefa>(r)),
    db.from("perfis").select("id, nome").eq("ativo", true).order("nome").then((r) => linhas<{ id: string; nome: string }>(r)),
    todas<{ id: string; nome: string }>((a, b) => db.from("clientes").select("id, nome").eq("ativo", true).order("nome").order("id").range(a, b)),
  ]);
  const h = hoje(), pode = podeLancar(u);
  const grupos: [string, Tarefa[]][] = aba === "feitas" ? [["Concluídas", lista]] : [["Atrasadas", lista.filter((t) => t.vencimento < h)], ["Hoje", lista.filter((t) => t.vencimento === h)], ["Próximos 7 dias", lista.filter((t) => t.vencimento > h && t.vencimento <= somaDias(h, 7))], ["Depois", lista.filter((t) => t.vencimento > somaDias(h, 7))]];
  const formulario = (t?: Tarefa) => (
    <Formulario acao={salvarTarefa}>{t && <input type="hidden" name="id" value={t.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Tarefa" className="sm:col-span-2"><Texto name="titulo" required defaultValue={t?.titulo} autoFocus /></Campo>
        <Campo rotulo="Prazo"><Texto name="vencimento" type="date" required defaultValue={t?.vencimento ?? h} /></Campo><Campo rotulo="Prioridade"><Selecao name="prioridade" opcoes={{ baixa: "Baixa", normal: "Normal", alta: "Alta" }} defaultValue={t?.prioridade ?? "normal"} /></Campo>
        <Campo rotulo="Responsável"><Selecao name="responsavel_id" vazio="Ninguém definido" opcoes={pessoas.map((x) => ({ valor: x.id, texto: x.nome }))} defaultValue={t?.responsavel_id ?? ""} /></Campo><Campo rotulo="Cliente"><Selecao name="cliente_id" vazio="Nenhum" opcoes={clientes.map((x) => ({ valor: x.id, texto: x.nome }))} defaultValue={t?.cliente_id ?? ""} /></Campo>
        <Campo rotulo="Detalhes" className="sm:col-span-2"><Area name="descricao" defaultValue={t?.descricao ?? ""} /></Campo>
      </div></Formulario>
  );
  return (
    <>
      <Cabecalho titulo="Tarefas" descricao="A rotina do mês entra sozinha; o resto você acrescenta.">{pode && <Dialogo botao="Nova tarefa" titulo="Nova tarefa" estilo="primario">{formulario()}</Dialogo>}</Cabecalho>
      <Abas atual={aba} itens={[{ id: "abertas", texto: "A fazer", href: "?aba=abertas" }, { id: "feitas", texto: "Concluídas", href: "?aba=feitas" }]} />
      {!lista.length && <Cartao><Vazio>{aba === "feitas" ? "Nada concluído ainda." : "Nenhuma tarefa em aberto."}</Vazio></Cartao>}
      <div className="space-y-5">{grupos.filter(([, l]) => l.length).map(([titulo, l]) => (
        <Cartao key={titulo} titulo={titulo} semMargem><ul className="divide-y divide-linha/70">{l.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
            <div className="min-w-0 flex-1 basis-64"><p className="font-medium">{t.link ? <Link className="elo" href={t.link}>{t.titulo}</Link> : t.titulo} {t.prioridade === "alta" && <Etiqueta tom="perigo">Alta</Etiqueta>}</p>{t.descricao && <p className="text-texto">{t.descricao}</p>}{(t.clientes || t.perfis) && <p className="text-xs text-apagado">{[t.perfis?.nome, t.clientes?.nome].filter(Boolean).join(" · ")}</p>}</div>
            <span className={`tabular-nums ${!t.concluida_em && t.vencimento < h ? "text-perigo" : "text-texto"}`}>{t.concluida_em ? `Feita em ${dataCurta(t.concluida_em)}` : data(t.vencimento)}</span>
            {pode && <div className="flex gap-1.5"><BotaoAcao acao={concluirTarefa} dados={{ id: t.id, feita: String(!t.concluida_em) }}>{t.concluida_em ? "Reabrir" : "Concluir"}</BotaoAcao>{!t.concluida_em && <><Dialogo botao="Editar" titulo="Editar tarefa" pequeno estilo="discreto">{formulario(t)}</Dialogo><BotaoAcao acao={excluirTarefa} dados={{ id: t.id }} estilo="discreto" confirmar="Excluir esta tarefa?">Excluir</BotaoAcao></>}</div>}
          </li>
        ))}</ul></Cartao>
      ))}</div>
    </>
  );
}
