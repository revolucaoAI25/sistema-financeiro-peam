-- =====================================================================
-- Regras: livro automático, travas de mês fechado, auditoria, operações
-- =====================================================================

-- ------------------------------------------------ mês fechado não muda
create or replace function mes_fechado(m date) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from fechamentos where competencia = mes_de(m)) $$;

create or replace function trava_recebimento() returns trigger language plpgsql set search_path = public as $$
begin
  -- nota, recibo e observação podem ser completados depois do fechamento; valores não
  if tg_op = 'UPDATE' and tg_table_name = 'recebimentos'
     and to_jsonb(new) - '{nota_id,recibo,observacao,titulo_id,cliente_id}'::text[] = to_jsonb(old) - '{nota_id,recibo,observacao,titulo_id,cliente_id}'::text[] then return new; end if;
  if tg_op <> 'INSERT' and mes_fechado(old.competencia) then
    raise exception 'O mês % já está fechado. Reabra o fechamento para alterar.', to_char(old.competencia,'MM/YYYY') using errcode = 'P0001';
  end if;
  if tg_op <> 'DELETE' and mes_fechado(new.competencia) then
    raise exception 'O mês % já está fechado. Reabra o fechamento para lançar.', to_char(new.competencia,'MM/YYYY') using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
create trigger trava before insert or update or delete on recebimentos for each row execute function trava_recebimento();

create trigger trava before insert or update or delete on ajustes_folha for each row execute function trava_recebimento();

create or replace function trava_filho_recebimento() returns trigger language plpgsql set search_path = public as $$
declare c date;
begin
  select competencia into c from recebimentos where id = coalesce(new.recebimento_id, old.recebimento_id);
  if c is not null and mes_fechado(c) then
    raise exception 'O mês % já está fechado. Reabra o fechamento para alterar.', to_char(c,'MM/YYYY') using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
create trigger trava before insert or update or delete on recebimento_distribuicao for each row execute function trava_filho_recebimento();
create trigger trava before insert or update or delete on recebimento_repasses for each row execute function trava_filho_recebimento();

-- Só despesa paga pesa no fechamento; salários/comissões gerados por ele ficam livres para pagar.
create or replace function trava_despesa() returns trigger language plpgsql set search_path = public as $$
declare g text;
begin
  select grupo into g from categorias where id = coalesce(new.categoria_id, old.categoria_id);
  if g in ('repasses','distribuicao') then return coalesce(new, old); end if;
  if tg_op <> 'INSERT' and old.pago_em is not null and mes_fechado(old.pago_em) then
    if tg_op = 'UPDATE' and (new.valor, new.valor_parceiro, new.pago_em, new.categoria_id) is not distinct from (old.valor, old.valor_parceiro, old.pago_em, old.categoria_id) then return new; end if;
    raise exception 'Despesa paga em %, mês já fechado. Reabra o fechamento para alterar.', to_char(old.pago_em,'MM/YYYY') using errcode = 'P0001';
  end if;
  if tg_op <> 'DELETE' and new.pago_em is not null and mes_fechado(new.pago_em) then
    raise exception 'O mês % já está fechado. Reabra o fechamento para lançar despesas pagas nele.', to_char(new.pago_em,'MM/YYYY') using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
create trigger trava before insert or update or delete on despesas for each row execute function trava_despesa();

-- ------------------------------------------------- livro (movimentos)
create or replace function livro_recebimento() returns trigger language plpgsql security definer set search_path = public as $$
declare n text; nf text;
begin
  select nome into n from clientes where id = new.cliente_id;
  select numero into nf from notas where id = new.nota_id;
  insert into movimentos (conta_id, data, valor, favorecido, descricao, categoria, recebimento_id)
  values (new.conta_id, new.data, new.valor, n,
    concat_ws(' - ', nullif(new.observacao,''), case when nf is not null then 'NF '||nf when new.recibo then 'Recibo' end, case when new.observacao is null and nf is null and not new.recibo then 'Recebimento' end),
    'Honorários: ' || new.area, new.id)
  on conflict (recebimento_id) do update set
    conta_id = excluded.conta_id, data = excluded.data, valor = excluded.valor, favorecido = excluded.favorecido, descricao = excluded.descricao, categoria = excluded.categoria,
    extrato_linha_id = case when movimentos.valor = excluded.valor and movimentos.conta_id = excluded.conta_id then movimentos.extrato_linha_id end;
  return new;
