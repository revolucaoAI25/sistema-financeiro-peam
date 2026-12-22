# Sistema financeiro para escritório de advocacia

Contratos, contas a receber e a pagar, notas, conciliação bancária, comissões e pacote da contabilidade. Next.js na Vercel, banco e login no Supabase.

O que faz e por quê: [docs/planejamento.md](docs/planejamento.md).

> Nunca suba planilhas, extratos ou dados de clientes para este repositório. Planilhas `.xls/.xlsx`, `.ofx` e a pasta `dados/` já são ignoradas pelo git.

## Colocar no ar

1. **Supabase**: crie um projeto na região São Paulo. Em *SQL Editor*, rode em ordem os arquivos de `supabase/migrations/` (ou `npx supabase link` e `npx supabase db push`). Em *Authentication > Sign In*, desligue o cadastro aberto (*Allow new users to sign up*).
2. **Vercel**: importe o repositório e preencha as variáveis de `.env.example`. As três do Supabase e `CRON_SECRET` são obrigatórias; WhatsApp e e-mail são opcionais.
3. **Primeiro acesso**: no computador, copie `.env.example` para `.env.local`, preencha e rode

   ```bash
   npm install
   ```

   ```bash
   npm run criar-admin -- email@exemplo.com "Nome" "senha com 10 ou mais caracteres"
   ```

   Os demais usuários são criados em Configurações > Usuários.

A rotina diária (`/api/rotina`, 8h de Brasília) cria parcelas, despesas fixas e tarefas do mês. Só envia mensagens se isso for ligado em Configurações.

## WhatsApp e e-mail (opcional)

Sem configurar nada, os botões *Cobrar* e *Enviar* já abrem a mensagem pronta no WhatsApp ou no e-mail. Para o sistema enviar sozinho, com anexos, preencha na Vercel e publique de novo:

- **WhatsApp** (Evolution API): crie uma instância só para o escritório, leia o QR code com o celular que vai enviar e preencha `EVOLUTION_URL`, `EVOLUTION_INSTANCIA` e `EVOLUTION_CHAVE`.
- **E-mail**: `SMTP_HOST`, `SMTP_PORTA`, `SMTP_USUARIO`, `SMTP_SENHA` e `SMTP_REMETENTE` da caixa do escritório. Google e Microsoft pedem senha de aplicativo.

Teste com um cadastro que tenha o seu próprio contato antes de ligar o envio automático em Configurações.

## Carga inicial

Junte numa pasta fora do repositório as planilhas de receita e de despesas (em `.xlsx`) e um `base.json` no modelo de [docs/base.exemplo.json](docs/base.exemplo.json).

```bash
npm run importar -- /caminho/da/pasta --simular
```

```bash
npm run importar -- /caminho/da/pasta
```

O importador lista o que precisa ser conferido. Pode rodar de novo: meses já importados são pulados.

## Desenvolvimento

```bash
npm run dev
```

```bash
npm run verificar
```

Regras do banco (travas, permissões, estornos), num banco de desenvolvimento:

```bash
psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/regras.sql
```

- `src/lib/calculo.ts`: motor de comissões, sem dependência de banco
- `supabase/migrations/*_regras.sql`: operações em transação, livro automático, travas e permissões
- `src/lib/planilhas/`: leitura, carga e geração de arquivos Excel
- `src/lib/extrato.ts` e `src/lib/propostas.ts`: leitura do extrato e sugestão do que é cada linha
- `src/lib/subir.ts`: central de arquivos
