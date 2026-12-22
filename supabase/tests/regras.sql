-- Testes das regras do banco. Rodar em banco de desenvolvimento:
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/regras.sql
-- Tudo acontece dentro de uma transação desfeita no final.
begin;
set local client_min_messages = notice;
create function pg_temp.falha(comando text, trecho text) returns void language plpgsql as $$
begin
  execute comando;
  raise exception 'deveria ter falhado: %', comando;
exception when others then
  if sqlerrm like 'deveria ter falhado%' or sqlerrm not ilike '%' || trecho || '%' then raise exception 'esperava "%", veio "%"', trecho, sqlerrm; end if;
end $$;
create function pg_temp.igual(rotulo text, a anyelement, b anyelement) returns void language plpgsql as $$ begin if a is distinct from b then raise exception '%: esperava %, veio %', rotulo, b, a; end if; end $$;
create function pg_temp.entrar(u uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true) $$;

insert into auth.users (id, email, aud, role) values ('00000000-0000-0000-0000-00000000000a','a@t','authenticated','authenticated'),('00000000-0000-0000-0000-00000000000b','b@t','authenticated','authenticated'),('00000000-0000-0000-0000-00000000000c','c@t','authenticated','authenticated'),('00000000-0000-0000-0000-00000000000d','d@t','authenticated','authenticated');
insert into perfis (id, nome, email, papel, ativo) values ('00000000-0000-0000-0000-00000000000a','Admin','a@t','admin',true),('00000000-0000-0000-0000-00000000000b','Auxiliar','b@t','auxiliar',true),('00000000-0000-0000-0000-00000000000c','Leitura','c@t','leitura',true),('00000000-0000-0000-0000-00000000000d','Bloqueado','d@t','admin',false);
insert into contas (id, nome, saldo_inicial, data_saldo) values ('10000000-0000-0000-0000-000000000001','Teste corrente',1000,'2030-01-01'),('10000000-0000-0000-0000-000000000002','Teste custas',0,'2030-01-01');
insert into profissionais (id, sigla, nome) values ('20000000-0000-0000-0000-000000000001','ZZ1','Pessoa Um');