end $$;
create trigger livro after insert or update on recebimentos for each row execute function livro_recebimento();

create or replace function livro_despesa() returns trigger language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if new.pago_em is null then delete from movimentos where despesa_id = new.id; return new; end if;
  select nome into c from categorias where id = new.categoria_id;
  insert into movimentos (conta_id, data, valor, favorecido, descricao, categoria, despesa_id)
  values (new.conta_id, new.pago_em, -new.valor, coalesce(new.fornecedor, new.descricao), new.descricao, c, new.id)
  on conflict (despesa_id) do update set
    conta_id = excluded.conta_id, data = excluded.data, valor = excluded.valor, favorecido = excluded.favorecido, descricao = excluded.descricao, categoria = excluded.categoria,
    extrato_linha_id = case when movimentos.valor = excluded.valor and movimentos.conta_id = excluded.conta_id then movimentos.extrato_linha_id end;
  return new;
end $$;
create trigger livro after insert or update on despesas for each row execute function livro_despesa();

create or replace function livro_custa() returns trigger language plpgsql security definer set search_path = public as $$
declare n text;
begin
  select nome into n from clientes where id = new.cliente_id;
  insert into movimentos (conta_id, data, valor, favorecido, descricao, categoria, custa_id)
  values (new.conta_id, new.data, case when new.tipo in ('adiantamento','reembolso') then new.valor else -new.valor end, n, new.descricao, 'Custas: ' || new.tipo, new.id)
  on conflict (custa_id) do update set conta_id = excluded.conta_id, data = excluded.data, valor = excluded.valor, favorecido = excluded.favorecido, descricao = excluded.descricao, categoria = excluded.categoria,
    extrato_linha_id = case when movimentos.valor = excluded.valor and movimentos.conta_id = excluded.conta_id then movimentos.extrato_linha_id end;
  return new;
end $$;
create trigger livro after insert or update on custas for each row execute function livro_custa();

create or replace function livro_parceiro() returns trigger language plpgsql security definer set search_path = public as $$
declare p text;
begin
  if new.tipo <> 'recebido' then delete from movimentos where parceiro_id = new.id; return new; end if;
  select parceiro_nome into p from configuracoes;
  insert into movimentos (conta_id, data, valor, favorecido, descricao, categoria, parceiro_id)
  values (new.conta_id, new.data, new.valor, p, new.descricao, 'Reembolso do parceiro', new.id)
  on conflict (parceiro_id) do update set conta_id = excluded.conta_id, data = excluded.data, valor = excluded.valor, descricao = excluded.descricao;
  return new;
end $$;
create trigger livro after insert or update on parceiro_lancamentos for each row execute function livro_parceiro();

-- ---------------------------------------------- baixa do título
create or replace function baixa_titulo() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op <> 'INSERT' and old.titulo_id is not null then
    update titulos t set valor_pago = coalesce((select sum(valor) from recebimentos where titulo_id = t.id),0) where id = old.titulo_id;
  end if;
  if tg_op <> 'DELETE' and new.titulo_id is not null then
    update titulos t set valor_pago = coalesce((select sum(valor) from recebimentos where titulo_id = t.id),0) where id = new.titulo_id;
  end if;
  return null;
end $$;
create trigger baixa after insert or update or delete on recebimentos for each row execute function baixa_titulo();

