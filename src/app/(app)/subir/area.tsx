"use client";

import clsx from "clsx";
import { CircleCheck, FileSpreadsheet, FileText, Landmark, LoaderCircle, Receipt, TriangleAlert, Upload, Users, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Escolha, type Opcao } from "@/componentes/escolha";
import { BotaoLink, Campo, estiloBotao, Marcar, Selecao, Texto } from "@/componentes/ui";
import { data, documento, plural, reais } from "@/lib/formato";
import { TIPOS_DOCUMENTO } from "@/lib/rotulos";
import type { Analise, Escolhas, Gravado } from "@/lib/subir";
import { analisar, gravar } from "./acoes";

type Item = { id: number; arquivo: File; estado: "lendo" | "pronto" | "gravando" | "feito" | "erro"; analise?: Analise; feito?: Gravado; erro?: string; escolhas: Escolhas };
const TIPOS = { extrato: ["Extrato do banco", Landmark], receita: ["Planilha de receita", FileSpreadsheet], despesas: ["Planilha de despesas", FileSpreadsheet], clientes: ["Lista de clientes", Users], notas: ["Nota fiscal", Receipt], documento: ["Documento de cliente", FileText] } as const;
const ACEITA = ".ofx,.qfx,.pdf,.csv,.txt,.xlsx,.xls,.xml,.png,.jpg,.jpeg,.doc,.docx";
let proximo = 1;

function escolhasIniciais(a: Analise): Escolhas {
  if (a.tipo === "extrato") return { conta_id: a.conta_id ?? (a.contas.length === 1 ? a.contas[0].id : null) };
  if (a.tipo === "receita" || a.tipo === "despesas") return { meses: a.meses.filter((m) => m.novas && !m.fechado).map((m) => m.mes), antigos: a.meses.filter((m) => m.antigo).map((m) => m.mes) };
  if (a.tipo === "notas") return { notas: a.notas.filter((n) => n.cliente_id && !n.ja).map((n) => ({ indice: n.indice, cliente_id: n.cliente_id! })) };
  if (a.tipo === "documento") return { cliente_id: a.cliente_id, documento: a.documento, validade: a.validade };
  return {};
}
function falta(a: Analise, e: Escolhas): string | null {
  if (a.tipo === "extrato" && !e.conta_id) return "Escolha a conta";
  if ((a.tipo === "receita" || a.tipo === "despesas") && !e.meses?.length) return "Marque um mês";
  if (a.tipo === "notas" && !e.notas?.length) return a.notas.every((n) => n.ja) ? "Já registrada" : "Escolha o cliente";
  if (a.tipo === "documento" && !e.cliente_id) return "Escolha o cliente";
  return null;
}

export function AreaDeArquivos({ clientes }: { clientes: Opcao[] }) {
  const [itens, setItens] = useState<Item[]>([]);
  const [sobre, setSobre] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const mudar = (id: number, m: Partial<Item>) => setItens((l) => l.map((i) => (i.id === id ? { ...i, ...m } : i)));

  async function receber(arquivos: File[]) {
    const novos = arquivos.map((arquivo): Item => ({ id: proximo++, arquivo, estado: "lendo", escolhas: {} }));
    setItens((l) => [...novos, ...l]);
    for (const i of novos) {
      if (i.arquivo.size > 4 * 1024 * 1024) { mudar(i.id, { estado: "erro", erro: "O arquivo passa de 4 MB. Divida o período ou reduza o PDF." }); continue; }
      const f = new FormData(); f.set("arquivo", i.arquivo);
      const r = await analisar(f).catch(() => ({ erro: "A conexão caiu. Suba de novo.", analise: undefined }));
      mudar(i.id, r.analise ? { estado: "pronto", analise: r.analise, escolhas: escolhasIniciais(r.analise) } : { estado: "erro", erro: r.erro });
    }
  }
  async function salvar(i: Item) {
    mudar(i.id, { estado: "gravando", erro: undefined });
    const f = new FormData(); f.set("arquivo", i.arquivo); f.set("escolhas", JSON.stringify(i.escolhas));
    const r = await gravar(f).catch(() => ({ erro: "A conexão caiu. Suba o arquivo de novo: o que já entrou não duplica.", feito: undefined }));
    mudar(i.id, r.feito ? { estado: "feito", feito: r.feito } : { estado: "pronto", erro: r.erro });
  }
  const prontos = itens.filter((i) => i.estado === "pronto" && i.analise && !falta(i.analise, i.escolhas));
  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setSobre(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(false); }}
        onDrop={(e) => { e.preventDefault(); setSobre(false); receber([...e.dataTransfer.files]); }}
        className={clsx("rounded-cartao border-2 border-dashed px-6 text-center transition-colors", itens.length ? "py-7" : "py-14", sobre ? "border-marca bg-marca-claro" : "border-areia bg-papel")}
      >
        <Upload className="mx-auto mb-3 text-marca" size={30} strokeWidth={1.6} aria-hidden />
        <p className="font-titulo text-lg font-semibold">Solte os arquivos aqui</p>
        <p className="mx-auto mt-1 mb-4 max-w-lg text-sm text-texto">Pode ser um ou vários de uma vez. O sistema descobre o que é cada um e mostra o que achou antes de salvar.</p>
        <button type="button" className={estiloBotao("primario")} onClick={() => entrada.current?.click()}>Escolher arquivos</button>
        <input ref={entrada} type="file" multiple accept={ACEITA} className="sr-only" tabIndex={-1} aria-label="Escolher arquivos" onChange={(e) => { receber([...(e.target.files ?? [])]); e.target.value = ""; }} />
      </div>
      {prontos.length > 1 && <div className="flex items-center justify-between gap-3 rounded-cartao bg-marca-claro px-4 py-3 text-sm"><span>{prontos.length} arquivos prontos para salvar.</span><button type="button" className={estiloBotao("primario")} onClick={async () => { for (const i of prontos) await salvar(i); }}>Salvar todos</button></div>}
      <div aria-live="polite" className="space-y-3">
        {itens.map((i) => <Arquivo key={i.id} item={i} clientes={clientes} aoMudar={(e) => mudar(i.id, { escolhas: { ...i.escolhas, ...e } })} aoSalvar={() => salvar(i)} aoTirar={() => setItens((l) => l.filter((x) => x.id !== i.id))} />)}
      </div>
    </div>
  );
}