set local role authenticated;
-- auxiliar lança
select pg_temp.entrar('00000000-0000-0000-0000-00000000000b');
insert into clientes (id, nome) values ('30000000-0000-0000-0000-000000000001','Cliente Teste'),('30000000-0000-0000-0000-000000000002','Cliente Teste Repetido');
do $$ declare k uuid; k2 uuid; r uuid; r2 uuid; t uuid; begin
  k := salvar_contrato('{"cliente_id":"30000000-0000-0000-0000-000000000001","titulo":"Acordo","area":"privado","classificacao":"honorarios","modalidade":"parcelado","valor_parcela":100,"valor_entrada":500,"parcelas":3,"dia_vencimento":31,"inicio":"2030-01-10","forma":"pix","emite_nota":true,"status":"ativo","distribuicao":[{"profissional_id":"20000000-0000-0000-0000-000000000001","percentual":0.3}],"repasses":[{"favorecido":"Parceiro","tipo":"percentual","percentual":0.2}]}');
  perform pg_temp.igual('parcelas + entrada', (select count(*)::int from titulos where contrato_id = k), 4);
  perform pg_temp.igual('dia 31 em fevereiro', (select vencimento from titulos where contrato_id = k and parcela = 2), '2030-02-28'::date);
  perform pg_temp.igual('soma do contrato', (select sum(valor) from titulos where contrato_id = k), 800::numeric);
  perform pg_temp.igual('gerar de novo não duplica', gerar_titulos(k), 0);
  k2 := salvar_contrato('{"cliente_id":"30000000-0000-0000-0000-000000000002","titulo":"Mensal","area":"publico","classificacao":"honorarios","modalidade":"mensal","valor_parcela":100,"dia_vencimento":5,"inicio":"2030-01-01","forma":"boleto","emite_nota":true,"status":"ativo","distribuicao":[],"repasses":[],"gerar":false}');
  perform gerar_mes('2030-03-01'); perform gerar_mes('2030-03-01');
  perform pg_temp.igual('mensal até março', (select count(*)::int from titulos where contrato_id = k2), 3);

  select id into t from titulos where contrato_id = k and parcela = 1;
  r := registrar_recebimento(jsonb_build_object('cliente_id','30000000-0000-0000-0000-000000000001','contrato_id',k,'titulo_id',t,'conta_id','10000000-0000-0000-0000-000000000001','data','2030-01-10','valor',200,'area','privado','classificacao','honorarios','forma','pix','nota_numero','T-1',
    'distribuicao','[{"profissional_id":"20000000-0000-0000-0000-000000000001","percentual":0.3}]'::jsonb,'repasses','[{"favorecido":"Parceiro","valor":34}]'::jsonb));
  perform pg_temp.igual('pagamento parcial', (select situacao from v_titulos where id = t), case when hoje_br() > date '2030-01-10' then 'atrasado' else 'parcial' end);
  perform pg_temp.igual('nota criada e ligada', (select recebido from v_notas where numero = 'T-1'), 200::numeric);
  perform pg_temp.igual('entrou no livro', (select valor from movimentos where recebimento_id = r), 200::numeric);
  perform pg_temp.igual('saldo da conta', (select saldo from v_contas where id = '10000000-0000-0000-0000-000000000001'), 1200::numeric);
  perform pg_temp.igual('repasse virou conta a pagar', (select valor from despesas where recebimento_id = r), 34::numeric);
  r2 := registrar_recebimento(jsonb_build_object('cliente_id','30000000-0000-0000-0000-000000000001','titulo_id',t,'conta_id','10000000-0000-0000-0000-000000000001','data','2030-01-11','valor',300,'area','privado','classificacao','honorarios','forma','pix','recibo',true,'distribuicao','[]'::jsonb,'repasses','[]'::jsonb));
  perform pg_temp.igual('quitado', (select situacao from v_titulos where id = t), 'pago');
  perform excluir_recebimento(r2);
  perform pg_temp.igual('estorno devolve a parcela', (select valor_pago from titulos where id = t), 200::numeric);
  perform pg_temp.igual('estorno sai do livro', (select count(*)::int from movimentos where recebimento_id = r2), 0);
  perform transferir('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','2030-01-12',50,'teste');
  perform pg_temp.igual('transferência', (select saldo from v_contas where id = '10000000-0000-0000-0000-000000000002'), 50::numeric);
end $$;
select pg_temp.falha($$select registrar_recebimento('{"cliente_id":"30000000-0000-0000-0000-000000000002","conta_id":"10000000-0000-0000-0000-000000000001","data":"2030-01-15","valor":10,"area":"privado","classificacao":"honorarios","forma":"pix","nota_numero":"T-1","distribuicao":[],"repasses":[]}')$$, 'outro cliente');
select pg_temp.falha($$select registrar_recebimento('{"cliente_id":"30000000-0000-0000-0000-000000000002","conta_id":"10000000-0000-0000-0000-000000000001","data":"2030-01-15","valor":10,"area":"privado","classificacao":"honorarios","forma":"pix","distribuicao":[{"profissional_id":"20000000-0000-0000-0000-000000000001","percentual":0.7},{"profissional_id":"20000000-0000-0000-0000-000000000001","percentual":0.7}],"repasses":[]}')$$, 'passa de 100');
-- conciliação exige soma igual
insert into extrato_linhas (id, conta_id, identificador, data, valor, historico) values ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','x1','2030-01-10',200,'PIX'),('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','x2','2030-01-10',199,'PIX');
select pg_temp.falha($$select conciliar('40000000-0000-0000-0000-000000000002', array(select id from movimentos where valor = 200 and conta_id = '10000000-0000-0000-0000-000000000001'))$$, 'diferente do valor no banco');
select conciliar('40000000-0000-0000-0000-000000000001', array(select id from movimentos where valor = 200 and conta_id = '10000000-0000-0000-0000-000000000001'));
select pg_temp.igual('uma linha pendente', (select pendentes::int from v_contas where id = '10000000-0000-0000-0000-000000000001'), 1);
-- auxiliar não fecha mês, não muda configuração, não se promove
select pg_temp.falha($$select fechar_mes('{"competencia":"2030-01-01"}')$$, 'administrador');
do $$ declare n int; begin
  update configuracoes set escritorio_nome = 'x'; get diagnostics n = row_count; perform pg_temp.igual('config protegida', n, 0);
  update perfis set papel = 'admin' where id = auth.uid(); get diagnostics n = row_count; perform pg_temp.igual('papel protegido', n, 0);