-- ------------------------------------------------------- auditoria
create or replace function audita() returns trigger language plpgsql security definer set search_path = public as $$
declare a jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end; d jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  if a is not distinct from d then return null; end if;
  insert into auditoria (tabela, registro, acao, antes, depois) values (tg_table_name, coalesce(d->>'id', a->>'id'), lower(tg_op), a, d);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['perfis','configuracoes','parametros','profissionais','caixinha_cotas','clientes','contratos','contrato_distribuicao','contrato_repasses','contas','notas','titulos','recebimentos','recebimento_distribuicao','recebimento_repasses','recorrentes','despesas','fechamentos','parceiro_lancamentos','ajustes_folha','custas','documentos'] loop
    execute format('create trigger audita after insert or update or delete on %I for each row execute function audita()', t);
  end loop;
end $$;

-- ============================================================ operações
create or replace function dia_no_mes(m date, dia int) returns date language sql immutable as
$$ select least(m + (dia - 1), (m + interval '1 month - 1 day')::date) $$;

-- Gera as parcelas. Mensal: até o mês informado. Parcelado: todas.
create or replace function gerar_titulos(p_contrato uuid, p_ate date default null) returns int language plpgsql set search_path = public as $$
declare c contratos; n int := 0; i int := 1; v date; ate date := mes_de(coalesce(p_ate, hoje_br())); val numeric; tot int; criados int := 0; base date; ref text;
begin
  select * into c from contratos where id = p_contrato;
  if not found or c.status <> 'ativo' or c.modalidade = 'avulso' or c.valor_parcela = 0 then return 0; end if;
  base := mes_de(c.inicio); tot := case when c.modalidade = 'parcelado' then c.parcelas + (c.valor_entrada > 0)::int end;
  -- com entrada, a primeira parcela vence no mês seguinte a ela; sem entrada, no próximo dia de vencimento
  if (c.modalidade <> 'parcelado' or c.valor_entrada = 0) and dia_no_mes(base, c.dia_vencimento) < c.inicio then base := (base + interval '1 month')::date; end if;
  loop
    if c.modalidade = 'parcelado' then
      exit when i > tot;
      if c.valor_entrada > 0 and i = 1 then v := c.inicio; val := c.valor_entrada; ref := c.titulo || ' - entrada';
      else v := dia_no_mes((base + make_interval(months => i - 1))::date, c.dia_vencimento); val := c.valor_parcela; ref := format('%s - parcela %s/%s', c.titulo, i, tot); end if;
    else
      v := dia_no_mes((base + make_interval(months => i - 1))::date, c.dia_vencimento);
      exit when mes_de(v) > ate or (c.fim is not null and v > c.fim) or i > 600;
      val := c.valor_parcela; ref := format('%s - %s', c.titulo, to_char(v, 'MM/YYYY'));
    end if;
    insert into titulos (cliente_id, contrato_id, parcela, total_parcelas, referencia, vencimento, valor)
    values (c.cliente_id, c.id, i, tot, ref, v, val) on conflict (contrato_id, parcela) do nothing;
    get diagnostics n = row_count; criados := criados + n; i := i + 1;
  end loop;
  return criados;
end $$;

create or replace function gerar_mes(p_mes date) returns jsonb language plpgsql set search_path = public as $$
declare r record; t int := 0; d int := 0; k int := 0; m date := mes_de(p_mes);
begin
  for r in select id from contratos where status = 'ativo' and modalidade = 'mensal' loop t := t + gerar_titulos(r.id, m); end loop;
  insert into despesas (descricao, fornecedor, categoria_id, valor, valor_parceiro, vencimento, forma, recorrente_id)
  select descricao, fornecedor, categoria_id, valor, valor_parceiro, dia_no_mes(m, dia_vencimento), forma, id from recorrentes
  where ativo and mes_de(inicio) <= m and (fim is null or fim >= m)
  on conflict (recorrente_id, (mes_de(vencimento))) where recorrente_id is not null do nothing;
  get diagnostics d = row_count;
  insert into tarefas (titulo, descricao, vencimento, modelo_id, link)
  select titulo, descricao, dia_no_mes(m, dia), id, link from tarefas_modelo where ativo
  on conflict (modelo_id, (mes_de(vencimento))) where modelo_id is not null do nothing;
  get diagnostics k = row_count;
  return jsonb_build_object('titulos', t, 'despesas', d, 'tarefas', k);