function Arquivo({ item: i, clientes, aoMudar, aoSalvar, aoTirar }: { item: Item; clientes: Opcao[]; aoMudar: (e: Escolhas) => void; aoSalvar: () => void; aoTirar: () => void }) {
  const [titulo, Icone] = i.analise ? TIPOS[i.analise.tipo] : ["Arquivo", FileText];
  const pendencia = i.analise && falta(i.analise, i.escolhas), avisos = i.feito?.avisos ?? i.analise?.avisos ?? [];
  return (
    <section className="cartao p-4" aria-label={i.arquivo.name}>
      <div className="flex items-start gap-3">
        <span className={clsx("grid size-10 shrink-0 place-items-center rounded-lg", i.estado === "feito" ? "bg-ok-claro text-ok" : i.estado === "erro" ? "bg-perigo-claro text-perigo" : "bg-marca-claro text-marca")}>
          {i.estado === "feito" ? <CircleCheck size={20} /> : i.estado === "erro" ? <TriangleAlert size={20} /> : ["lendo", "gravando"].includes(i.estado) ? <LoaderCircle size={20} className="animate-spin" /> : <Icone size={20} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{i.estado === "lendo" ? "Lendo…" : i.estado === "gravando" ? "Salvando…" : titulo}</p>
          <p className="truncate text-[13px] text-apagado">{i.arquivo.name}</p>
        </div>
        {!["lendo", "gravando"].includes(i.estado) && <button type="button" onClick={aoTirar} aria-label={`Tirar ${i.arquivo.name} da lista`} className="rounded p-1 text-apagado hover:bg-suave"><X size={18} /></button>}
      </div>
      {i.erro && <p role="alert" className="mt-3 rounded-md bg-perigo-claro px-3 py-2 text-sm text-perigo">{i.erro}</p>}
      {i.feito && <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><p className="text-sm">{i.feito.ok}</p>{i.feito.ir && <BotaoLink estilo="primario" href={i.feito.ir.href}>{i.feito.ir.texto}</BotaoLink>}</div>}
      {i.analise && ["pronto", "gravando"].includes(i.estado) && <div className="mt-4 border-t border-linha pt-4"><Conteudo a={i.analise} e={i.escolhas} clientes={clientes} mudar={aoMudar} /></div>}
      {avisos.length > 0 && <details className="mt-3 rounded-md bg-aviso-claro px-3 py-2 text-sm text-aviso"><summary>{plural(avisos.length, "ponto para conferir", "pontos para conferir")}</summary><ul className="mt-2 max-h-56 list-disc space-y-1 overflow-y-auto pl-5">{avisos.map((x, n) => <li key={n}>{x}</li>)}</ul></details>}
      {i.analise && i.estado === "pronto" && <div className="mt-4 flex items-center justify-end gap-3">{pendencia && <span className="text-sm text-texto">{pendencia}</span>}<button type="button" disabled={!!pendencia} onClick={aoSalvar} className={estiloBotao("primario")}>{i.analise.tipo === "documento" ? "Guardar" : "Salvar no sistema"}</button></div>}
    </section>
  );
}
const Dado = ({ rotulo, children }: { rotulo: string; children: ReactNode }) => <div><dt className="text-[13px] text-apagado">{rotulo}</dt><dd className="font-medium tabular-nums">{children}</dd></div>;

function Conteudo({ a, e, clientes, mudar }: { a: Analise; e: Escolhas; clientes: Opcao[]; mudar: (e: Escolhas) => void }) {
  if (a.tipo === "extrato") return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4"><Dado rotulo="Período">{data(a.de)} a {data(a.ate)}</Dado><Dado rotulo="Linhas novas">{a.novas} de {a.total}</Dado><Dado rotulo="Entradas">{reais(a.entradas)}</Dado><Dado rotulo="Saídas">{reais(a.saidas)}</Dado></dl>
      {a.conta_id ? <p className="text-sm text-texto">Conta reconhecida: {a.contas.find((c) => c.id === a.conta_id)?.nome}.</p> : <Campo rotulo="De que conta é?" className="max-w-sm"><Selecao vazio="Escolha a conta" opcoes={a.contas.map((c) => ({ valor: c.id, texto: c.nome }))} value={e.conta_id ?? ""} onChange={(x) => mudar({ conta_id: x.target.value || null })} /></Campo>}
      {!a.novas && <p className="text-sm text-texto">Este período já está no sistema. Salvar de novo não duplica nada.</p>}
    </div>
  );
  if (a.tipo === "receita" || a.tipo === "despesas") {
    const troca = (lista: string[] = [], m: string, tem: boolean) => (tem ? [...lista, m] : lista.filter((x) => x !== m));
    return (
      <div className="space-y-3">
        <div className="overflow-x-auto"><table className="tabela"><thead><tr><th>Mês</th><th className="num">Linhas</th><th className="num">Novas</th><th className="num">Total</th>{a.tipo === "receita" && <th>Comissão</th>}</tr></thead>
          <tbody>{a.meses.map((m) => <tr key={m.mes}>
            <td><Marcar rotulo={m.nome} dica={m.fechado ? "Mês fechado. Reabra para incluir." : !m.novas ? "Já está tudo no sistema" : undefined} disabled={m.fechado || !m.novas} checked={!!e.meses?.includes(m.mes)} onChange={(x) => mudar({ meses: troca(e.meses, m.mes, x.target.checked) })} /></td>
            <td className="num">{m.linhas}</td><td className="num">{m.novas}</td><td className="num">{reais(m.total)}</td>
            {a.tipo === "receita" && <td><Marcar rotulo="Já foi paga" disabled={!e.meses?.includes(m.mes)} checked={!!e.antigos?.includes(m.mes)} onChange={(x) => mudar({ antigos: troca(e.antigos, m.mes, x.target.checked) })} /></td>}
          </tr>)}</tbody></table></div>
        {a.tipo === "receita" && <p className="text-[13px] text-apagado">Marque “Já foi paga” nos meses antigos: eles entram com o percentual da planilha, sem recalcular nem criar repasse a pagar.</p>}
        {a.tipo === "despesas" && <p className="text-[13px] text-apagado">A planilha traz só a parte do escritório nas contas divididas, e o banco mostra o valor cheio. Use a planilha para os meses antigos; no mês corrente, prefira o extrato ou o lançamento, para a mesma conta não entrar duas vezes.</p>}
        {a.tipo === "receita" && a.clientesNovos.length > 0 && <details className="text-sm"><summary className="text-texto">{plural(a.clientesNovos.length, "cliente novo será cadastrado", "clientes novos serão cadastrados")}</summary><p className="mt-1 text-apagado">{a.clientesNovos.join(", ")}</p></details>}
      </div>
    );
  }
  if (a.tipo === "clientes") return <div className="text-sm"><p>{plural(a.novos.length, "cliente novo", "clientes novos")} e {plural(a.existentes, "já cadastrado", "já cadastrados")}. Dos que já existem, só entram os dados preenchidos na planilha; nada é apagado.</p>{a.novos.length > 0 && <p className="mt-1 line-clamp-3 text-apagado">{a.novos.join(", ")}</p>}</div>;
  if (a.tipo === "notas") return (
    <ul className="space-y-4">{a.notas.map((n) => (
      <li key={n.indice} className="grid gap-3 sm:grid-cols-[1fr_20rem]">
        <div className="text-sm"><p className="font-medium">Nota {n.numero} · {reais(n.valor)} · {data(n.emissao)}</p><p className="text-texto">{n.nome} {n.documento && <span className="text-apagado">{documento(n.documento)}</span>}</p>{n.ja ? <p className="text-aviso">Esta nota já está registrada.</p> : n.vinculo && <p className="text-ok">{n.vinculo}</p>}</div>
        {!n.ja && <Escolha opcoes={clientes} dica="De que cliente é?" valor={e.notas?.find((x) => x.indice === n.indice)?.cliente_id ?? ""} aoEscolher={(v) => mudar({ notas: [...(e.notas ?? []).filter((x) => x.indice !== n.indice), { indice: n.indice, cliente_id: v }] })} />}
      </li>
    ))}</ul>
  );
  return (
    <div className="grid gap-4 sm:grid-cols-[1fr_12rem_10rem]">
      <Campo rotulo="Cliente"><Escolha opcoes={clientes} valor={e.cliente_id ?? ""} aoEscolher={(v) => mudar({ cliente_id: v })} dica="De que cliente é?" /></Campo>
      <Campo rotulo="Tipo"><Selecao opcoes={TIPOS_DOCUMENTO} value={e.documento} onChange={(x) => mudar({ documento: x.target.value })} /></Campo>
      <Campo rotulo="Validade"><Texto type="date" value={e.validade ?? ""} onChange={(x) => mudar({ validade: x.target.value || null })} /></Campo>
    </div>
  );
}
