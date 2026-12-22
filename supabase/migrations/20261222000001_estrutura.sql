-- =====================================================================
-- Sistema financeiro - estrutura
-- Regime de caixa: a receita pertence ao mês em que o dinheiro caiu.
-- =====================================================================

create or replace function hoje_br() returns date language sql stable as
$$ select (now() at time zone 'America/Sao_Paulo')::date $$;

create or replace function mes_de(d date) returns date language sql immutable as
$$ select make_date(extract(year from d)::int, extract(month from d)::int, 1) $$;

-- ---------------------------------------------------------------- acesso
create table perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  email text not null,
  papel text not null default 'auxiliar' check (papel in ('admin','auxiliar','leitura')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create or replace function papel_atual() returns text language sql stable security definer set search_path = public as
$$ select papel from perfis where id = auth.uid() and ativo $$;
create or replace function pode_ler() returns boolean language sql stable security definer set search_path = public as
$$ select papel_atual() is not null $$;
create or replace function pode_lancar() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(papel_atual() in ('admin','auxiliar'), false) $$;
create or replace function eh_admin() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(papel_atual() = 'admin', false) $$;

-- --------------------------------------------------------- configurações
create table configuracoes (
  id int primary key default 1 check (id = 1),
  escritorio_nome text not null default 'Escritório',
  escritorio_cnpj text,
  parceiro_nome text not null default 'Escritório parceiro',
  chave_pix text,
  dados_bancarios text,
  dia_pagamento int not null default 10 check (dia_pagamento between 1 and 28),
  cobranca_automatica boolean not null default false,
  lembrete_dias_antes int not null default 3,
  cobranca_dias_apos int[] not null default '{3,10,20}',
  modelo_nota text not null default E'Olá, {contato}!\n\nSegue a nota fiscal {nota} referente a {referencia}, no valor de {valor}, com vencimento em {vencimento}.\n\nChave Pix: {pix}\n\nQualquer dúvida, estamos à disposição.\n{escritorio}',
  modelo_lembrete text not null default E'Olá, {contato}!\n\nPassando para lembrar que a parcela de {referencia}, no valor de {valor}, vence em {vencimento}.\n\nChave Pix: {pix}\n\n{escritorio}',
  modelo_cobranca text not null default E'Olá, {contato}!\n\nNão identificamos o pagamento de {referencia}, no valor de {valor}, vencido em {vencimento}. Se já foi pago, por favor nos envie o comprovante.\n\nChave Pix: {pix}\n\n{escritorio}'
);
insert into configuracoes (id) values (1);

-- Percentuais com vigência: mudar a regra não altera meses antigos.
create table parametros (
  id uuid primary key default gen_random_uuid(),
  vigencia date not null unique,
  imposto numeric(7,5) not null default 0.15 check (imposto between 0 and 1),
  reserva_caixa numeric(7,5) not null default 0.02 check (reserva_caixa between 0 and 1),
  teto_distribuicao numeric(7,5) not null default 0.50 check (teto_distribuicao > 0 and teto_distribuicao <= 1),
  rateio_parceiro numeric(7,5) not null default 0.40 check (rateio_parceiro between 0 and 1),
  fator_automatico boolean not null default true,
  fator_inclui_parceiro boolean not null default false,
  observacao text
);
comment on column parametros.teto_distribuicao is 'Parte da receita destinada à distribuição. O fator do mês compara a sobra com esta parte.';
insert into parametros (vigencia) values ('2020-01-01');

-- ------------------------------------------------------- equipe/caixinhas
create table profissionais (
  id uuid primary key default gen_random_uuid(),
  sigla text not null unique,
  nome text not null,
  tipo text not null default 'advogado' check (tipo in ('socio','advogado','funcionario','estagiario')),
  recebe_comissao boolean not null default true,
  aplica_reserva boolean not null default true,
  aplica_fator boolean not null default true,
  salario numeric(14,2) not null default 0,
  inss numeric(14,2) not null default 0,
  tarifa numeric(14,2) not null default 0,
  salario_no_fechamento boolean not null default true,
  percentual_parceiro numeric(7,5) not null default 0 check (percentual_parceiro between 0 and 1),
  grupo_pagamento text,
  parcelas_pagamento int not null default 1 check (parcelas_pagamento between 1 and 12),
  chave_pix text, email text, telefone text,
  ativo boolean not null default true,
  ordem int not null default 100,
  criado_em timestamptz not null default now()
);
comment on column profissionais.grupo_pagamento is 'Profissionais com o mesmo grupo recebem a comissão somada (conta conjunta).';

create table caixinhas (
  id uuid primary key default gen_random_uuid(),
  sigla text not null unique,
  nome text not null,
  ativo boolean not null default true
);
insert into caixinhas (sigla, nome) values ('CXP','Caixinha Público e Eleitoral'), ('CX','Caixinha Privado');

create table caixinha_cotas (
  id uuid primary key default gen_random_uuid(),
  caixinha_id uuid not null references caixinhas(id) on delete cascade,
  profissional_id uuid not null references profissionais(id),
  percentual numeric(7,5) not null check (percentual > 0 and percentual <= 1),
  vigencia date not null default '2020-01-01',
  unique (caixinha_id, profissional_id, vigencia)
);
comment on table caixinha_cotas is 'Vale, para cada caixinha, o conjunto de cotas da maior vigência <= mês.';

-- --------------------------------------------------- clientes e contratos
create table clientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null default 'pf' check (tipo in ('pf','pj','publico')),
  documento text,
  area text not null default 'privado' check (area in ('privado','publico','eleitoral','consultas','parcerias')),
  contato text, email text, whatsapp text, telefone text,
  cep text, endereco text, cidade text, uf text,
  nota_antecipada boolean not null default false,
  exige_boleto boolean not null default false,
  exige_relatorio boolean not null default false,
  exige_cnd boolean not null default false,
  canal text not null default 'whatsapp' check (canal in ('whatsapp','email','ambos')),
  observacoes text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index clientes_documento on clientes (regexp_replace(documento,'\D','','g')) where coalesce(regexp_replace(documento,'\D','','g'),'') <> '';
create index on clientes (nome);

create table contratos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete restrict,
  titulo text not null,
  processo text,
  area text not null check (area in ('privado','publico','eleitoral','consultas','parcerias')),
  classificacao text not null default 'honorarios' check (classificacao in ('honorarios','exito','sucumbencia','consulta','indicacao')),
  modalidade text not null default 'mensal' check (modalidade in ('mensal','parcelado','avulso')),
  valor_parcela numeric(14,2) not null default 0 check (valor_parcela >= 0),
  valor_entrada numeric(14,2) not null default 0 check (valor_entrada >= 0),
  parcelas int check (parcelas is null or parcelas > 0),
  dia_vencimento int not null default 10 check (dia_vencimento between 1 and 31),
  inicio date not null default current_date,
  fim date,
  forma text not null default 'boleto' check (forma in ('pix','boleto','deposito','ted','deposito_judicial','cartao','dinheiro','outro')),
  emite_nota boolean not null default true,
  status text not null default 'ativo' check (status in ('ativo','suspenso','encerrado')),
  observacoes text,
  criado_em timestamptz not null default now(),
  check (modalidade <> 'parcelado' or parcelas is not null)
);
create index on contratos (cliente_id);