end $$;

-- Contrato + distribuição + repasses + parcelas numa transação.
create or replace function salvar_contrato(p jsonb) returns uuid language plpgsql set search_path = public as $$
declare k uuid := nullif(p->>'id','')::uuid; x contratos;
begin
  x := jsonb_populate_record(null::contratos, p);
  if (select coalesce(sum((d->>'percentual')::numeric),0) from jsonb_array_elements(p->'distribuicao') d) > 1 then
    raise exception 'A distribuição passa de 100%%.' using errcode = 'P0001';
  end if;
  if k is null then
    insert into contratos (cliente_id,titulo,processo,area,classificacao,modalidade,valor_parcela,valor_entrada,parcelas,dia_vencimento,inicio,fim,forma,emite_nota,status,observacoes)
    values (x.cliente_id,x.titulo,x.processo,x.area,x.classificacao,x.modalidade,x.valor_parcela,coalesce(x.valor_entrada,0),x.parcelas,x.dia_vencimento,x.inicio,x.fim,x.forma,x.emite_nota,coalesce(x.status,'ativo'),x.observacoes) returning id into k;
  else
    update contratos set titulo=x.titulo,processo=x.processo,area=x.area,classificacao=x.classificacao,modalidade=x.modalidade,valor_parcela=x.valor_parcela,valor_entrada=coalesce(x.valor_entrada,0),
      parcelas=x.parcelas,dia_vencimento=x.dia_vencimento,inicio=x.inicio,fim=x.fim,forma=x.forma,emite_nota=x.emite_nota,status=x.status,observacoes=x.observacoes where id = k;
    if not found then raise exception 'Contrato não encontrado ou sem permissão.' using errcode = 'P0001'; end if;
    delete from contrato_distribuicao where contrato_id = k; delete from contrato_repasses where contrato_id = k;
    -- parcelas futuras intocadas são refeitas com as novas condições
    delete from titulos where contrato_id = k and valor_pago = 0 and nota_id is null and enviado_em is null and vencimento >= hoje_br() and not cancelado;
  end if;
  insert into contrato_distribuicao (contrato_id, profissional_id, caixinha_id, percentual, junto_salario)
  select k, nullif(d->>'profissional_id','')::uuid, nullif(d->>'caixinha_id','')::uuid, (d->>'percentual')::numeric, coalesce((d->>'junto_salario')::boolean,false) from jsonb_array_elements(p->'distribuicao') d;
  insert into contrato_repasses (contrato_id, favorecido, tipo, percentual, valor, apos_imposto, abate_base, gera_pagamento)
  select k, d->>'favorecido', d->>'tipo', (d->>'percentual')::numeric, (d->>'valor')::numeric, coalesce((d->>'apos_imposto')::boolean,true), coalesce((d->>'abate_base')::boolean,true), coalesce((d->>'gera_pagamento')::boolean,true) from jsonb_array_elements(p->'repasses') d;
  if coalesce((p->>'gerar')::boolean, true) then perform gerar_titulos(k); end if;
  return k;
end $$;

