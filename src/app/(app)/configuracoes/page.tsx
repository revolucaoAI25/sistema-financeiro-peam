import type { Metadata } from "next";
import { Dialogo, Formulario } from "@/componentes/interativo";
import { Abas, Alerta, Area, Cabecalho, Campo, Cartao, Etiqueta, Marcar, Moeda, Selecao, Texto, Vazio } from "@/componentes/ui";
import { caixinhas, categorias, configuracao, contas, equipe, linhas } from "@/lib/dados";
import { cotasDoMes } from "@/lib/calculo";
import { emailConfigurado, whatsappConfigurado } from "@/lib/envio";
import { dataHora, decimal, hoje, mesAtual, nomeMes, porcento, reais } from "@/lib/formato";
import { GRUPOS, PAPEIS, TIPOS_PROFISSIONAL, type Grupo } from "@/lib/rotulos";
import { exigirUsuario, type Usuario } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import type { Categoria, Conta, Cota, Profissional } from "@/lib/tipos";
import { alterarUsuario, criarUsuario, salvarCategoria, salvarConta, salvarCotas, salvarEscritorio, salvarParametros, salvarProfissional, salvarTarefaModelo, trocarMinhaSenha } from "./acoes";

export const metadata: Metadata = { title: "Configurações" };
const pc = (v: number) => decimal(v * 100).replace(/,00$/, "");
const TIPOS_CONTA = { corrente: "Conta do escritório", custas: "Conta de custas de clientes", caixa: "Caixa em dinheiro" };
const TABELAS: Record<string, string> = { perfis: "Usuário", configuracoes: "Dados do escritório", parametros: "Regra de cálculo", profissionais: "Equipe", caixinha_cotas: "Cota de caixinha", clientes: "Cliente", contratos: "Contrato", contrato_distribuicao: "Distribuição de contrato", contrato_repasses: "Repasse de contrato", contas: "Conta", notas: "Nota", titulos: "Parcela", recebimentos: "Recebimento", recebimento_distribuicao: "Distribuição de recebimento", recebimento_repasses: "Repasse de recebimento", recorrentes: "Despesa fixa", despesas: "Despesa", fechamentos: "Fechamento", parceiro_lancamentos: "Acerto com parceiro", ajustes_folha: "Ajuste de folha", custas: "Custas", documentos: "Documento" };
type Registro = { id: number; tabela: string; registro: string; acao: string; antes: Record<string, unknown> | null; depois: Record<string, unknown> | null; usuario: string | null; em: string };

function mudancas(r: Registro) {
  if (r.acao !== "update" || !r.antes || !r.depois) { const x = (r.depois ?? r.antes ?? {}) as Record<string, unknown>; return [x.nome ?? x.titulo ?? x.descricao ?? x.referencia ?? x.numero, x.valor !== undefined && reais(Number(x.valor))].filter(Boolean).join(" · "); }
  return Object.keys(r.depois).filter((k) => JSON.stringify(r.antes![k]) !== JSON.stringify(r.depois![k]) && k !== "detalhe").slice(0, 5).map((k) => `${k.replaceAll("_", " ")}: ${String(r.antes![k] ?? "vazio").slice(0, 40)} → ${String(r.depois![k] ?? "vazio").slice(0, 40)}`).join("; ");
}

