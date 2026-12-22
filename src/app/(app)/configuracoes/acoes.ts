"use server";

import { Aviso, c, conferir, executar, ler, z, type Resultado } from "@/lib/acao";
import { lerValor } from "@/lib/formato";
import { GRUPOS, PAPEIS, TIPOS_PROFISSIONAL } from "@/lib/rotulos";
import { banco, bancoServico } from "@/lib/supabase/servidor";

export async function salvarEscritorio(_: Resultado, form: FormData) {
  return executar("admin", async (db) => {
    const d = ler(z.object({ escritorio_nome: c.texto("nome do escritório"), escritorio_cnpj: c.textoOpcional, parceiro_nome: c.texto("escritório parceiro"), chave_pix: c.textoOpcional, dia_pagamento: c.inteiro("dia do pagamento", 1, 28), cobranca_automatica: c.marcado, lembrete_dias_antes: c.inteiro("dias antes", 0, 30),
      cobranca_dias_apos: z.string().transform((t) => t.split(/[,\s]+/).filter(Boolean).map(Number)).pipe(z.array(z.number({ error: "Use números separados por vírgula nos dias de cobrança." }).int().min(1).max(365)).max(10)), modelo_nota: c.texto("mensagem da nota"), modelo_lembrete: c.texto("mensagem de lembrete"), modelo_cobranca: c.texto("mensagem de cobrança") }), form);
    conferir(await db.from("configuracoes").update(d).eq("id", 1));
    return "Dados salvos.";
  });
}
export async function salvarParametros(_: Resultado, form: FormData) {
  return executar("admin", async (db) => {
    const d = ler(z.object({ vigencia: c.mes, imposto: c.percentual("imposto"), reserva_caixa: c.percentual("reserva"), teto_distribuicao: c.percentual("parte da equipe"), rateio_parceiro: c.percentual("parte do parceiro"), fator_automatico: c.marcado, fator_inclui_parceiro: c.marcado, observacao: c.textoOpcional }), form);
    const { count } = await db.from("fechamentos").select("id", { count: "exact", head: true }).gte("competencia", d.vigencia);
    if (count) throw new Aviso("Já há mês fechado a partir desta data. Escolha um mês posterior ao último fechado.");
    conferir(await db.from("parametros").upsert(d, { onConflict: "vigencia" }));
    return "Regra salva. Meses anteriores continuam com a regra antiga.";
  });
}
export async function salvarProfissional(_: Resultado, form: FormData) {
  return executar("admin", async (db) => {
    const { id, ...d } = ler(z.object({ id: c.idOpcional, sigla: c.texto("sigla").transform((s) => s.toUpperCase()), nome: c.texto("nome"), tipo: c.opcao(TIPOS_PROFISSIONAL, "função"), recebe_comissao: c.marcado, aplica_reserva: c.marcado, aplica_fator: c.marcado, salario_no_fechamento: c.marcado, ativo: c.marcado,
      salario: c.valorOpcional("salário"), inss: c.valorOpcional("INSS"), tarifa: c.valorOpcional("tarifa"), percentual_parceiro: c.percentual("parte do parceiro"), grupo_pagamento: c.textoOpcional, parcelas_pagamento: c.inteiro("parcelas", 1, 12), chave_pix: c.textoOpcional, ordem: c.inteiro("ordem", 0, 999) }), form);
    if (d.inss + d.tarifa > d.salario && d.salario > 0) throw new Aviso("INSS e tarifa não podem passar do salário.");
    conferir(id ? await db.from("profissionais").update(d).eq("id", id) : await db.from("profissionais").insert(d));
    return "Pessoa salva.";
  });
}
export async function salvarCotas(_: Resultado, form: FormData) {
  return executar("admin", async (db) => {
    const { caixinha_id, vigencia } = ler(z.object({ caixinha_id: c.id("caixinha"), vigencia: c.mes }), form);
    const cotas = [...form.entries()].filter(([k, v]) => k.startsWith("cota_") && String(v).trim()).map(([k, v]) => ({ caixinha_id, vigencia, profissional_id: k.slice(5), percentual: Math.round(lerValor(String(v)) * 1000) / 1e5 })).filter((x) => x.percentual !== 0);
    if (cotas.some((x) => !(x.percentual > 0 && x.percentual <= 1))) throw new Aviso("Informe percentuais entre 0 e 100.");
    if (Math.abs(cotas.reduce((t, x) => t + x.percentual, 0) - 1) > 1e-6) throw new Aviso(`As cotas somam ${(cotas.reduce((t, x) => t + x.percentual, 0) * 100).toLocaleString("pt-BR")}%. Precisam somar 100%.`);
    const { count } = await db.from("fechamentos").select("id", { count: "exact", head: true }).gte("competencia", vigencia);
    if (count) throw new Aviso("Já há mês fechado a partir desta data. Escolha um mês posterior.");
    conferir(await db.from("caixinha_cotas").upsert(cotas, { onConflict: "caixinha_id,profissional_id,vigencia" }));
    conferir(await db.from("caixinha_cotas").delete().eq("caixinha_id", caixinha_id).eq("vigencia", vigencia).not("profissional_id", "in", `(${cotas.map((x) => x.profissional_id).join(",")})`));
    return "Cotas salvas.";
  });
}
export async function salvarConta(_: Resultado, form: FormData) {
  return executar("admin", async (db) => {
    const { id, saldo_negativo, ...d } = ler(z.object({ id: c.idOpcional, nome: c.texto("nome"), tipo: z.enum(["corrente", "custas", "caixa"]), banco: c.textoOpcional, agencia: c.textoOpcional, numero: c.textoOpcional, saldo_inicial: c.valorOpcional("saldo inicial"), saldo_negativo: c.marcado, data_saldo: c.data("data do saldo"), ordem: c.inteiro("ordem", 0, 99), ativo: c.marcado }), form);
    if (saldo_negativo) d.saldo_inicial = -d.saldo_inicial;
    conferir(id ? await db.from("contas").update(d).eq("id", id) : await db.from("contas").insert(d));
    return "Conta salva.";
  });
}
export async function salvarCategoria(_: Resultado, form: FormData) {
  return executar("admin", async (db) => {
    const { id, ...d } = ler(z.object({ id: c.idOpcional, nome: c.texto("nome"), grupo: c.opcao(GRUPOS, "grupo"), percentual_parceiro: c.percentual("parte do parceiro"), ativo: c.marcado }), form);
    if (id) {
      const atual = conferir(await db.from("categorias").select("nome, grupo").eq("id", id).single())!;
      const fixas = ["Comissões", "Pró-labore", "Salário de advogado", "Salário de funcionário", "Bolsa estágio"];
      if (fixas.includes(atual.nome) && (atual.nome !== d.nome || atual.grupo !== d.grupo)) throw new Aviso("O fechamento usa esta categoria. O nome e o grupo não podem mudar.");
    }
    conferir(id ? await db.from("categorias").update(d).eq("id", id) : await db.from("categorias").insert(d));
    return "Categoria salva.";
  });
}
export async function salvarTarefaModelo(_: Resultado, form: FormData) {
  return executar("admin", async (db) => {
    const { id, ...d } = ler(z.object({ id: c.idOpcional, titulo: c.texto("tarefa"), descricao: c.textoOpcional, dia: c.inteiro("dia", 1, 31), ativo: c.marcado }), form);
    conferir(id ? await db.from("tarefas_modelo").update(d).eq("id", id) : await db.from("tarefas_modelo").insert(d));
    return "Tarefa mensal salva.";
  });
}