-- Um lançamento só: entra no caixa, dá baixa, vincula a nota, grava a distribuição e cria o repasse a pagar.
create or replace function registrar_recebimento(p jsonb) returns uuid language plpgsql set search_path = public as $$
declare k uuid; x recebimentos; v_nota uuid := nullif(p->>'nota_id','')::uuid; r jsonb; cat uuid; editando uuid := nullif(p->>'id','')::uuid;
begin
  x := jsonb_populate_record(null::recebimentos, p - 'id');
  if (select coalesce(sum((d->>'percentual')::numeric),0) from jsonb_array_elements(p->'distribuicao') d) > 1 then raise exception 'A distribuição passa de 100%%.' using errcode='P0001'; end if;
  if v_nota is null and nullif(trim(p->>'nota_numero'),'') is not null then
    select id into v_nota from notas where numero = trim(p->>'nota_numero') and cliente_id = x.cliente_id and not cancelada order by emissao desc limit 1;
    if v_nota is null then
      if exists (select 1 from notas where numero = trim(p->>'nota_numero') and not cancelada and extract(year from emissao) = extract(year from x.data)) then
        raise exception 'A nota % já existe e é de outro cliente. Confira o número.', trim(p->>'nota_numero') using errcode='P0001';
      end if;
      insert into notas (cliente_id, contrato_id, numero, emissao, valor, referencia) values (x.cliente_id, x.contrato_id, trim(p->>'nota_numero'), x.data, x.valor, x.observacao) returning id into v_nota;
    end if;
  end if;
  if editando is not null then
    if exists (select 1 from despesas where recebimento_id = editando and pago_em is not null) then
      raise exception 'O repasse ao parceiro deste recebimento já foi pago. Desfaça o pagamento antes de editar.' using errcode='P0001';
    end if;
    update recebimentos set contrato_id=x.contrato_id, titulo_id=x.titulo_id, conta_id=x.conta_id, data=x.data, competencia=coalesce(x.competencia,mes_de(x.data)), valor=x.valor, area=x.area, classificacao=x.classificacao,
      forma=x.forma, nota_id=v_nota, recibo=coalesce(x.recibo,false), conta_receita=coalesce(x.conta_receita,true), conta_comissao=coalesce(x.conta_comissao,true), observacao=x.observacao where id = editando returning id into k;
    if k is null then raise exception 'Recebimento não encontrado ou sem permissão.' using errcode='P0001'; end if;
    delete from recebimento_distribuicao where recebimento_id = k; delete from recebimento_repasses where recebimento_id = k; delete from despesas where recebimento_id = k;
  else
    insert into recebimentos (cliente_id,contrato_id,titulo_id,conta_id,data,competencia,valor,area,classificacao,forma,nota_id,recibo,conta_receita,conta_comissao,observacao,importado)
    values (x.cliente_id,x.contrato_id,x.titulo_id,x.conta_id,x.data,coalesce(x.competencia,mes_de(x.data)),x.valor,x.area,x.classificacao,x.forma,v_nota,coalesce(x.recibo,false),coalesce(x.conta_receita,true),coalesce(x.conta_comissao,true),x.observacao,coalesce(x.importado,false)) returning id into k;
  end if;
  if x.titulo_id is not null and v_nota is not null then update titulos set nota_id = v_nota where id = x.titulo_id and nota_id is null; end if;
  insert into recebimento_distribuicao (recebimento_id, profissional_id, caixinha_id, percentual, junto_salario)
  select k, nullif(d->>'profissional_id','')::uuid, nullif(d->>'caixinha_id','')::uuid, (d->>'percentual')::numeric, coalesce((d->>'junto_salario')::boolean,false) from jsonb_array_elements(p->'distribuicao') d;
  select id into cat from categorias where grupo = 'repasses' order by nome limit 1;
  for r in select * from jsonb_array_elements(p->'repasses') loop
    insert into recebimento_repasses (recebimento_id, favorecido, valor, abate_base) values (k, r->>'favorecido', (r->>'valor')::numeric, coalesce((r->>'abate_base')::boolean,true));
    if coalesce((r->>'gera_pagamento')::boolean,true) and not coalesce(x.importado,false) then
      insert into despesas (descricao, fornecedor, categoria_id, valor, vencimento, recebimento_id)
      values ('Repasse a ' || (r->>'favorecido') || ' - ' || (select nome from clientes where id = x.cliente_id), r->>'favorecido', cat, (r->>'valor')::numeric, x.data + 5, k);
    end if;
  end loop;
  return k;
