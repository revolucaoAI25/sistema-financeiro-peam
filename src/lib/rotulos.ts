export const AREAS = { privado: "Privado", publico: "Público", eleitoral: "Eleitoral", consultas: "Diligências e consultas", parcerias: "Parcerias" } as const;
export type Area = keyof typeof AREAS;
export const CLASSIFICACOES = { honorarios: "Honorários", exito: "Honorários de êxito", sucumbencia: "Sucumbência", consulta: "Consulta", indicacao: "Indicação" } as const;
export const FORMAS = { pix: "Pix", boleto: "Boleto", deposito: "Depósito", ted: "TED", deposito_judicial: "Depósito judicial", cartao: "Cartão", dinheiro: "Dinheiro", outro: "Outro" } as const;
export const MODALIDADES = { mensal: "Mensal recorrente", parcelado: "Valor fechado em parcelas", avulso: "Avulso, êxito ou sucumbência" } as const;
export const TIPOS_CLIENTE = { pf: "Pessoa física", pj: "Empresa", publico: "Órgão público" } as const;
export const GRUPOS = {
  eventuais: "Despesas eventuais",
  salarios: "Salários",
  distribuicao: "Distribuição de lucros",
  encargos: "Encargos",
  prestadores: "Prestadores de serviço",
  manutencao: "Despesas e manutenção",
  caixa_interno: "Caixa interno",
  repasses: "Repasses a terceiros",
} as const;
export type Grupo = keyof typeof GRUPOS;
export const TIPOS_DOCUMENTO = { contrato: "Contrato", proposta: "Proposta", nota: "Nota fiscal", boleto: "Boleto", comprovante: "Comprovante", relatorio: "Relatório de serviços", certidao: "Certidão (CND)", outro: "Outro" } as const;
export const TIPOS_CUSTA = { adiantamento: "Adiantamento do cliente", reembolso: "Reembolso do cliente", despesa: "Despesa paga pelo cliente", repasse: "Repasse ao cliente" } as const;
export const PAPEIS = { admin: "Administrador", auxiliar: "Auxiliar", leitura: "Somente leitura" } as const;
export const TIPOS_PROFISSIONAL = { socio: "Sócio", advogado: "Advogado", funcionario: "Funcionário", estagiario: "Estagiário" } as const;
export const CANAIS = { whatsapp: "WhatsApp", email: "E-mail", ambos: "WhatsApp e e-mail" } as const;
