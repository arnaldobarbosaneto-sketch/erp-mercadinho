// Perguntas frequentes: aparecem no site (perguntas.html) e na Ajuda dentro do sistema. {dias} = dias do teste grátis.
export const PERGUNTAS: [string, string][] = [
  ['Preciso de internet para vender?', 'Não. Se a internet cair, o caixa continua vendendo e guarda as vendas no aparelho. Quando a conexão volta, tudo é enviado sozinho. A nota fiscal sai em contingência e é transmitida depois.'],
  ['O sistema emite nota fiscal?', 'Sim, a NFC-e (cupom fiscal eletrônico), direto na SEFAZ pelo programa do Windows, sem cobrança por nota. Está no plano PDV + Nota fiscal. A loja precisa do certificado digital A1 e de estar credenciada para NFC-e na SEFAZ do estado. Hoje a emissão está em uso no Rio Grande do Norte; para outros estados, fale com a gente.'],
  ['Funciona no celular?', 'Sim. O dono acompanha vendas, estoque e fiado pelo celular, e dá para vender por ele também, usando a câmera como leitor de código de barras. Pode ser instalado como aplicativo na tela inicial.'],
  ['Que equipamentos eu preciso?', 'Um computador com Windows ou um celular. Leitor de código de barras USB, impressora térmica de cupom e balança (Toledo, Filizola, Urano ou com etiqueta de código de barras) são opcionais.'],
  ['Como funciona o teste grátis?', 'Você cria a conta, escolhe o ramo da loja e usa tudo por {dias} dias, sem cartão de crédito. Depois escolhe um plano.'],
  ['Como eu pago a mensalidade?', 'Por Pix, dentro do próprio sistema, em Ajustes → Assinatura. Dá para pagar 1, 3, 6 ou 12 meses de uma vez.'],
  ['E se eu atrasar?', 'O sistema avisa alguns dias antes de vencer. Depois do vencimento ainda há um prazo com aviso; passado esse prazo, fica só para consulta até o pagamento ser confirmado. Uma venda em andamento nunca é interrompida.'],
  ['Posso levar meus dados se sair?', 'Sim. Em Exportar e backup você baixa produtos, clientes, vendas e financeiro em planilha a qualquer momento.'],
  ['Já tenho produtos cadastrados em outro sistema. Perco tudo?', 'Não. Dá para importar produtos, clientes, fornecedores e o fiado de uma planilha, e o sistema já vem com mais de 40 mil produtos com nome e código de barras.'],
  ['Tenho mais de uma loja. Serve?', 'Serve. Todas as lojas ficam na mesma conta, cada uma com seu estoque e caixa, e o painel mostra o resultado de todas. A mensalidade é por loja.'],
];

// só dentro do sistema: como fazer as coisas do dia a dia
export const PERGUNTAS_DO_SISTEMA: [string, string][] = [
  ['Como mando as notas para o contador?', 'Em Exportar e backup. Em "Acesso do contador" você gera uma senha e manda para ele: o contador baixa sozinho os XMLs do mês na Área do contador. Em "Pacote do contador" você mesmo baixa ou envia as notas e as planilhas do mês.'],
  ['Como coloco um funcionário no caixa?', 'Em Equipe, toque em convidar, escreva o nome e mande o convite pelo WhatsApp. O funcionário cria a senha dele e entra só nas telas do caixa.'],
  ['Como desfaço uma venda?', 'Em Vendas, abra a venda e toque em Devolver itens. Dá para devolver tudo ou só alguns produtos; o estoque e o caixa se ajustam sozinhos.'],
  ['Como instalo no celular?', 'No Android, toque em Instalar na faixa que aparece no topo (ou no menu do Chrome, em Instalar app). No iPhone, abra no Safari, toque em Compartilhar e depois em Adicionar à Tela de Início.'],
];