end $$;

create or replace function excluir_recebimento(p_id uuid) returns void language plpgsql set search_path = public as $$
begin
  if exists (select 1 from despesas where recebimento_id = p_id and pago_em is not null) then raise exception 'O repasse ao parceiro deste recebimento já foi pago. Desfaça o pagamento antes.' using errcode='P0001'; end if;
  delete from recebimentos where id = p_id;
  if not found then raise exception 'Recebimento não encontrado ou sem permissão.' using errcode='P0001'; end if;
end $$;

-- Junta dois cadastros da mesma pessoa: tudo do duplicado passa para o cadastro que fica.
create or replace function unir_clientes(p_fica uuid, p_sai uuid) returns void language plpgsql set search_path = public as $$
declare t text; s clientes;
begin
  if p_fica = p_sai then raise exception 'Escolha dois cadastros diferentes.' using errcode='P0001'; end if;
  select * into s from clientes where id = p_sai for update;
  if not found or not exists (select 1 from clientes where id = p_fica) then raise exception 'Cadastro não encontrado.' using errcode='P0001'; end if;
  if not pode_lancar() then raise exception 'Seu acesso é somente leitura.' using errcode='P0001'; end if;
  foreach t in array array['contratos','notas','titulos','recebimentos','custas','tarefas','documentos','comunicacoes'] loop
    execute format('update %I set cliente_id = $1 where cliente_id = $2', t) using p_fica, p_sai;
  end loop;
  delete from clientes where id = p_sai;
  update clientes set documento = coalesce(documento, s.documento), contato = coalesce(contato, s.contato), email = coalesce(email, s.email), whatsapp = coalesce(whatsapp, s.whatsapp), telefone = coalesce(telefone, s.telefone),
    observacoes = nullif(concat_ws(E'\n', observacoes, s.observacoes), ''), ativo = ativo or s.ativo where id = p_fica;
end $$;

create or replace function transferir(p_origem uuid, p_destino uuid, p_data date, p_valor numeric, p_descricao text) returns void language plpgsql set search_path = public as $$
declare t uuid := gen_random_uuid();
begin
  if p_origem = p_destino or p_valor <= 0 then raise exception 'Informe contas diferentes e um valor maior que zero.' using errcode='P0001'; end if;
  insert into movimentos (conta_id,data,valor,favorecido,descricao,categoria,transferencia_id)
  select p_origem, p_data, -p_valor, nome, p_descricao, 'Transferência entre contas', t from contas where id = p_destino
  union all select p_destino, p_data, p_valor, nome, p_descricao, 'Transferência entre contas', t from contas where id = p_origem;
end $$;