end $$;
select pg_temp.falha($$insert into auditoria (tabela, registro, acao) values ('x','x','insert')$$, 'permission denied');

-- administrador fecha; fechado não muda; reabrir libera
select pg_temp.entrar('00000000-0000-0000-0000-00000000000a');
select pg_temp.falha($$select fechar_mes('{"competencia":"2030-01-01","receita":999,"despesas":0,"fator":1,"fator_calculado":1,"total_comissoes":0,"total_salarios":0,"detalhe":{},"folhas":[],"pagamentos":[]}')$$, 'novos lançamentos');
select fechar_mes('{"competencia":"2030-01-01","receita":200,"despesas":0,"despesas_parceiro":0,"fator":1,"fator_calculado":1,"total_comissoes":10,"total_salarios":0,"detalhe":{},"folhas":[{"profissional_id":"20000000-0000-0000-0000-000000000001","comissao_direta":10,"comissao_caixinha":0,"salario":0,"inss":0,"tarifa":0,"total":10}],"pagamentos":[{"descricao":"Comissão","favorecido":"Pessoa Um","categoria":"Comissões","valor":10,"vencimento":"2030-02-10","profissional_id":"20000000-0000-0000-0000-000000000001"}]}');
select pg_temp.falha($$update recebimentos set valor = 1 where data = '2030-01-10'$$, 'fechado');
select pg_temp.falha($$delete from recebimentos where data = '2030-01-10'$$, 'fechado');
select pg_temp.falha($$delete from recebimento_distribuicao where recebimento_id in (select id from recebimentos where data = '2030-01-10')$$, 'fechado');
select pg_temp.falha($$insert into despesas (descricao, categoria_id, valor, vencimento, pago_em, conta_id) select 'x', id, 1, '2030-01-20', '2030-01-20', '10000000-0000-0000-0000-000000000001' from categorias where nome = 'Limpeza'$$, 'fechado');
update recebimentos set observacao = 'completada depois' where data = '2030-01-10';
select unir_clientes('30000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001');
select pg_temp.igual('clientes unidos', (select count(*)::int from contratos where cliente_id = '30000000-0000-0000-0000-000000000002'), 2);
do $$ declare f uuid := (select id from fechamentos where competencia = '2030-01-01'); begin
  perform pg_temp.igual('pagamento gerado', (select count(*)::int from despesas where fechamento_id = f), 1);
  update despesas set pago_em = '2030-02-10', conta_id = '10000000-0000-0000-0000-000000000001' where fechamento_id = f;
  perform pg_temp.falha(format('select reabrir_mes(%L)', f), 'já pagos');
  update despesas set pago_em = null where fechamento_id = f;
  perform reabrir_mes(f);
  perform pg_temp.igual('reabrir apaga o pagamento', (select count(*)::int from despesas where fechamento_id = f), 0);
end $$;
select pg_temp.igual('auditoria registrou', (select count(*) > 5 from auditoria where usuario = '00000000-0000-0000-0000-00000000000b'), true);

-- leitura só lê; bloqueado e anônimo não veem nada
select pg_temp.entrar('00000000-0000-0000-0000-00000000000c');
select pg_temp.igual('leitura vê', (select count(*)::int from clientes where nome like 'Cliente Teste%'), 1);
select pg_temp.falha($$insert into clientes (nome) values ('x')$$, 'row-level security');
select pg_temp.entrar('00000000-0000-0000-0000-00000000000d');
select pg_temp.igual('bloqueado não vê', (select count(*)::int from clientes) + (select count(*)::int from v_titulos) + (select count(*)::int from v_receita_mes), 0);
set local role anon;
select pg_temp.falha('select * from clientes', 'permission denied');
select pg_temp.falha('select * from v_titulos', 'permission denied');
select pg_temp.falha($$select gerar_mes('2030-01-01')$$, 'permission denied');
reset role;
\echo 'Regras do banco: tudo certo.'
rollback;
