import type { Area, Grupo } from "./rotulos";
import type { Cota, Fatia, Profissional as ProfissionalCalculo } from "./calculo";

export type Profissional = ProfissionalCalculo & { chave_pix: string | null; email: string | null; telefone: string | null };
export type Caixinha = { id: string; sigla: string; nome: string; ativo: boolean };
export type { Cota };
export type Cliente = {
  id: string; nome: string; tipo: "pf" | "pj" | "publico"; documento: string | null; area: Area; contato: string | null; email: string | null; whatsapp: string | null; telefone: string | null;
  cep: string | null; endereco: string | null; cidade: string | null; uf: string | null; nota_antecipada: boolean; exige_boleto: boolean; exige_relatorio: boolean; exige_cnd: boolean;
  canal: "whatsapp" | "email" | "ambos"; observacoes: string | null; ativo: boolean;
};
export type Repasse = { id?: string; favorecido: string; tipo: "percentual" | "fixo"; percentual: number | null; valor: number | null; apos_imposto: boolean; abate_base: boolean; gera_pagamento: boolean };
export type Contrato = {
  id: string; cliente_id: string; titulo: string; processo: string | null; area: Area; classificacao: string; modalidade: "mensal" | "parcelado" | "avulso"; valor_parcela: number; valor_entrada: number;
  parcelas: number | null; dia_vencimento: number; inicio: string; fim: string | null; forma: string; emite_nota: boolean; status: "ativo" | "suspenso" | "encerrado"; observacoes: string | null;
  contrato_distribuicao: Fatia[]; contrato_repasses: Repasse[];
};
export type Titulo = {
  id: string; cliente_id: string; contrato_id: string | null; parcela: number | null; total_parcelas: number | null; referencia: string; vencimento: string; valor: number; valor_pago: number; saldo: number;
  cancelado: boolean; nota_id: string | null; nota_numero: string | null; enviado_em: string | null; observacao: string | null; cliente: string; cliente_tipo: string; whatsapp: string | null; email: string | null;
  contato: string | null; canal: string; nota_antecipada: boolean; exige_relatorio: boolean; exige_cnd: boolean; exige_boleto: boolean; contrato: string | null; area: Area | null; emite_nota: boolean | null; forma: string | null;
  situacao: "aberto" | "parcial" | "atrasado" | "pago" | "cancelado"; dias_atraso: number; ultima_cobranca: string | null;
};
export type Nota = {
  id: string; cliente_id: string; contrato_id: string | null; numero: string; emissao: string; valor: number; referencia: string | null; cancelada: boolean; arquivo: string | null; cliente: string; documento: string | null;
  recebido: number; recebida_em: string | null; situacao: "em_aberto" | "parcial" | "recebida" | "cancelada"; dias: number;
};
export type Recebimento = {
  id: string; cliente_id: string; contrato_id: string | null; titulo_id: string | null; conta_id: string; data: string; competencia: string; valor: number; area: Area; classificacao: string; forma: string;
  nota_id: string | null; recibo: boolean; conta_receita: boolean; importado: boolean; conta_comissao: boolean; observacao: string | null; clientes: { nome: string; documento: string | null }; notas: { numero: string } | null;
  recebimento_distribuicao: Fatia[]; recebimento_repasses: { favorecido: string; valor: number; abate_base: boolean }[];
};
export type Categoria = { id: string; nome: string; grupo: Grupo; percentual_parceiro: number; ativo: boolean };
export type Despesa = {
  id: string; descricao: string; fornecedor: string | null; categoria_id: string; valor: number; valor_parceiro: number; vencimento: string; pago_em: string | null; conta_id: string | null; forma: string | null;
  parcela: number | null; total_parcelas: number | null; recorrente_id: string | null; fechamento_id: string | null; recebimento_id: string | null; arquivo: string | null; observacao: string | null; competencia: string;
  categorias: { nome: string; grupo: Grupo };
};
export type Conta = { id: string; nome: string; tipo: "corrente" | "custas" | "caixa"; banco: string | null; agencia: string | null; numero: string | null; saldo_inicial: number; data_saldo: string; ordem: number; ativo: boolean; saldo: number; pendentes: number };
export type Movimento = {
  id: string; conta_id: string; data: string; valor: number; favorecido: string | null; descricao: string; categoria: string; extrato_linha_id: string | null; recebimento_id: string | null; despesa_id: string | null; custa_id: string | null; parceiro_id: string | null; transferencia_id: string | null;
};
export type Configuracao = {
  escritorio_nome: string; escritorio_cnpj: string | null; parceiro_nome: string; chave_pix: string | null; dados_bancarios: string | null; dia_pagamento: number; cobranca_automatica: boolean; lembrete_dias_antes: number; cobranca_dias_apos: number[];
  modelo_nota: string; modelo_lembrete: string; modelo_cobranca: string;
};