create or replace function fechar_mes(p jsonb) returns uuid language plpgsql set search_path = public as $$
declare k uuid; f fechamentos; ag record; cur record;
begin
  if not eh_admin() then raise exception 'Só o administrador fecha o mês.' using errcode='P0001'; end if;
  f := jsonb_populate_record(null::fechamentos, p);
  -- segura lançamentos concorrentes e confere se o cálculo ainda vale
  lock table recebimentos, despesas in share row exclusive mode;
  select coalesce(sum(valor) filter (where conta_receita),0) as rec into cur from recebimentos where competencia = f.competencia;
  select coalesce(sum(d.valor - d.valor_parceiro),0) as des into ag from despesas d join categorias c on c.id = d.categoria_id where d.pago_em is not null and d.competencia = f.competencia and c.grupo not in ('distribuicao','repasses');
  if cur.rec <> f.receita or ag.des <> f.despesas then raise exception 'Houve novos lançamentos enquanto você conferia. Atualize a página e confira de novo.' using errcode='P0001'; end if;
  insert into fechamentos (competencia,receita,despesas,despesas_parceiro,fator_calculado,fator,motivo_fator,total_comissoes,total_salarios,detalhe)
  values (f.competencia,f.receita,f.despesas,f.despesas_parceiro,f.fator_calculado,f.fator,f.motivo_fator,f.total_comissoes,f.total_salarios,f.detalhe) returning id into k;
  insert into fechamento_folhas (fechamento_id, profissional_id, comissao_direta, comissao_caixinha, salario, inss, tarifa, ajustes, total)
  select k, (d->>'profissional_id')::uuid, (d->>'comissao_direta')::numeric, (d->>'comissao_caixinha')::numeric, (d->>'salario')::numeric, (d->>'inss')::numeric, (d->>'tarifa')::numeric, coalesce((d->>'ajustes')::numeric,0), (d->>'total')::numeric from jsonb_array_elements(p->'folhas') d;
  insert into despesas (descricao, fornecedor, categoria_id, valor, valor_parceiro, vencimento, forma, parcela, total_parcelas, profissional_id, fechamento_id)
  select d->>'descricao', d->>'favorecido', (select id from categorias where nome = d->>'categoria'), (d->>'valor')::numeric, coalesce((d->>'valor_parceiro')::numeric,0), (d->>'vencimento')::date, 'pix', (d->>'parcela')::int, (d->>'total_parcelas')::int, nullif(d->>'profissional_id','')::uuid, k
  from jsonb_array_elements(p->'pagamentos') d;
  return k;
end $$;

create or replace function reabrir_mes(p_id uuid) returns void language plpgsql set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Só o administrador reabre o mês.' using errcode='P0001'; end if;
  if exists (select 1 from despesas where fechamento_id = p_id and pago_em is not null) then raise exception 'Há salários ou comissões deste fechamento já pagos. Desfaça os pagamentos antes de reabrir.' using errcode='P0001'; end if;
  delete from fechamentos where id = p_id;
end $$;

-- Liga um ou mais lançamentos a uma linha do banco; a soma tem de bater.
create or replace function conciliar(p_linha uuid, p_movimentos uuid[]) returns void language plpgsql set search_path = public as $$
declare l extrato_linhas; s numeric;
begin
  select * into l from extrato_linhas where id = p_linha for update;
  select sum(valor) into s from movimentos where id = any(p_movimentos) and conta_id = l.conta_id and extrato_linha_id is null;
  if s is distinct from l.valor then raise exception 'A soma dos lançamentos (%) é diferente do valor no banco (%).', coalesce(s,0), l.valor using errcode='P0001'; end if;
  update movimentos set extrato_linha_id = p_linha where id = any(p_movimentos);
  update extrato_linhas set ignorado = false, motivo = null where id = p_linha;
end $$;

-- ============================================================== visões
create view v_titulos with (security_invoker = true) as
select t.*, c.nome as cliente, c.tipo as cliente_tipo, c.whatsapp, c.email, c.contato, c.canal, c.nota_antecipada, c.exige_relatorio, c.exige_cnd, c.exige_boleto,
  k.titulo as contrato, k.area, k.emite_nota, k.forma, n.numero as nota_numero,
  t.valor - t.valor_pago as saldo,
  case when t.cancelado then 'cancelado' when t.valor_pago >= t.valor then 'pago' when t.vencimento < hoje_br() then 'atrasado' when t.valor_pago > 0 then 'parcial' else 'aberto' end as situacao,
  greatest(hoje_br() - t.vencimento, 0) as dias_atraso,
  (select max(criado_em) from comunicacoes m where m.titulo_id = t.id and m.tipo = 'cobranca' and m.situacao <> 'falhou') as ultima_cobranca
from titulos t join clientes c on c.id = t.cliente_id left join contratos k on k.id = t.contrato_id left join notas n on n.id = t.nota_id;

create view v_notas with (security_invoker = true) as
select n.*, c.nome as cliente, c.documento, coalesce(r.recebido,0) as recebido, r.ultima as recebida_em,
  case when n.cancelada then 'cancelada' when coalesce(r.recebido,0) >= n.valor then 'recebida' when coalesce(r.recebido,0) > 0 then 'parcial' else 'em_aberto' end as situacao,
  hoje_br() - n.emissao as dias