export default async function Pagina({ searchParams }: PageProps<"/configuracoes">) {
  const u = await exigirUsuario();
  const admin = u.papel === "admin";
  const abas = [["escritorio", "Escritório"], ["equipe", "Equipe"], ["caixinhas", "Caixinhas"], ["regras", "Regras de cálculo"], ["contas", "Contas"], ["categorias", "Categorias"], ["rotina", "Tarefas mensais"], ["usuarios", "Usuários"], ["historico", "Histórico de alterações"], ["senha", "Minha senha"]] as const;
  const pedida = String((await searchParams).aba ?? "");
  const aba = abas.some(([i]) => i === pedida) ? pedida : admin ? "escritorio" : "senha";
  const visiveis = admin ? abas : abas.filter(([i]) => i === "senha");
  if (!admin && aba !== "senha") return <><Cabecalho titulo="Configurações" /><Cartao><Vazio>Só o administrador muda as configurações.</Vazio></Cartao></>;
  return (
    <>
      <Cabecalho titulo="Configurações" />
      <Abas atual={aba} itens={visiveis.map(([id, texto]) => ({ id, texto, href: `?aba=${id}` }))} />
      {aba === "escritorio" && <Escritorio />}{aba === "equipe" && <Equipe />}{aba === "caixinhas" && <Caixinhas />}{aba === "regras" && <Regras />}{aba === "contas" && <Contas />}{aba === "categorias" && <Categorias />}{aba === "rotina" && <Rotina />}{aba === "usuarios" && <Usuarios eu={u} />}{aba === "historico" && <Historico />}
      {aba === "senha" && <Cartao titulo="Trocar minha senha" className="max-w-md"><Formulario acao={trocarMinhaSenha} enviar="Trocar senha"><div className="space-y-4"><Campo rotulo="Senha atual"><Texto type="password" name="atual" required autoComplete="current-password" /></Campo><Campo rotulo="Senha nova" dica="Pelo menos 10 caracteres."><Texto type="password" name="nova" required minLength={10} autoComplete="new-password" /></Campo><Campo rotulo="Repita a senha nova"><Texto type="password" name="repetir" required autoComplete="new-password" /></Campo></div></Formulario></Cartao>}
    </>
  );
}

async function Escritorio() {
  const x = await configuracao();
  const envio = [!whatsappConfigurado() && "WhatsApp", !emailConfigurado() && "e-mail"].filter(Boolean);
  return (
    <Formulario acao={salvarEscritorio} className="max-w-3xl">
      <div className="cartao grid gap-4 p-5 sm:grid-cols-2">
        <Campo rotulo="Nome do escritório" className="sm:col-span-2"><Texto name="escritorio_nome" required defaultValue={x.escritorio_nome} /></Campo><Campo rotulo="CNPJ"><Texto name="escritorio_cnpj" defaultValue={x.escritorio_cnpj ?? ""} /></Campo><Campo rotulo="Chave Pix" dica="Vai nas mensagens aos clientes."><Texto name="chave_pix" defaultValue={x.chave_pix ?? ""} /></Campo>
        <Campo rotulo="Escritório parceiro" dica="Quem divide as despesas."><Texto name="parceiro_nome" required defaultValue={x.parceiro_nome} /></Campo><Campo rotulo="Dia de pagar salários e comissões"><Texto name="dia_pagamento" type="number" min={1} max={28} required defaultValue={x.dia_pagamento} /></Campo>
      </div>
      <div className="cartao mt-4 p-5">
        <h2 className="text-[15px] font-semibold">Mensagens aos clientes</h2>
        <p className="mt-1 mb-4 text-sm text-texto">Use {"{contato}, {cliente}, {nota}, {referencia}, {valor}, {vencimento}, {pix} e {escritorio}"}. O sistema troca pelos dados de cada cobrança.</p>
        {envio.length > 0 && <div className="mb-4"><Alerta>Envio direto por {envio.join(" e ")} ainda não configurado. Enquanto isso, o sistema abre a mensagem pronta para você apertar enviar.</Alerta></div>}
        <div className="mb-4 space-y-3"><Marcar name="cobranca_automatica" rotulo="Enviar lembretes e cobranças sozinho" dica="Todo dia de manhã, só por canais com envio direto configurado." defaultChecked={x.cobranca_automatica} />
          <div className="grid gap-4 sm:grid-cols-2"><Campo rotulo="Lembrar quantos dias antes"><Texto name="lembrete_dias_antes" type="number" min={0} max={30} defaultValue={x.lembrete_dias_antes} /></Campo><Campo rotulo="Cobrar quantos dias depois" dica="Separe por vírgula."><Texto name="cobranca_dias_apos" defaultValue={x.cobranca_dias_apos.join(", ")} /></Campo></div></div>
        <div className="space-y-4"><Campo rotulo="Envio da nota"><Area name="modelo_nota" rows={8} required defaultValue={x.modelo_nota} /></Campo><Campo rotulo="Lembrete antes do vencimento"><Area name="modelo_lembrete" rows={7} required defaultValue={x.modelo_lembrete} /></Campo><Campo rotulo="Cobrança de atraso"><Area name="modelo_cobranca" rows={7} required defaultValue={x.modelo_cobranca} /></Campo></div>
      </div>
    </Formulario>
  );
}