create table contrato_distribuicao (
  id uuid primary key default gen_random_uuid(),
  contrato_id uuid not null references contratos(id) on delete cascade,
  profissional_id uuid references profissionais(id),
  caixinha_id uuid references caixinhas(id),
  percentual numeric(7,5) not null check (percentual > 0 and percentual <= 1),
  junto_salario boolean not null default false,
  check (num_nonnulls(profissional_id, caixinha_id) = 1)
);
create index on contrato_distribuicao (contrato_id);

create table contrato_repasses (
  id uuid primary key default gen_random_uuid(),
  contrato_id uuid not null references contratos(id) on delete cascade,
  favorecido text not null,
  tipo text not null default 'percentual' check (tipo in ('percentual','fixo')),
  percentual numeric(7,5) check (percentual between 0 and 1),
  valor numeric(14,2),
  apos_imposto boolean not null default true,
  abate_base boolean not null default true,
  gera_pagamento boolean not null default true,
  check ((tipo = 'percentual' and percentual is not null) or (tipo = 'fixo' and valor is not null))
);
create index on contrato_repasses (contrato_id);

-- ------------------------------------------------------------- bancos
create table contas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null default 'corrente' check (tipo in ('corrente','custas','caixa')),
  banco text, agencia text, numero text,
  saldo_inicial numeric(14,2) not null default 0,
  data_saldo date not null default current_date,
  ordem int not null default 1,
  ativo boolean not null default true
);

-- --------------------------------------------------- notas e cobranças
create table notas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id),
  contrato_id uuid references contratos(id) on delete set null,
  numero text not null,
  emissao date not null,
  valor numeric(14,2) not null check (valor > 0),
  referencia text,
  cancelada boolean not null default false,
  arquivo text,
  criado_em timestamptz not null default now()
);
create unique index notas_numero on notas (numero, (extract(year from emissao))) where not cancelada;
create index on notas (cliente_id);

