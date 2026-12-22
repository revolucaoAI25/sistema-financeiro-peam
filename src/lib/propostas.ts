import { centavos, digitos, semAcento } from "./formato";
import { sugerir, type LinhaBanco, type Lancamento } from "./conciliacao";

/**
 * Lê uma linha do banco e diz o que ela provavelmente é: pagamento de um cliente, conta que venceu,
 * despesa que se repete, tarifa. Nada é gravado aqui: a pessoa confere e confirma.
 *   "certa"    já vem marcada para confirmar
 *   "provavel" aparece como sugestão, desmarcada
 */
export type Proposta = { confianca: "certa" | "provavel"; texto: string; motivo: string } & (
  | { tipo: "lancado"; movimentos: string[] }
  | { tipo: "receber"; cliente_id: string; contrato_id: string | null; titulo_id: string | null }
  | { tipo: "pagar"; despesas: string[] }
  | { tipo: "despesa"; descricao: string; fornecedor: string | null; categoria_id: string; parte_parceiro: number }
  | { tipo: "parceiro" }
  /** Aparece no espelho da conta e não entra nas despesas: é assim que o escritório trata as tarifas. */
  | { tipo: "movimento"; descricao: string; categoria: string }
);
export type Contexto = {
  movimentos: Lancamento[];
  clientes: { id: string; nome: string; documento: string | null }[];
  contratos: { id: string; cliente_id: string; titulo: string; valor_parcela: number }[];
  titulos: { id: string; cliente_id: string; contrato_id: string | null; referencia: string; vencimento: string; saldo: number }[];
  despesas: { id: string; descricao: string; fornecedor: string | null; valor: number; vencimento: string; valor_variavel?: boolean }[];
  /** Linhas já resolvidas: é daqui que o sistema aprende. As mais novas primeiro. */
  passado: { historico: string; cliente_id: string | null; despesa: { descricao: string; fornecedor: string | null; categoria_id: string; parte_parceiro: number } | null }[];
  parceiro: string;
};
/** Muda se a proposta mudar entre a tela e a confirmação; aí a linha é pulada em vez de gravar outra coisa. */
export const chaveProposta = (p: Proposta) => JSON.stringify(p.tipo === "lancado" ? p.movimentos : p.tipo === "receber" ? [p.cliente_id, p.contrato_id, p.titulo_id] : p.tipo === "pagar" ? p.despesas : p.tipo === "despesa" ? [p.categoria_id, p.descricao, p.parte_parceiro] : p.tipo);

const dias = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
const COMUNS = new Set("pix recebido enviado transferencia recebida enviada agendada agendamento pagamento pagto boleto cobranca registro com por para dos das ltda eireli epp sociedade advogados advocacia empreendimentos comercio servicos servico silva santos souza oliveira pereira lima costa ferreira rodrigues almeida alves gomes ribeiro carvalho maria jose joao ana paulo antonio carlos luiz marcos prefeitura municipal municipio pref camara associacao banco brasil deposito judicial resgate credito debito conta honorarios mensais janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro administrativo administradora administracao processo proc partido".split(" "));
const palavras = (t: string) => [...new Set(semAcento(t).split(/[^a-z]+/).filter((p) => p.length > 2))];
/** O histórico do banco sem data, hora e números: "Pix - Enviado - 02/10 16:36 FULANO" vira "pix enviado fulano". */
export const assinatura = (t: string) => palavras(t).join(" ");
export const documentosEm = (t: string) => (t.replace(/\d{2}\/\d{2}(\/\d{2,4})?/g, " ").match(/\d[\d./-]{9,17}\d/g) ?? []).map(digitos).filter((d) => d.length >= 11 && d.length <= 14).map((d) => d.replace(/^0+/, ""));

/** Quanto dois nomes se parecem, tolerando o corte que o banco faz no fim ("CARNEIRO DE SO"). */
function semelhanca(historico: string, nome: string) {
  const h = palavras(historico);
  let pontos = 0;
  for (const p of palavras(nome)) {
    const cortado = !h.includes(p);
    if (cortado && !(p.startsWith(h.at(-1) ?? "?") && h.at(-1)!.length > 2)) continue;
    pontos += COMUNS.has(p) || (cortado && h.at(-1)!.length < 5) ? 0.5 : p.length > 4 ? 2 : 1;
  }
  return pontos;
}
function maisParecido<T>(itens: T[], nome: (i: T) => string, historico: string, minimo = 2) {
  const notas = itens.map((i) => ({ i, n: semelhanca(historico, nome(i)) })).filter((x) => x.n >= minimo).sort((a, b) => b.n - a.n);
  return notas.length && (notas.length === 1 || notas[0].n > notas[1].n) ? notas[0].i : null;
}