const FormularioPessoa = ({ p }: { p?: Profissional }) => (
  <Formulario acao={salvarProfissional}>{p && <input type="hidden" name="id" value={p.id} />}
    <div className="grid gap-4 sm:grid-cols-6">
      <Campo rotulo="Sigla" className="sm:col-span-1"><Texto name="sigla" required maxLength={6} defaultValue={p?.sigla} /></Campo><Campo rotulo="Nome" className="sm:col-span-3"><Texto name="nome" required defaultValue={p?.nome} /></Campo><Campo rotulo="Função" className="sm:col-span-2"><Selecao name="tipo" opcoes={TIPOS_PROFISSIONAL} defaultValue={p?.tipo ?? "advogado"} /></Campo>
      <Campo rotulo="Salário ou pró-labore" className="sm:col-span-2"><Moeda name="salario" defaultValue={p?.salario ? decimal(p.salario) : ""} /></Campo><Campo rotulo="INSS descontado" className="sm:col-span-2"><Moeda name="inss" defaultValue={p?.inss ? decimal(p.inss) : ""} /></Campo><Campo rotulo="Tarifa bancária" className="sm:col-span-2"><Moeda name="tarifa" defaultValue={p?.tarifa ? decimal(p.tarifa) : ""} /></Campo>
      <Campo rotulo="Salário pago pelo parceiro (%)" className="sm:col-span-2"><Moeda name="percentual_parceiro" defaultValue={p?.percentual_parceiro ? pc(p.percentual_parceiro) : ""} /></Campo><Campo rotulo="Conta conjunta" className="sm:col-span-2" dica="Mesmo nome em duas pessoas soma as comissões num pagamento só."><Texto name="grupo_pagamento" defaultValue={p?.grupo_pagamento ?? ""} /></Campo><Campo rotulo="Parcelas da comissão" className="sm:col-span-2"><Texto name="parcelas_pagamento" type="number" min={1} max={12} defaultValue={p?.parcelas_pagamento ?? 1} /></Campo>
      <Campo rotulo="Chave Pix" className="sm:col-span-4"><Texto name="chave_pix" defaultValue={p?.chave_pix ?? ""} /></Campo><Campo rotulo="Ordem na lista" className="sm:col-span-2"><Texto name="ordem" type="number" min={0} defaultValue={p?.ordem ?? 100} /></Campo>
    </div>
    <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
      <Marcar name="recebe_comissao" rotulo="Recebe comissão" defaultChecked={p?.recebe_comissao ?? true} /><Marcar name="salario_no_fechamento" rotulo="Salário entra no fechamento" dica="Desmarque se o salário já é uma despesa fixa." defaultChecked={p?.salario_no_fechamento ?? true} />
      <Marcar name="aplica_reserva" rotulo="Desconta a reserva de caixa" defaultChecked={p?.aplica_reserva ?? true} /><Marcar name="aplica_fator" rotulo="Percentual varia com o fator do mês" dica="Desmarque para percentual fixo." defaultChecked={p?.aplica_fator ?? true} /><Marcar name="ativo" rotulo="Ativo" defaultChecked={p?.ativo ?? true} />
    </div>
  </Formulario>
);
async function Equipe() {
  const lista = await equipe();
  return (
    <Cartao titulo="Equipe" semMargem acoes={<Dialogo botao="Nova pessoa" titulo="Nova pessoa" pequeno largo><FormularioPessoa /></Dialogo>}>{lista.length ? (
      <table className="tabela"><thead><tr><th>Sigla</th><th>Nome</th><th>Função</th><th>Regras próprias</th><th className="num">Salário</th><th /></tr></thead><tbody>{lista.map((p) => <tr key={p.id}><td className="font-semibold">{p.sigla}</td><td>{p.nome} {!p.ativo && <Etiqueta>Inativo</Etiqueta>}</td><td className="text-texto">{TIPOS_PROFISSIONAL[p.tipo as "socio"]}</td><td className="text-[13px] text-texto">{[!p.recebe_comissao && "sem comissão", !p.aplica_fator && "percentual fixo", !p.aplica_reserva && "sem reserva", p.grupo_pagamento && `conta conjunta “${p.grupo_pagamento}” em ${p.parcelas_pagamento}x`, p.percentual_parceiro > 0 && `parceiro paga ${porcento(p.percentual_parceiro)}`].filter(Boolean).join(", ") || "Padrão"}</td><td className="num">{p.salario ? reais(p.salario) : "—"}</td><td className="num"><Dialogo botao="Editar" titulo={`Editar ${p.nome}`} pequeno estilo="discreto" largo><FormularioPessoa p={p} /></Dialogo></td></tr>)}</tbody></table>
    ) : <Vazio>Cadastre os sócios, advogados e funcionários com a sigla usada na distribuição.</Vazio>}</Cartao>
  );
}
async function Caixinhas() {
  const [cx, eq, cotas] = await Promise.all([caixinhas(), equipe(), banco().then((db) => db.from("caixinha_cotas").select("*").order("vigencia", { ascending: false })).then((r) => linhas<Cota>(r))]);
  const nome = (id: string) => eq.find((p) => p.id === id)?.nome ?? "?";
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">{cx.map((c) => { const atuais = cotasDoMes(cotas, c.id, mesAtual()); const datas = [...new Set(cotas.filter((k) => k.caixinha_id === c.id).map((k) => k.vigencia))]; return (
      <Cartao key={c.id} titulo={`${c.nome} (${c.sigla})`} acoes={<Dialogo botao="Mudar cotas" titulo={`Cotas de ${c.nome}`} pequeno><Formulario acao={salvarCotas}><input type="hidden" name="caixinha_id" value={c.id} />
        <Campo rotulo="A partir de" dica="Meses anteriores continuam com a divisão antiga."><Texto type="month" name="vigencia" required defaultValue={atuais.length ? mesAtual().slice(0, 7) : "2020-01"} /></Campo>
        <div className="mt-4 space-y-2">{eq.filter((p) => p.ativo && p.recebe_comissao).map((p) => { const k = atuais.find((x) => x.profissional_id === p.id); return <label key={p.id} className="flex items-center justify-between gap-3 text-sm"><span>{p.nome}</span><span className="flex items-center gap-2"><Moeda name={`cota_${p.id}`} placeholder="0" className="w-24 text-right" defaultValue={k ? pc(k.percentual) : ""} />%</span></label>; })}</div>
      </Formulario></Dialogo>}>
        {datas.length ? datas.map((d) => <div key={d} className="mb-3 text-sm last:mb-0"><p className="text-apagado">{d <= "2020-01-01" ? "Desde o início" : `Desde ${nomeMes(d).toLowerCase()}`}{atuais[0]?.vigencia === d && <> <Etiqueta tom="ok">Em vigor</Etiqueta></>}</p><p>{cotas.filter((k) => k.caixinha_id === c.id && k.vigencia === d).map((k) => `${nome(k.profissional_id)} ${porcento(k.percentual)}`).join(" · ")}</p></div>) : <p className="text-sm text-texto">Sem cotas definidas. Defina quem divide este dinheiro.</p>}
      </Cartao>); })}</div>
  );
}
type Regra = { id: string; vigencia: string; imposto: number; reserva_caixa: number; teto_distribuicao: number; rateio_parceiro: number; fator_automatico: boolean; fator_inclui_parceiro: boolean; observacao: string | null };
async function Regras() {
  const lista = linhas<Regra>(await (await banco()).from("parametros").select("*").order("vigencia", { ascending: false }));
  const x = lista.find((p) => p.vigencia <= mesAtual()) ?? lista[0];
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1fr_1fr]">
      <Cartao titulo="Regra de cálculo"><Formulario acao={salvarParametros} enviar="Salvar regra">
        <div className="grid gap-4 sm:grid-cols-2"><Campo rotulo="Vale a partir de"><Texto type="month" name="vigencia" required defaultValue={mesAtual().slice(0, 7)} /></Campo><Campo rotulo="Imposto (%)"><Moeda name="imposto" required defaultValue={pc(x.imposto)} /></Campo><Campo rotulo="Reserva de caixa (%)"><Moeda name="reserva_caixa" required defaultValue={pc(x.reserva_caixa)} /></Campo><Campo rotulo="Parte da receita para a equipe (%)"><Moeda name="teto_distribuicao" required defaultValue={pc(x.teto_distribuicao)} /></Campo><Campo rotulo="Parte do parceiro nas despesas (%)"><Moeda name="rateio_parceiro" required defaultValue={pc(x.rateio_parceiro)} /></Campo></div>
        <div className="mt-4 space-y-2.5"><Marcar name="fator_automatico" rotulo="Reduzir os percentuais quando a sobra não cobre a distribuição" dica="É a “regra de três” do mês. Desligada, todos recebem o percentual cheio." defaultChecked={x.fator_automatico} /><Marcar name="fator_inclui_parceiro" rotulo="Contar também a parte do parceiro como despesa nesse cálculo" dica="Deixa o fator menor. Só marque se o reembolso não for considerado." defaultChecked={x.fator_inclui_parceiro} /></div>
        <Campo rotulo="Observação" className="mt-4"><Texto name="observacao" /></Campo>
      </Formulario></Cartao>
      <Cartao titulo="Regras já usadas"><ul className="space-y-3 text-sm">{lista.map((p) => <li key={p.id}><p className="font-medium">{p.vigencia <= "2020-01-01" ? "Desde o início" : `Desde ${nomeMes(p.vigencia).toLowerCase()}`} {p.id === x.id && <Etiqueta tom="ok">Em vigor</Etiqueta>}</p><p className="text-texto">Imposto {porcento(p.imposto)}, reserva {porcento(p.reserva_caixa)}, equipe {porcento(p.teto_distribuicao)}, parceiro {porcento(p.rateio_parceiro)}. Fator {p.fator_automatico ? "automático" : "desligado"}{p.fator_inclui_parceiro && ", contando a parte do parceiro"}.</p>{p.observacao && <p className="text-apagado">{p.observacao}</p>}</li>)}</ul></Cartao>
    </div>
  );
}
const FormularioConta = ({ x }: { x?: Conta }) => (
  <Formulario acao={salvarConta}>{x && <input type="hidden" name="id" value={x.id} />}
    <div className="grid gap-4 sm:grid-cols-2"><Campo rotulo="Nome"><Texto name="nome" required defaultValue={x?.nome} /></Campo><Campo rotulo="Uso"><Selecao name="tipo" opcoes={TIPOS_CONTA} defaultValue={x?.tipo} /></Campo><Campo rotulo="Banco"><Texto name="banco" defaultValue={x?.banco ?? ""} /></Campo><div className="grid grid-cols-2 gap-3"><Campo rotulo="Agência"><Texto name="agencia" defaultValue={x?.agencia ?? ""} /></Campo><Campo rotulo="Conta"><Texto name="numero" defaultValue={x?.numero ?? ""} /></Campo></div>
      <Campo rotulo="Saldo inicial" dica="O saldo no começo do dia informado ao lado."><Moeda name="saldo_inicial" defaultValue={x ? decimal(Math.abs(x.saldo_inicial)) : ""} /></Campo><Campo rotulo="Data do saldo"><Texto name="data_saldo" type="date" required defaultValue={x?.data_saldo ?? hoje()} /></Campo><Campo rotulo="Ordem"><Texto name="ordem" type="number" min={0} defaultValue={x?.ordem ?? 1} /></Campo>
      <div className="space-y-2 self-end"><Marcar name="saldo_negativo" rotulo="O saldo inicial é negativo" defaultChecked={!!x && x.saldo_inicial < 0} /><Marcar name="ativo" rotulo="Conta em uso" defaultChecked={x?.ativo ?? true} /></div></div>
  </Formulario>
);
async function Contas() {
  const lista = await contas();
  return <Cartao titulo="Contas" semMargem acoes={<Dialogo botao="Nova conta" titulo="Nova conta" pequeno><FormularioConta /></Dialogo>}>{lista.length ? <table className="tabela"><thead><tr><th>Conta</th><th>Uso</th><th>Banco</th><th className="num">Saldo atual</th><th /></tr></thead><tbody>{lista.map((x) => <tr key={x.id}><td className="font-medium">{x.nome} {!x.ativo && <Etiqueta>Inativa</Etiqueta>}</td><td>{TIPOS_CONTA[x.tipo]}</td><td className="text-texto">{[x.banco, x.agencia, x.numero].filter(Boolean).join(" · ") || "—"}</td><td className="num">{reais(x.saldo)}</td><td className="num"><Dialogo botao="Editar" titulo="Editar conta" pequeno estilo="discreto"><FormularioConta x={x} /></Dialogo></td></tr>)}</tbody></table> : <Vazio>Cadastre a conta principal, a conta de custas e o caixa em dinheiro.</Vazio>}</Cartao>;
}
const FormularioCategoria = ({ x }: { x?: Categoria }) => <Formulario acao={salvarCategoria}>{x && <input type="hidden" name="id" value={x.id} />}<div className="grid gap-4 sm:grid-cols-2"><Campo rotulo="Nome" className="sm:col-span-2"><Texto name="nome" required defaultValue={x?.nome} /></Campo><Campo rotulo="Grupo"><Selecao name="grupo" opcoes={GRUPOS} defaultValue={x?.grupo} /></Campo><Campo rotulo="Parte do parceiro (%)" dica="Sugerida ao lançar. Dá para mudar em cada despesa."><Moeda name="percentual_parceiro" defaultValue={x?.percentual_parceiro ? pc(x.percentual_parceiro) : ""} /></Campo></div><div className="mt-4"><Marcar name="ativo" rotulo="Em uso" defaultChecked={x?.ativo ?? true} /></div></Formulario>;
async function Categorias() {
  const lista = await categorias();
  return <Cartao titulo="Categorias de despesa" semMargem acoes={<Dialogo botao="Nova categoria" titulo="Nova categoria" pequeno><FormularioCategoria /></Dialogo>}><table className="tabela"><thead><tr><th>Categoria</th><th className="num">Parte do parceiro</th><th /></tr></thead>{(Object.keys(GRUPOS) as Grupo[]).map((g) => <tbody key={g}><tr><td colSpan={3} className="bg-fundo text-[13px] font-medium">{GRUPOS[g]}</td></tr>{lista.filter((x) => x.grupo === g).map((x) => <tr key={x.id}><td>{x.nome} {!x.ativo && <Etiqueta>Fora de uso</Etiqueta>}</td><td className="num">{x.percentual_parceiro ? porcento(x.percentual_parceiro) : "—"}</td><td className="num"><Dialogo botao="Editar" titulo="Editar categoria" pequeno estilo="discreto"><FormularioCategoria x={x} /></Dialogo></td></tr>)}</tbody>)}</table></Cartao>;
}
type Modelo = { id: string; titulo: string; descricao: string | null; dia: number; ativo: boolean };
const FormularioModelo = ({ x }: { x?: Modelo }) => <Formulario acao={salvarTarefaModelo}>{x && <input type="hidden" name="id" value={x.id} />}<div className="grid gap-4 sm:grid-cols-4"><Campo rotulo="Tarefa" className="sm:col-span-3"><Texto name="titulo" required defaultValue={x?.titulo} /></Campo><Campo rotulo="Todo dia"><Texto name="dia" type="number" min={1} max={31} required defaultValue={x?.dia ?? 1} /></Campo><Campo rotulo="Detalhes" className="sm:col-span-4"><Area name="descricao" defaultValue={x?.descricao ?? ""} /></Campo></div><div className="mt-4"><Marcar name="ativo" rotulo="Criar todo mês" defaultChecked={x?.ativo ?? true} /></div></Formulario>;
async function Rotina() {
  const lista = linhas<Modelo>(await (await banco()).from("tarefas_modelo").select("*").order("dia"));
  return <Cartao titulo="Tarefas que voltam todo mês" semMargem acoes={<Dialogo botao="Nova tarefa mensal" titulo="Nova tarefa mensal" pequeno><FormularioModelo /></Dialogo>}><table className="tabela"><thead><tr><th>Dia</th><th>Tarefa</th><th /></tr></thead><tbody>{lista.map((x) => <tr key={x.id}><td className="tabular-nums">{x.dia}</td><td><span className="font-medium">{x.titulo}</span> {!x.ativo && <Etiqueta>Parada</Etiqueta>}{x.descricao && <span className="block text-xs text-apagado">{x.descricao}</span>}</td><td className="num"><Dialogo botao="Editar" titulo="Editar tarefa mensal" pequeno estilo="discreto"><FormularioModelo x={x} /></Dialogo></td></tr>)}</tbody></table></Cartao>;
}
async function Usuarios({ eu }: { eu: Usuario }) {
  const lista = linhas<Usuario>(await (await banco()).from("perfis").select("*").order("nome"));
  return (
    <Cartao titulo="Quem acessa o sistema" semMargem acoes={<Dialogo botao="Novo usuário" titulo="Novo usuário" pequeno><Formulario acao={criarUsuario} enviar="Criar usuário"><div className="grid gap-4 sm:grid-cols-2"><Campo rotulo="Nome"><Texto name="nome" required /></Campo><Campo rotulo="E-mail"><Texto name="email" type="email" required /></Campo><Campo rotulo="Acesso"><Selecao name="papel" opcoes={PAPEIS} defaultValue="auxiliar" /></Campo><Campo rotulo="Senha inicial" dica="Pelo menos 10 caracteres."><Texto name="senha" type="password" required minLength={10} autoComplete="new-password" /></Campo></div></Formulario></Dialogo>}>
      <table className="tabela"><thead><tr><th>Nome</th><th>E-mail</th><th>Acesso</th><th /></tr></thead><tbody>{lista.map((x) => <tr key={x.id}><td className="font-medium">{x.nome} {x.id === eu.id && <Etiqueta tom="marca">Você</Etiqueta>} {!x.ativo && <Etiqueta>Bloqueado</Etiqueta>}</td><td className="text-texto">{x.email}</td><td>{PAPEIS[x.papel]}</td><td className="num"><Dialogo botao="Editar" titulo={`Editar ${x.nome}`} pequeno estilo="discreto"><Formulario acao={alterarUsuario}><input type="hidden" name="id" value={x.id} /><div className="grid gap-4 sm:grid-cols-2"><Campo rotulo="Nome"><Texto name="nome" required defaultValue={x.nome} /></Campo><Campo rotulo="Acesso"><Selecao name="papel" opcoes={PAPEIS} defaultValue={x.papel} /></Campo><Campo rotulo="Nova senha" className="sm:col-span-2" dica="Deixe em branco para não mudar."><Texto name="nova_senha" type="password" autoComplete="new-password" /></Campo></div><div className="mt-4"><Marcar name="ativo" rotulo="Pode entrar no sistema" defaultChecked={x.ativo} /></div></Formulario></Dialogo></td></tr>)}</tbody></table>
      <p className="px-4 py-3 text-sm text-texto">Administrador faz tudo. Auxiliar lança e consulta, mas não fecha o mês nem muda configurações. Somente leitura apenas consulta.</p>
    </Cartao>
  );
}
async function Historico() {
  const db = await banco();
  const [regs, pessoas] = await Promise.all([db.from("auditoria").select("*").order("id", { ascending: false }).limit(200).then((r) => linhas<Registro>(r)), db.from("perfis").select("id, nome").then((r) => linhas<{ id: string; nome: string }>(r))]);
  const verbo: Record<string, string> = { insert: "incluiu", update: "alterou", delete: "excluiu" };
  return <Cartao titulo="Últimas 200 alterações" semMargem>{regs.length ? <table className="tabela"><thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Detalhe</th></tr></thead><tbody>{regs.map((r) => <tr key={r.id}><td className="whitespace-nowrap tabular-nums">{dataHora(r.em)}</td><td>{pessoas.find((p) => p.id === r.usuario)?.nome ?? "Sistema"}</td><td className="whitespace-nowrap">{verbo[r.acao]} {TABELAS[r.tabela]?.toLowerCase() ?? r.tabela}</td><td className="text-[13px] text-texto">{mudancas(r)}</td></tr>)}</tbody></table> : <Vazio>Nenhuma alteração registrada.</Vazio>}</Cartao>;
}
