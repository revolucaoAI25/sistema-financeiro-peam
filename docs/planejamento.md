# Planejamento do sistema

## Ideia central

O escritório digitava o mesmo recebimento em cerca de dez lugares. Aqui ele entra **uma vez**, no cliente. O resto é consequência:

```
Contrato ──> parcelas a receber ──> recebimento ──┬─> livro da conta (espelho)
 (valor, dia,    (cobrança, nota,     (1 tela)     ├─> baixa da parcela e da nota
  distribuição)   boleto)                          ├─> receita do mês, por área
                                                   ├─> comissão de cada advogado e caixinhas
                                                   ├─> repasse ou indicação a pagar
                                                   └─> planilha da contabilidade
```

## Três jeitos de alimentar, à escolha

1. **Pelo extrato do mês** (o mais rápido): sobe o arquivo em *Subir arquivos*. O que já estava lançado é conciliado sozinho; para o resto, o sistema sugere cliente, conta ou despesa, e a pessoa confirma várias linhas de uma vez.
2. **Pelas planilhas que o escritório já usa**: receita, despesas ou lista de clientes. O que já está no sistema não duplica.
3. **Um a um**: *Lançar recebimento*, ou *Receber várias* e *Pagar várias* para lotes.

Os três se misturam. Regras da leitura do extrato:

- Formatos: OFX, PDF do Banco do Brasil, CSV e Excel. A mesma linha em dois formatos entra uma vez só.
- "Reconhecida" só quando nome e valor (ou documento) combinam; já vem marcada. "Parece ser" vem desmarcada. Nada vira recebimento ou despesa sem confirmação.
- Cada escolha feita à mão ensina o sistema para o próximo extrato.
- Tarifa bancária fica só no espelho da conta, como nas planilhas do escritório, e não reduz comissão.
- A planilha de despesas traz só a parte do escritório nas contas divididas, e o banco mostra o valor cheio. Por isso, no mês corrente, o extrato é o caminho indicado para despesas.

## O que foi pedido e onde está

| Pedido | Onde |
|---|---|
| Lançar uma vez só, por cliente | Lançar recebimento |
| Subir o extrato e o resto se atualizar | Subir arquivos, Extrato do banco |
| Achar qualquer coisa rápido | Buscar (Ctrl K); Ajuda com o passo a passo |
| Achar o cliente e ver contratos, pagamentos, notas, observações | Clientes, ficha com abas |
| Vários contratos por cliente e documentos anexados | Ficha do cliente |
| Mensal, parcelas, entrada, êxito, sucumbência, consulta, indicação | Contrato e recebimento |
| Quem está devendo, e se já foi cobrado | Contas a receber, Painel |
| Prefeituras: nota antes de receber, boleto, relatório e CND | Marcação no cliente; fila em Notas fiscais |
| Notas em aberto para a contabilidade | Notas fiscais, Excel |
| Regime de caixa; comissão só do que foi recebido | Receita do mês, Comissões |
| Percentual por advogado e caixinhas, com cotas que mudam no tempo | Contrato; Configurações > Caixinhas |
| "Regra de três" quando a sobra não cobre a distribuição | Comissões, cartão "Fator do mês" |
| Demonstrativo de cada advogado | Comissões, clicar no nome |
| Contas a pagar fixas e parceladas | Contas a pagar |
| Despesas divididas com o escritório parceiro e reembolso | Página com o nome do parceiro |
| Conta principal, conta de custas e dinheiro em espécie | Contas e caixa, Custas de clientes |
| Prestar contas ao cliente das custas | Custas de clientes |
| Espelho igual ao do banco | Extrato do banco, Contas e caixa |
| Receita do mês anterior contra despesas do mês | Resultado |
| Pacote mensal da contabilidade | Contabilidade, ZIP |
| WhatsApp e e-mail | Botões Cobrar/Enviar; automático opcional |
| Prazos e tarefas da rotina | Tarefas |
| Acesso remoto, vários usuários, saber quem mexeu | Login, papéis, Histórico de alterações |

## Regras de cálculo

- `base = (valor − repasses) × (1 − 15%) × (1 − 2%)`
- `comissão = base × percentual do contrato × fator do mês`
- `fator = mínimo entre 1 e (receita − despesas pagas) ÷ (50% da receita)`. Distribuição de lucros e dinheiro de terceiros não contam como despesa.
- O percentual já reduzido é arredondado em duas casas. Centavos só são arredondados no subtotal de cada pessoa.
- Imposto, reserva, parte da equipe e parte do parceiro mudam em Configurações, com mês de início. Meses anteriores não mudam.
- O administrador pode trocar o fator, mas precisa escrever o motivo.
- Fechar o mês grava o cálculo, cria os pagamentos e trava recebimentos e despesas pagas daquele mês. Reabrir só é possível se nada foi pago.

## Fora desta versão

- **Emitir a NFS-e**: é feita no Emissor Nacional. O sistema mostra os dados prontos para copiar, lê o XML da nota e controla numeração, PDF e envio. Emissão direta exige certificado digital A1 do escritório.
- **Gerar boleto e Pix pelo banco**: exige convênio de cobrança e credenciais de API do banco.
- **Baixar extrato sozinho**: hoje é por arquivo.
- **Gestão dos imóveis dos herdeiros**: possível segunda fase.

## Identidade visual

Segue o site do escritório: bordô `#610635`, beges `#efdac7` e `#e1bb98`, fonte Catamaran nos títulos e o símbolo de barras. As cores ficam em `src/app/globals.css`, e a marca em `src/componentes/marca.tsx`.