// --------------------------------------------------------------- usuários
const senha = z.string().min(10, "A senha precisa ter pelo menos 10 caracteres.").max(72);
export async function criarUsuario(_: Resultado, form: FormData) {
  return executar("admin", async (db) => {
    const d = ler(z.object({ nome: c.texto("nome"), email: z.email("E-mail inválido.").transform((e) => e.toLowerCase()), papel: c.opcao(PAPEIS, "acesso"), senha }), form);
    const { data, error } = await bancoServico().auth.admin.createUser({ email: d.email, password: d.senha, email_confirm: true });
    if (error) throw new Aviso(error.code === "email_exists" ? "Já existe um usuário com este e-mail." : error.code === "weak_password" ? "Senha fraca. Misture letras, números e símbolos." : "Não foi possível criar o usuário.");
    const r = await db.from("perfis").insert({ id: data.user.id, nome: d.nome, email: d.email, papel: d.papel });
    if (r.error) { await bancoServico().auth.admin.deleteUser(data.user.id); conferir(r); }
    return "Usuário criado. Passe a senha pessoalmente e peça para trocar no primeiro acesso.";
  });
}
export async function alterarUsuario(_: Resultado, form: FormData) {
  return executar("admin", async (db, u) => {
    const { id, nova_senha, ...d } = ler(z.object({ id: c.id("usuário"), nome: c.texto("nome"), papel: c.opcao(PAPEIS, "acesso"), ativo: c.marcado, nova_senha: z.preprocess((v) => v || null, senha.nullable()) }), form);
    if (id === u.id && (!d.ativo || d.papel !== "admin")) throw new Aviso("Você não pode tirar o seu próprio acesso de administrador.");
    conferir(await db.from("perfis").update(d).eq("id", id).select("id").single());
    // Bloqueia ou libera também o login, derrubando sessões abertas.
    const { error } = await bancoServico().auth.admin.updateUserById(id, { ban_duration: d.ativo ? "none" : "876000h", ...(nova_senha ? { password: nova_senha } : {}) });
    if (error) throw new Aviso("O perfil foi salvo, mas a senha não mudou. Tente outra senha.");
    return "Usuário atualizado.";
  });
}
export async function trocarMinhaSenha(_: Resultado, form: FormData) {
  return executar("ler", async (_db, u) => {
    const d = ler(z.object({ atual: c.texto("senha atual"), nova: senha, repetir: z.string() }), form);
    if (d.nova !== d.repetir) throw new Aviso("As senhas novas não são iguais.");
    const db = await banco();
    if ((await db.auth.signInWithPassword({ email: u.email, password: d.atual })).error) throw new Aviso("A senha atual não confere.");
    const { error } = await db.auth.updateUser({ password: d.nova });
    if (error) throw new Aviso("Não foi possível trocar. Escolha uma senha diferente da atual.");
    return "Senha trocada.";
  });
}