create table titulos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id),
  contrato_id uuid references contratos(id) on delete cascade,
  parcela int, total_parcelas int,
  referencia text not null,
  vencimento date not null,
  valor numeric(14,2) not null check (valor > 0),
  valor_pago numeric(14,2) not null default 0,
  cancelado boolean not null default false,
  nota_id uuid references notas(id) on delete set null,
  boleto text,
  enviado_em timestamptz,
  observacao text,
  criado_em timestamptz not null default now(),
  unique (contrato_id, parcela)
);
create index on titulos (vencimento);
create index on titulos (cliente_id);

-- -------------------------------------------------------- recebimentos
create table recebimentos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id),
  contrato_id uuid references contratos(id) on delete restrict,
  titulo_id uuid references titulos(id) on delete restrict,
  conta_id uuid not null references contas(id),
  data date not null,
  competencia date not null,
  valor numeric(14,2) not null check (valor > 0),
  area text not null check (area in ('privado','publico','eleitoral','consultas','parcerias')),
  classificacao text not null check (classificacao in ('honorarios','exito','sucumbencia','consulta','indicacao')),
  forma text not null check (forma in ('pix','boleto','deposito','ted','deposito_judicial','cartao','dinheiro','outro')),
  nota_id uuid references notas(id) on delete set null,
  recibo boolean not null default false,
  conta_receita boolean not null default true,
  conta_comissao boolean not null default true,
  observacao text,
  importado boolean not null default false,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  check (competencia = mes_de(competencia))
);
comment on column recebimentos.conta_receita is 'Falso quando o valor já foi contabilizado na receita de outro mês.';
create index on recebimentos (competencia);
create index on recebimentos (cliente_id);

create table recebimento_distribuicao (
  id uuid primary key default gen_random_uuid(),
  recebimento_id uuid not null references recebimentos(id) on delete cascade,
  profissional_id uuid references profissionais(id),
  caixinha_id uuid references caixinhas(id),
  percentual numeric(7,5) not null check (percentual > 0 and percentual <= 1),
  junto_salario boolean not null default false,
  check (num_nonnulls(profissional_id, caixinha_id) = 1)
);
create index on recebimento_distribuicao (recebimento_id);

create table recebimento_repasses (
  id uuid primary key default gen_random_uuid(),
  recebimento_id uuid not null references recebimentos(id) on delete cascade,
  favorecido text not null,
  valor numeric(14,2) not null check (valor > 0),
  abate_base boolean not null default true
);
create index on recebimento_repasses (recebimento_id);

-- ----------------------------------------------------------- despesas
create table categorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  grupo text not null check (grupo in ('eventuais','salarios','distribuicao','encargos','prestadores','manutencao','caixa_interno','repasses')),
  percentual_parceiro numeric(7,5) not null default 0 check (percentual_parceiro between 0 and 1),
  ativo boolean not null default true
);
comment on column categorias.grupo is 'repasses = dinheiro de terceiros; não entra no resultado.';
insert into categorias (nome, grupo, percentual_parceiro) values
 ('Compras do mês','eventuais',0.4),('Compras e equipamentos','eventuais',0),('Motoboy e entregas','eventuais',0.4),('Gráfica e papelaria','eventuais',0.4),
 ('Eventos e confraternização','eventuais',0.4),('Cartão de crédito - tarifas','eventuais',0),('Outras eventuais','eventuais',0),
 ('Pró-labore','salarios',0),('Salário de advogado','salarios',0),('Salário de funcionário','salarios',0),('13º salário','salarios',0),('Férias','salarios',0),('Bolsa estágio','salarios',0),
 ('Comissões','distribuicao',0),
 ('FGTS','encargos',0),('INSS / GPS','encargos',0),('Simples Nacional (DAS)','encargos',0),('IPTU','encargos',0.4),('Outros impostos','encargos',0),
 ('Limpeza','prestadores',0.4),('Segurança e alarme','prestadores',0.4),('Informática e TI','prestadores',0),('Contabilidade','prestadores',0),('Sistemas e assinaturas','prestadores',0),
 ('Manutenção de ar-condicionado','prestadores',0.4),('Locação de impressora','prestadores',0),('Medicina do trabalho','prestadores',0.4),('Outros prestadores','prestadores',0),
 ('Vale transporte','manutencao',0),('Vale refeição','manutencao',0),('Plano de saúde','manutencao',0),('Telefone e internet','manutencao',0.4),('Condomínio','manutencao',0.4),('Energia elétrica','manutencao',0.4),('Guarda de documentos','manutencao',0),('Outras de manutenção','manutencao',0),
 ('Caixa interno','caixa_interno',0.4),
 ('Repasse a parceiros','repasses',0);