from notas n join clientes c on c.id = n.cliente_id left join (select nota_id, sum(valor) recebido, max(data) ultima from recebimentos group by 1) r on r.nota_id = n.id;

create view v_contas with (security_invoker = true) as
select c.*, c.saldo_inicial + coalesce((select sum(valor) from movimentos m where m.conta_id = c.id and m.data >= c.data_saldo),0) as saldo,
  (select count(*) from extrato_linhas e where e.conta_id = c.id and not e.ignorado and not exists (select 1 from movimentos m where m.extrato_linha_id = e.id)) as pendentes
from contas c;

create view v_custas_saldo with (security_invoker = true) as
select c.id as cliente_id, c.nome as cliente, sum(case when k.tipo in ('adiantamento','reembolso') then k.valor else 0 end) as entrou, sum(case when k.tipo in ('despesa','repasse') then k.valor else 0 end) as saiu,
  sum(case when k.tipo in ('adiantamento','reembolso') then k.valor else -k.valor end) as saldo, max(k.data) as ultimo
from custas k join clientes c on c.id = k.cliente_id group by 1,2;

-- =========================================================== permissões
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table %I enable row level security', t);
    if t <> 'perfis' then execute format('create policy ler on %I for select to authenticated using ((select pode_ler()))', t); end if;
  end loop;
  -- quem lança
  foreach t in array array['clientes','contratos','contrato_distribuicao','contrato_repasses','notas','titulos','recebimentos','recebimento_distribuicao','recebimento_repasses','recorrentes','despesas','parceiro_lancamentos','custas','extrato_linhas','movimentos','tarefas','documentos','comunicacoes'] loop
    execute format('create policy incluir on %I for insert to authenticated with check ((select pode_lancar()))', t);
    execute format('create policy alterar on %I for update to authenticated using ((select pode_lancar())) with check ((select pode_lancar()))', t);
    execute format('create policy excluir on %I for delete to authenticated using ((select pode_lancar()))', t);
  end loop;
  -- só administrador
  foreach t in array array['configuracoes','parametros','profissionais','caixinhas','caixinha_cotas','contas','categorias','fechamentos','fechamento_folhas','ajustes_folha','tarefas_modelo','perfis'] loop
    execute format('create policy administrar on %I for all to authenticated using ((select eh_admin())) with check ((select eh_admin()))', t);
  end loop;
end $$;
create policy ler on perfis for select to authenticated using (id = (select auth.uid()) or (select pode_ler()));

-- anônimo não enxerga nada; auditoria é só leitura
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage on all sequences in schema public to authenticated, service_role;
revoke insert, update, delete on auditoria from authenticated;

-- ============================================================= arquivos
insert into storage.buckets (id, name, public, file_size_limit) values ('documentos','documentos', false, 26214400) on conflict do nothing;
create policy "documentos ler" on storage.objects for select to authenticated using (bucket_id = 'documentos' and (select public.pode_ler()));
create policy "documentos incluir" on storage.objects for insert to authenticated with check (bucket_id = 'documentos' and (select public.pode_lancar()));
create policy "documentos excluir" on storage.objects for delete to authenticated using (bucket_id = 'documentos' and (select public.pode_lancar()));

create view v_receita_mes with (security_invoker = true) as
select competencia, area, sum(valor) as valor from recebimentos where conta_receita group by 1,2;
create view v_despesa_mes with (security_invoker = true) as
select d.competencia, c.grupo, sum(d.valor) as valor, sum(d.valor_parceiro) as valor_parceiro from despesas d join categorias c on c.id = d.categoria_id where d.pago_em is not null group by 1,2;
grant select on v_receita_mes, v_despesa_mes to authenticated, service_role;
revoke all on v_receita_mes, v_despesa_mes from anon;
