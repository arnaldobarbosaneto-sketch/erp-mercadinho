import { Archive, BadgePercent, Barcode, Calculator, ChartColumn, ListChecks, Settings, Factory, FileUp, Landmark, House, LayoutDashboard, Package, Receipt, ScanBarcode, ShoppingBasket, ShoppingCart, Store, Tag, Truck, UsersRound, Wallet, ShieldCheck, Bell, Sparkles, CreditCard, Target, Clock, Megaphone, MessageCircle, Contact, FileText } from 'lucide-react';

// A barra de baixo do celular tem 4 destes (escolhidos em Ajustes); o resto fica em "Mais".
export const nav = [
  { to: '/inicio', grupo: 'Operação', label: 'Início', descricao: 'Seus atalhos em blocos', icon: House },
  { to: '/painel', grupo: 'Operação', label: 'Painel', descricao: 'Faturamento, vendas e avisos', icon: LayoutDashboard },
  { to: '/vender', grupo: 'Operação', label: 'Vender', descricao: 'PDV: bipe, busque e finalize', icon: ShoppingBasket },
  { to: '/produtos', grupo: 'Estoque e compras', label: 'Produtos', descricao: 'Cadastro, preços e estoque', icon: Package },
  { to: '/caixa', grupo: 'Operação', label: 'Caixa', descricao: 'Abrir, sangria e fechar', icon: Wallet },
  { to: '/vendas', grupo: 'Operação', label: 'Vendas', icon: Receipt, descricao: 'Vendas do dia, comprovante e devolução' },
  { to: '/notas', grupo: 'Operação', label: 'Notas fiscais', icon: FileText, descricao: 'NFC-e: imprimir, transmitir, cancelar e XML do contador' },
  { to: '/fiado', grupo: 'Clientes', label: 'Fiado', icon: UsersRound, descricao: 'Clientes, saldos e recebimentos' },
  { to: '/financeiro', grupo: 'Financeiro', label: 'Financeiro', icon: Landmark, descricao: 'Contas, fluxo de caixa e resultado do mês' },
  { to: '/alertas', grupo: 'Operação', label: 'Alertas', icon: Bell, descricao: 'O que precisa da sua atenção agora' },
  { to: '/analises', grupo: 'Financeiro', label: 'Análises', icon: Sparkles, descricao: '45 relatórios, previsões e sugestões de preço e estoque' },
  { to: '/bancos', grupo: 'Financeiro', label: 'Bancos e cartões', icon: CreditCard, descricao: 'Saldos, agenda do cartão, empréstimos e impostos' },
  { to: '/orcamento', grupo: 'Financeiro', label: 'Orçamento e metas', icon: Target, descricao: 'Orçado × gasto, metas de venda e resultado mês a mês' },
  { to: '/relatorios', grupo: 'Financeiro', label: 'Relatórios', icon: ChartColumn, descricao: 'Curva ABC, parados, lucro, ponto de equilíbrio e previsão' },
  { to: '/extrato', grupo: 'Financeiro', label: 'Extrato do banco', icon: Landmark, descricao: 'Importar o .ofx e conferir com as contas' },
  { to: '/precos', grupo: 'Preços', label: 'Preços', icon: Calculator, descricao: 'Reajuste em massa e calculadora de preço' },
  { to: '/etiquetas', grupo: 'Estoque e compras', label: 'Etiquetas de gôndola', icon: Barcode, descricao: 'Imprimir preço com código de barras' },
  { to: '/atacado', grupo: 'Preços', label: 'Preço de atacado', icon: BadgePercent, descricao: 'Tabelas especiais para lanchonetes e revendedores' },
  { to: '/promocoes', grupo: 'Preços', label: 'Promoções', icon: Tag, descricao: 'Preço promocional, atacado e leve X pague Y' },
  { to: '/compras', grupo: 'Estoque e compras', label: 'Compras', icon: Truck, descricao: 'Entrada de mercadoria e validade' },
  { to: '/sugestao', grupo: 'Estoque e compras', label: 'O que comprar', icon: ShoppingCart, descricao: 'Sugestão de compra e pedido pelo WhatsApp' },
  { to: '/inventario', grupo: 'Estoque e compras', label: 'Inventário', icon: ScanBarcode, descricao: 'Contar o estoque pela câmera ou leitor' },
  { to: '/fornecedores', grupo: 'Estoque e compras', label: 'Fornecedores', icon: Factory, descricao: 'Cadastro de fornecedores' },
  { to: '/exportar', grupo: 'Sistema', label: 'Exportar e backup', icon: Archive, descricao: 'Pacote do contador e cópia de tudo' },
  { to: '/importar', grupo: 'Sistema', label: 'Importar planilha', icon: FileUp, descricao: 'Trazer produtos e clientes do Excel' },
  { to: '/checklist', grupo: 'Equipe', label: 'Checklist da loja', icon: ListChecks, descricao: 'Tarefas de abrir, fechar e da semana' },
  { to: '/pessoal', grupo: 'Equipe', label: 'Pessoal', icon: Contact, descricao: 'Ponto, escala, folgas, vales, folha e desempenho' },
  { to: '/ponto', grupo: 'Equipe', label: 'Meu ponto', icon: Clock, descricao: 'Bater o ponto e ver as horas do mês' },
  { to: '/mural', grupo: 'Equipe', label: 'Mural', icon: Megaphone, descricao: 'Comunicados, tarefas e livro de ocorrências' },
  { to: '/mensagens', grupo: 'Clientes', label: 'Mensagens', icon: MessageCircle, descricao: 'Aniversários, cobranças e ofertas pelo WhatsApp' },
  { to: '/equipe', grupo: 'Equipe', label: 'Equipe', icon: ShieldCheck, descricao: 'Caixas, convites, limite de desconto e quem fez o quê' },
  { to: '/lojas', grupo: 'Sistema', label: 'Lojas', icon: Store, descricao: 'Suas lojas, vitrine na internet e a loja deste aparelho' },
  { to: '/ajustes', grupo: 'Sistema', label: 'Ajustes', icon: Settings, descricao: 'Cores, logo, barra de baixo, letra, PIN e balança' },
] as const;

export const rotasNav = nav.map((n) => n.to);
export const grupos = ['Operação', 'Clientes', 'Estoque e compras', 'Preços', 'Financeiro', 'Equipe', 'Sistema'] as const;