create table recorrentes (
  id uuid primary key default gen_random_uuid(),
  descricao text not null,
  fornecedor text,
  categoria_id uuid not null references categorias(id),
  valor numeric(14,2) not null check (valor > 0),
  valor_parceiro numeric(14,2) not null default 0,
  dia_vencimento int not null check (dia_vencimento between 1 and 31),
  forma text not null default 'boleto',
  valor_variavel boolean not null default false,
  inicio date not null default current_date,
  fim date,
  ativo boolean not null default true,
  check (valor_parceiro between 0 and valor)
);

create table fechamentos (
  id uuid primary key default gen_random_uuid(),
  competencia date not null unique check (competencia = mes_de(competencia)),
  receita numeric(14,2) not null,
  despesas numeric(14,2) not null,
  despesas_parceiro numeric(14,2) not null default 0,
  fator_calculado numeric(9,6) not null,
  fator numeric(9,6) not null check (fator between 0 and 1),
  motivo_fator text,
  total_comissoes numeric(14,2) not null,
  total_salarios numeric(14,2) not null,
  detalhe jsonb not null,
  fechado_por uuid default auth.uid(),
  fechado_em timestamptz not null default now()
);

create table despesas (
  id uuid primary key default gen_random_uuid(),
  descricao text not null,
  fornecedor text,
  categoria_id uuid not null references categorias(id),
  valor numeric(14,2) not null check (valor > 0),
  valor_parceiro numeric(14,2) not null default 0,
  vencimento date not null,
  pago_em date,
  conta_id uuid references contas(id),
  forma text,
  parcela int, total_parcelas int,
  recorrente_id uuid references recorrentes(id) on delete set null,
  recebimento_id uuid references recebimentos(id) on delete cascade,
  fechamento_id uuid references fechamentos(id) on delete cascade,
  profissional_id uuid references profissionais(id),
  arquivo text,
  observacao text,
  importado boolean not null default false,
  competencia date generated always as (mes_de(coalesce(pago_em, vencimento))) stored,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  check (valor_parceiro between 0 and valor),
  check (pago_em is null or conta_id is not null)
);
comment on column despesas.valor_parceiro is 'Parte que o escritório parceiro reembolsa. Custo próprio = valor - valor_parceiro.';
create index on despesas (competencia);
create index on despesas (vencimento) where pago_em is null;
create unique index despesas_recorrente_mes on despesas (recorrente_id, (mes_de(vencimento))) where recorrente_id is not null;

create table fechamento_folhas (
  id uuid primary key default gen_random_uuid(),
  fechamento_id uuid not null references fechamentos(id) on delete cascade,
  profissional_id uuid not null references profissionais(id),
  comissao_direta numeric(14,2) not null default 0,
  comissao_caixinha numeric(14,2) not null default 0,
  salario numeric(14,2) not null default 0,
  inss numeric(14,2) not null default 0,
  tarifa numeric(14,2) not null default 0,
  ajustes numeric(14,2) not null default 0,
  total numeric(14,2) not null,
  unique (fechamento_id, profissional_id)
);

-- Valor avulso somado ou descontado na folha de alguém (prêmio, fixo combinado, desconto)
create table ajustes_folha (
  id uuid primary key default gen_random_uuid(),
  competencia date not null check (competencia = mes_de(competencia)),
  profissional_id uuid not null references profissionais(id),
  descricao text not null,
  valor numeric(14,2) not null check (valor <> 0),
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now()
);
create index on ajustes_folha (competencia);

-- Acertos com o escritório parceiro além da parte nas despesas
create table parceiro_lancamentos (
  id uuid primary key default gen_random_uuid(),
  competencia date not null check (competencia = mes_de(competencia)),
  tipo text not null check (tipo in ('adicional','credito','recebido')),
  descricao text not null,
  valor numeric(14,2) not null check (valor > 0),
  data date,
  conta_id uuid references contas(id),
  criado_em timestamptz not null default now(),
  check (tipo <> 'recebido' or (data is not null and conta_id is not null))
);