/** `escolhidos`: a pessoa já disse de quem é a linha; falta achar o contrato e a parcela. */
export function propor(linhas: LinhaBanco[], c: Contexto, escolhidos: Map<string, string> = new Map()): Map<string, Proposta> {
  const saida = new Map<string, Proposta>();
  for (const [id, s] of sugerir(linhas.filter((l) => !escolhidos.has(l.id)), c.movimentos)) {
    const m = c.movimentos.filter((x) => s.movimentos.includes(x.id));
    saida.set(id, { tipo: "lancado", movimentos: s.movimentos, confianca: s.confianca, texto: m.map((x) => x.favorecido ?? x.descricao).filter((x, i, a) => a.indexOf(x) === i).join(", "), motivo: `Já lançado: ${m[0].descricao}` });
  }
  // Lançado à mão ou pela planilha com outra data: avisa, para ninguém lançar de novo.
  const casados = new Set([...saida.values()].flatMap((p) => (p.tipo === "lancado" ? p.movimentos : [])));
  for (const l of linhas.filter((x) => !saida.has(x.id) && !escolhidos.has(x.id) && Math.abs(x.valor) >= 20)) {
    const iguais = c.movimentos.filter((m) => !casados.has(m.id) && m.valor === l.valor && dias(m.data, l.data) <= 31);
    const m = maisParecido(iguais, (x) => `${x.favorecido ?? ""} ${x.descricao}`, l.historico, 1) ?? (iguais.length === 1 ? iguais[0] : null);
    if (!m) continue;
    casados.add(m.id);
    saida.set(l.id, { tipo: "lancado", movimentos: [m.id], confianca: "provavel", texto: m.favorecido ?? m.descricao, motivo: `Mesmo valor já lançado em ${m.data.slice(0, 10).split("-").reverse().join("/")}: ${m.descricao}` });
  }
  const usados = new Set<string>();
  const livres = <T extends { id: string }>(l: T[]) => l.filter((x) => !usados.has(x.id));
  const nomeDe = (id: string) => c.clientes.find((x) => x.id === id)?.nome ?? "";
  const porDoc = new Map(c.clientes.filter((x) => digitos(x.documento)).map((x) => [digitos(x.documento).replace(/^0+/, ""), x]));
  const restantes = linhas.filter((l) => !saida.has(l.id)).sort((a, b) => a.data.localeCompare(b.data));

  for (const l of restantes) {
    const sinal = assinatura(l.historico);
    const docs = documentosEm(l.historico);
    const antes = c.passado.find((p) => (docs.length ? documentosEm(p.historico).some((d) => docs.includes(d)) : assinatura(p.historico) === sinal));
    const temNome = palavras(l.historico).some((p) => !COMUNS.has(p));

    if (l.valor > 0) {
      const escolhido = c.clientes.find((x) => x.id === escolhidos.get(l.id));
      const documentado = docs.map((d) => porDoc.get(d)).find(Boolean);
      if (!escolhido && !documentado && semelhanca(l.historico, c.parceiro) >= 2) {
        saida.set(l.id, { tipo: "parceiro", confianca: "provavel", texto: `Reembolso de ${c.parceiro}`, motivo: "O nome no extrato é o do escritório parceiro" });
        continue;
      }
      const cliente = escolhido ?? documentado ?? (temNome && antes?.cliente_id ? c.clientes.find((x) => x.id === antes.cliente_id) : null) ?? maisParecido(c.clientes, (x) => x.nome, l.historico);
      if (cliente) {
        const dele = livres(c.titulos).filter((t) => t.cliente_id === cliente.id).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
        const igual = dele.find((t) => t.saldo === l.valor), perto = igual ?? (dele.length === 1 ? dele[0] : undefined);
        const contrato = perto?.contrato_id ?? (c.contratos.filter((k) => k.cliente_id === cliente.id).sort((a, b) => Number(b.valor_parcela === l.valor) - Number(a.valor_parcela === l.valor))[0]?.id ?? null);
        const base = documentado ? "Mesmo CPF ou CNPJ" : antes?.cliente_id === cliente.id ? "Este pagador já foi reconhecido antes" : "Nome parecido";
        saida.set(l.id, { tipo: "receber", cliente_id: cliente.id, contrato_id: contrato, titulo_id: perto?.id ?? null, confianca: igual && (documentado || antes?.cliente_id === cliente.id) ? "certa" : "provavel", texto: cliente.nome, motivo: igual ? `${base} e valor da parcela: ${igual.referencia}` : perto ? `${base}. O valor é diferente da parcela ${perto.referencia}` : `${base}. Sem parcela em aberto com este valor` });
        if (perto) usados.add(perto.id);
        continue;
      }
      // Boleto liquidado não traz o nome: vale o valor, se só uma parcela em aberto tiver esse valor.
      const doValor = livres(c.titulos).filter((t) => t.saldo === l.valor && dias(t.vencimento, l.data) <= 75);
      if (doValor.length) {
        const t = [...doValor].sort((a, b) => dias(a.vencimento, l.data) - dias(b.vencimento, l.data))[0];
        const clientes = new Set(doValor.map((x) => x.cliente_id)).size, boleto = /cobran|cbr|boleto/i.test(l.historico);
        const gemeas = restantes.filter((x) => x.valor === l.valor && !saida.has(x.id)).length;
        saida.set(l.id, { tipo: "receber", cliente_id: t.cliente_id, contrato_id: t.contrato_id, titulo_id: t.id, confianca: clientes === 1 && boleto && gemeas <= doValor.length ? "certa" : "provavel", texto: nomeDe(t.cliente_id), motivo: clientes === 1 ? `Único cliente com parcela em aberto deste valor: ${t.referencia}` : `${clientes} clientes têm parcela deste valor. Confira qual é` });
        usados.add(t.id);
      }
      continue;
    }

    const valor = centavos(-l.valor);
    if (/tarifa|\btar\b|\btar[ .]/i.test(l.historico)) {
      saida.set(l.id, { tipo: "movimento", descricao: "Tarifa bancária", categoria: "Taxas bancárias : Taxa de serviço", confianca: "certa", texto: "Tarifa bancária", motivo: "Fica no espelho da conta e não entra nas despesas do mês" });
      continue;
    }
    const abertas = livres(c.despesas);
    const quem = (d: Contexto["despesas"][number]) => `${d.fornecedor ?? ""} ${d.descricao}`;
    // Conta do mês que vem não pode ser paga por engano com o extrato deste mês.
    const cabe = (d: Contexto["despesas"][number], atraso: number) => { const n = (Date.parse(l.data) - Date.parse(d.vencimento)) / 864e5; return n >= -10 && n <= atraso; };
    const iguais = abertas.filter((d) => d.valor === valor && cabe(d, 40));
    const parecida = maisParecido(iguais, quem, l.historico);
    const unica = iguais.length === 1 && dias(iguais[0].vencimento, l.data) <= 10 ? iguais[0] : null;
    let escolhidas = parecida ? [parecida] : unica ? [unica] : iguais.length ? [[...iguais].sort((a, b) => dias(a.vencimento, l.data) - dias(b.vencimento, l.data))[0]] : [];
    let certa = !!parecida || (!!unica && !temNome), motivo = parecida ? "Mesmo nome e mesmo valor" : unica ? "Única conta em aberto com este valor" : "Mesmo valor. Confira o nome";
    if (!escolhidas.length) {
      // Um Pix só para salário + comissão, ou a conta de luz que mudou de valor.
      const dela = abertas.filter((d) => semelhanca(l.historico, quem(d)) >= 2 && cabe(d, 25));
      const mesma = dela.filter((d) => d.fornecedor && d.fornecedor === dela[0].fornecedor);
      if (mesma.length > 1 && centavos(mesma.reduce((t, d) => t + d.valor, 0)) === valor) { escolhidas = mesma; certa = true; motivo = "A soma das contas desta pessoa dá este valor"; }
      else if (dela.length === 1 && Math.abs(dela[0].valor - valor) <= dela[0].valor * 0.35) { escolhidas = dela; certa = false; motivo = "Mesmo nome, valor diferente do previsto. O valor do banco passa a valer"; }
    }
    if (escolhidas.length) {
      escolhidas.forEach((d) => usados.add(d.id));
      saida.set(l.id, { tipo: "pagar", despesas: escolhidas.map((d) => d.id), confianca: certa ? "certa" : "provavel", texto: escolhidas.map((d) => d.descricao).join(" + "), motivo });
      continue;
    }
    if (antes?.despesa && temNome) saida.set(l.id, { tipo: "despesa", ...antes.despesa, confianca: "provavel", texto: antes.despesa.descricao, motivo: "Lançada assim da última vez" });
  }
  return saida;
}
export const formaDoHistorico = (h: string) => (/pix/i.test(h) ? "pix" : /cobran|cbr|boleto/i.test(h) ? "boleto" : /judicial/i.test(h) ? "deposito_judicial" : /ted/i.test(h) ? "ted" : /cielo|cart[aã]o/i.test(h) ? "cartao" : /dep/i.test(h) ? "deposito" : "ted") as "pix";
