# Nota fiscal de consumidor (NFC-e)

A NFC-e sai pelo **programa para Windows** (versão 1.2 ou mais nova), direto na SEFAZ do RN, sem empresa no meio e sem custo por nota.

## O que cada loja precisa

1. **Certificado digital A1 (e-CNPJ)**, o arquivo `.pfx` com a senha. Compra-se numa certificadora (Serasa, Certisign, Valid, Soluti…) por cerca de R$ 150 a 250 por ano. O modelo A3 (cartão ou token) não serve.
2. **CNPJ e inscrição estadual** ativos no RN.
3. **Credenciamento para emitir NFC-e** na SEFAZ-RN (SET-RN). Normalmente quem pede é o contador.
4. Não precisa de CSC/token: o sistema usa o QR Code versão 3.

## Testar (homologação, sem valor fiscal)

1. Rode `db/migrations/018_nota_fiscal.sql` no SQL Editor do Supabase.
2. No computador do caixa, abra o programa e vá em **Ajustes → Nota fiscal (NFC-e)**.
3. Digite a senha do certificado e toque em **Escolher certificado**.
4. Preencha os dados da loja. O código IBGE de Natal é 2408102.
5. Escolha **Ambiente: Teste**, série 1, e toque em **Salvar** e depois em **Testar SEFAZ**. O esperado é "Serviço em operação".
6. Cadastre o **NCM** dos produtos, de um destes jeitos:
   - em **Produtos → editar → Dados fiscais**;
   - importando o XML da nota do fornecedor em **Compras → Nova entrada**, que preenche sozinho o NCM dos produtos que estiverem sem ele.
   - de uma vez por planilha, em **Mais → Importar → Dados fiscais (NCM)**: código de barras (ou nome) e NCM. Se o Excel tirar o zero da frente do NCM, o sistema põe de volta.
7. Faça uma venda. A nota sai sozinha e o botão **Imprimir nota fiscal** aparece.

Em homologação, o primeiro item da nota sai com o texto "NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL". A SEFAZ exige assim.

Teste também:

- tirar o cabo de internet e vender: a nota sai "sem internet". Ao voltar a internet ela é transmitida sozinha em até 5 minutos, ou na hora pelo botão **Notas fiscais → Transmitir**;
- **cancelar** uma nota (em até 30 minutos);
- **inutilizar** um número.

Se a SEFAZ rejeitar com o código **395** (endereço do QR Code), o RN mudou o endereço de consulta. Avise para trocar no sistema.

## Valendo (produção)

Depois do credenciamento e dos testes, volte em Ajustes, escolha **Ambiente: Valendo** e salve. A numeração da produção começa do 1 e é separada da de teste.

## Regras do dia a dia

- **Cada computador** que emite usa uma **série diferente**: caixa 1 = série 1, caixa 2 = série 2.
- Nota feita sem internet precisa chegar à SEFAZ em **até 24 horas**. O sistema avisa a partir de 20 horas.
- Cancelamento: em até 30 minutos depois da autorização.
- **XMLs do contador**: em Notas fiscais → XMLs do mês, salve numa pasta e mande ao contador. O banco também guarda uma cópia de cada nota.
- O certificado **vence uma vez por ano**. O sistema mostra a validade em vermelho no último mês.

## Limites desta versão

- Só para loja do **Simples Nacional ou MEI** (CSOSN). Regime normal (CST) não está pronto.
- Só RN.
- Ainda não imprime o "valor aproximado dos tributos" (Lei 12.741). Confira com o contador se a loja precisa.
- Reforma tributária (IBS/CBS): os campos novos vão ser obrigatórios na NFC-e a partir de 2027. Precisa de uma atualização antes disso.

## Tributos no cupom (Lei 12.741/2012) e QR Code com CSC (versão 1.2.4)
- **Tributos:** em Ajustes → Nota fiscal, escolha o .csv da tabela do IBPT do seu estado (deolhonoimposto.ibpt.org.br, com o CNPJ da loja). Cada item com NCM na tabela sai com o valor aproximado (`vTotTrib`), o total vai no `ICMSTot` e o texto "Trib aprox R$: … Federal, … Estadual e … Municipal. Fonte: IBPT …" no `infCpl` (Decreto 8.264). O cupom mostra "Informação dos Tributos Totais Incidentes (Lei Federal 12.741/2012)". A tabela vence a cada semestre: o Ajustes avisa.
- **QR Code com CSC:** com o ID e o código CSC da loja guardados em Ajustes → Nota fiscal, o QR sai na versão 2 (`chave|2|ambiente|idCSC|hash`, com variante de contingência), no mesmo endereço que o outro sistema da loja usa (`nfce.set.rn.gov.br`). Sem CSC, continua a versão 3.