-- ------------------------------------------------- custas dos clientes
create table custas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id),
  contrato_id uuid references contratos(id) on delete set null,
  conta_id uuid not null references contas(id),
  data date not null,
  tipo text not null check (tipo in ('adiantamento','reembolso','despesa','repasse')),
  descricao text not null,
  valor numeric(14,2) not null check (valor > 0),
  arquivo text,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now()
);
comment on column custas.tipo is 'adiantamento/reembolso = entrou do cliente; despesa/repasse = saiu por conta do cliente.';
create index on custas (cliente_id);

-- ---------------------------------------------------- extrato e livro
create table extrato_linhas (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references contas(id),
  identificador text not null,
  data date not null,
  valor numeric(14,2) not null check (valor <> 0),
  historico text not null,
  documento text,
  ignorado boolean not null default false,
  motivo text,
  importado_em timestamptz not null default now(),
  unique (conta_id, identificador)
);
create index on extrato_linhas (conta_id, data);

create table movimentos (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references contas(id),
  data date not null,
  valor numeric(14,2) not null check (valor <> 0),
  favorecido text,
  descricao text not null,
  categoria text not null,
  recebimento_id uuid unique references recebimentos(id) on delete cascade,
  despesa_id uuid unique references despesas(id) on delete cascade,
  custa_id uuid unique references custas(id) on delete cascade,
  parceiro_id uuid unique references parceiro_lancamentos(id) on delete cascade,
  transferencia_id uuid,
  extrato_linha_id uuid references extrato_linhas(id) on delete set null,
  criado_em timestamptz not null default now()
);
comment on column movimentos.extrato_linha_id is 'Vários lançamentos podem compor uma linha do banco (ex.: salário + comissão).';
create index on movimentos (conta_id, data);
create index on movimentos (extrato_linha_id);

-- ------------------------------------------- tarefas, docs, mensagens
create table tarefas_modelo (
  id uuid primary key default gen_random_uuid(),
  titulo text not null, descricao text,
  dia int not null check (dia between 1 and 31),
  link text,
  ativo boolean not null default true
);
insert into tarefas_modelo (titulo, descricao, dia, link) values
 ('Emitir as notas antecipadas do mês','Clientes públicos que recebem a nota antes de pagar.',1,'/notas'),
 ('Enviar nota, boleto e relatório aos clientes públicos','Conferir quem exige relatório de serviços e certidões atualizadas.',2,'/receber'),
 ('Importar o extrato e conciliar o mês anterior','Baixar o OFX no site do banco.',3,'/conciliacao'),
 ('Conferir despesas e parte do escritório parceiro','Tudo pago no mês anterior precisa estar lançado.',4,'/parceiro'),
 ('Fechar o mês e calcular as comissões','Conferir o fator do mês antes de fechar.',6,'/fechamento'),
 ('Enviar o pacote mensal para a contabilidade','Receita, espelho da conta, salários e comissões, extrato.',8,'/contabilidade'),
 ('Pagar salários e comissões',null,10,'/pagar'),
 ('Pagar guias de impostos','Chegam por e-mail da contabilidade.',18,'/pagar');

create table tarefas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null, descricao text,
  vencimento date not null,
  prioridade text not null default 'normal' check (prioridade in ('baixa','normal','alta')),
  responsavel_id uuid references perfis(id) on delete set null,
  cliente_id uuid references clientes(id) on delete set null,
  modelo_id uuid references tarefas_modelo(id) on delete set null,
  link text,
  concluida_em timestamptz,
  criado_em timestamptz not null default now()
);
create unique index tarefas_modelo_mes on tarefas (modelo_id, (mes_de(vencimento))) where modelo_id is not null;

create table documentos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  contrato_id uuid references contratos(id) on delete set null,
  tipo text not null default 'outro' check (tipo in ('contrato','proposta','nota','boleto','comprovante','relatorio','certidao','outro')),
  nome text not null,
  caminho text not null unique,
  tamanho int,
  validade date,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now()
);
create index on documentos (cliente_id);

create table comunicacoes (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  titulo_id uuid references titulos(id) on delete set null,
  tipo text not null check (tipo in ('nota','lembrete','cobranca','outro')),
  canal text not null check (canal in ('whatsapp','email','telefone','outro')),
  mensagem text not null,
  situacao text not null default 'enviada' check (situacao in ('enviada','falhou','manual')),
  erro text,
  automatica boolean not null default false,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now()
);
create index on comunicacoes (titulo_id);

create table auditoria (
  id bigint generated always as identity primary key,
  tabela text not null, registro text not null, acao text not null,
  antes jsonb, depois jsonb,
  usuario uuid default auth.uid(),
  em timestamptz not null default now()
);
create index on auditoria (tabela, registro);
