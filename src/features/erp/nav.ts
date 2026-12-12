import { Archive, BadgePercent, Barcode, Calculator, ChartColumn, ListChecks, Settings, Factory, FileUp, Landmark, House, LayoutDashboard, Package, Receipt, ScanBarcode, ShoppingBasket, ShoppingCart, Store, Tag, Truck, UsersRound, Wallet, ShieldCheck, Bell, Sparkles, CreditCard, Target, Clock, Megaphone, MessageCircle, Contact } from 'lucide-react';

// A barra de baixo do celular tem 4 destes (escolhidos em Ajustes); o resto fica em "Mais".
export const nav = [
  { to: '/inicio', label: 'Início', descricao: 'Seus atalhos em blocos', icon: House },
  { to: '/painel', label: 'Painel', descricao: 'Faturamento, vendas e avisos', icon: LayoutDashboard },
  { to: '/vender', label: 'Vender', descricao: 'PDV: bipe, busque e finalize', icon: ShoppingBasket },
  { to: '/produtos', label: 'Produtos', descricao: 'Cadastro, preços e estoque', icon: Package },
  { to: '/caixa', label: 'Caixa', descricao: 'Abrir, sangria e fechar', icon: Wallet },
  { to: '/vendas', label: 'Vendas', icon: Receipt, descricao: 'Vendas do dia, comprovante e devolução' },
  { to: '/fiado', label: 'Fiado', icon: UsersRound, descricao: 'Clientes, saldos e recebimentos' },
  { to: '/financeiro', label: 'Financeiro', icon: Landmark, descricao: 'Contas, fluxo de caixa e resultado do mês' },
  { to: '/alertas', label: 'Alertas', icon: Bell, descricao: 'O que precisa da sua atenção agora' },
  { to: '/analises', label: 'Análises', icon: Sparkles, descricao: '45 relatórios, previsões e sugestões de preço e estoque' },
  { to: '/bancos', label: 'Bancos e cartões', icon: CreditCard, descricao: 'Saldos, agenda do cartão, empréstimos e impostos' },
  { to: '/orcamento', label: 'Orçamento e metas', icon: Target, descricao: 'Orçado × gasto, metas de venda e resultado mês a mês' },
  { to: '/relatorios', label: 'Relatórios', icon: ChartColumn, descricao: 'Curva ABC, parados, lucro, ponto de equilíbrio e previsão' },
  { to: '/extrato', label: 'Extrato do banco', icon: Landmark, descricao: 'Importar o .ofx e conferir com as contas' },
  { to: '/precos', label: 'Preços', icon: Calculator, descricao: 'Reajuste em massa e calculadora de preço' },
  { to: '/etiquetas', label: 'Etiquetas de gôndola', icon: Barcode, descricao: 'Imprimir preço com código de barras' },
  { to: '/atacado', label: 'Preço de atacado', icon: BadgePercent, descricao: 'Tabelas especiais para lanchonetes e revendedores' },
  { to: '/promocoes', label: 'Promoções', icon: Tag, descricao: 'Preço promocional, atacado e leve X pague Y' },
  { to: '/compras', label: 'Compras', icon: Truck, descricao: 'Entrada de mercadoria e validade' },
  { to: '/sugestao', label: 'O que comprar', icon: ShoppingCart, descricao: 'Sugestão de compra e pedido pelo WhatsApp' },
  { to: '/inventario', label: 'Inventário', icon: ScanBarcode, descricao: 'Contar o estoque pela câmera ou leitor' },
  { to: '/fornecedores', label: 'Fornecedores', icon: Factory, descricao: 'Cadastro de fornecedores' },
  { to: '/exportar', label: 'Exportar e backup', icon: Archive, descricao: 'Pacote do contador e cópia de tudo' },
  { to: '/importar', label: 'Importar planilha', icon: FileUp, descricao: 'Trazer produtos e clientes do Excel' },
  { to: '/checklist', label: 'Checklist da loja', icon: ListChecks, descricao: 'Tarefas de abrir, fechar e da semana' },
  { to: '/pessoal', label: 'Pessoal', icon: Contact, descricao: 'Ponto, escala, folgas, vales, folha e desempenho' },
  { to: '/ponto', label: 'Meu ponto', icon: Clock, descricao: 'Bater o ponto e ver as horas do mês' },
  { to: '/mural', label: 'Mural', icon: Megaphone, descricao: 'Comunicados, tarefas e livro de ocorrências' },
  { to: '/mensagens', label: 'Mensagens', icon: MessageCircle, descricao: 'Aniversários, cobranças e ofertas pelo WhatsApp' },
  { to: '/equipe', label: 'Equipe', icon: ShieldCheck, descricao: 'Caixas, convites, limite de desconto e quem fez o quê' },
  { to: '/lojas', label: 'Lojas', icon: Store, descricao: 'Suas lojas, vitrine na internet e a loja deste aparelho' },
  { to: '/ajustes', label: 'Ajustes', icon: Settings, descricao: 'Cores, logo, barra de baixo, letra, PIN e balança' },
] as const;

export const rotasNav = nav.map((n) => n.to);
