// Ramos de comércio: o ramo escolhido no cadastro ajusta menu, barra de baixo, tela inicial,
// primeiros passos e produtos de exemplo. Tudo continua mudável em Ajustes.
import type { Bloco } from './aparencia';

export const segmentos = {
  mercadinho: {
    nome: 'Mercadinho',
    descricao: 'Mercearia, minimercado e supermercado de bairro',
    ocultar: [],
    pdv: 'lista',
    barra: ['/painel', '/vender', '/produtos', '/caixa'],
    inicio: ['/vender', '/painel', '/caixa', '/produtos', '/fiado', '/vendas', '/compras', '/promocoes'],
    passos: [
      { titulo: 'Ligue o leitor de código de barras', texto: 'No Vender, é só bipar: o produto entra no carrinho.', to: '/vender' },
      { titulo: 'Combine o fiado com limite', texto: 'Cada cliente tem um limite e o sistema avisa quem está devendo.', to: '/fiado' },
    ],
    emBreve: null,
    exemplos: [
      ['Arroz tipo 1 1kg', 'Mercearia', 'UN', 6.49, 4.8],
      ['Feijão carioca 1kg', 'Mercearia', 'UN', 8.99, 6.7],
      ['Óleo de soja 900ml', 'Mercearia', 'UN', 7.49, 5.6],
      ['Açúcar cristal 1kg', 'Mercearia', 'UN', 4.99, 3.6],
      ['Café torrado 250g', 'Mercearia', 'UN', 9.79, 7.2],
      ['Leite integral 1L', 'Laticínios', 'UN', 5.49, 4.1],
      ['Refrigerante 2L', 'Bebidas', 'UN', 9.99, 6.9],
      ['Sabão em pó 800g', 'Limpeza', 'UN', 12.9, 9.2],
      ['Papel higiênico 4 rolos', 'Higiene', 'UN', 6.99, 4.9],
      ['Pão francês', 'Padaria', 'KG', 15.9, 9],
    ],
  },
  padaria: {
    nome: 'Padaria',
    descricao: 'Pães, bolos, salgados e frios',
    ocultar: ['/etiquetas'],
    pdv: 'grade',
    barra: ['/vender', '/caixa', '/produtos', '/painel'],
    inicio: ['/vender', '/caixa', '/produtos', '/painel', '/fiado', '/compras', '/promocoes', '/vendas'],
    passos: [
      { titulo: 'Ligue a balança', texto: 'Pão e frios por quilo: o caixa lê o peso da balança ou da etiqueta.', to: '/ajustes' },
      { titulo: 'Toque no produto para vender', texto: 'O caixa mostra os produtos em quadros: toque no pão em vez de procurar.', to: '/vender' },
    ],
    emBreve: null,
    exemplos: [
      ['Pão francês', 'Pães', 'KG', 15.9, 8.5],
      ['Pão de forma', 'Pães', 'UN', 8.9, 5.8],
      ['Pão doce', 'Pães', 'UN', 2.5, 1],
      ['Bolo de milho (fatia)', 'Bolos', 'UN', 4.5, 2],
      ['Coxinha', 'Salgados', 'UN', 5, 2.2],
      ['Sonho', 'Doces', 'UN', 4.5, 1.9],
      ['Café com leite', 'Bebidas', 'UN', 4, 1.2],
      ['Presunto', 'Frios', 'KG', 39.9, 28],
      ['Queijo mussarela', 'Frios', 'KG', 44.9, 32],
    ],
  },
  acougue: {
    nome: 'Açougue e hortifrúti',
    descricao: 'Carnes, frango, frutas e verduras por quilo',
    ocultar: ['/etiquetas'],
    pdv: 'grade',
    barra: ['/vender', '/caixa', '/produtos', '/painel'],
    inicio: ['/vender', '/caixa', '/produtos', '/painel', '/compras', '/fiado', '/promocoes', '/vendas'],
    passos: [
      { titulo: 'Ligue a balança', texto: 'Venda por quilo com o peso lido da balança ou da etiqueta impressa.', to: '/ajustes' },
      { titulo: 'Controle a validade', texto: 'Na entrada de mercadoria, informe a validade: o painel avisa o que está vencendo.', to: '/compras' },
    ],
    emBreve: null,
    exemplos: [
      ['Carne moída', 'Bovinos', 'KG', 39.9, 29],
      ['Picanha', 'Bovinos', 'KG', 79.9, 58],
      ['Frango inteiro', 'Aves', 'KG', 13.99, 9.8],
      ['Linguiça toscana', 'Suínos', 'KG', 24.9, 17],
      ['Costela suína', 'Suínos', 'KG', 29.9, 21],
      ['Tomate', 'Hortifrúti', 'KG', 7.99, 4.5],
      ['Batata', 'Hortifrúti', 'KG', 5.99, 3.2],
      ['Banana prata', 'Frutas', 'KG', 6.49, 3.8],
      ['Alface', 'Hortifrúti', 'UN', 3.5, 1.5],
    ],
  },
  bebidas: {
    nome: 'Depósito de bebidas',
    descricao: 'Distribuidora, adega e loja de conveniência',
    ocultar: [],
    pdv: 'lista',
    barra: ['/vender', '/caixa', '/produtos', '/painel'],
    inicio: ['/vender', '/caixa', '/produtos', '/atacado', '/compras', '/sugestao', '/painel', '/vendas'],
    passos: [
      { titulo: 'Preço de atacado para bares', texto: 'Uma tabela de preço especial para quem compra em quantidade.', to: '/atacado' },
      { titulo: 'Saiba o que comprar', texto: 'O sistema sugere o pedido pelo giro de cada bebida e manda pelo WhatsApp.', to: '/sugestao' },
    ],
    emBreve: null,
    exemplos: [
      ['Cerveja lata 350ml', 'Cervejas', 'UN', 4.29, 3.1],
      ['Cerveja long neck 330ml', 'Cervejas', 'UN', 6.99, 4.9],
      ['Fardo cerveja 12 latas', 'Cervejas', 'UN', 47.9, 36],
      ['Refrigerante 2L', 'Refrigerantes', 'UN', 9.99, 6.9],
      ['Água mineral 500ml', 'Águas', 'UN', 2.5, 1.1],
      ['Energético 473ml', 'Energéticos', 'UN', 10.9, 7.5],
      ['Cachaça 1L', 'Destilados', 'UN', 24.9, 16],
      ['Gelo 5kg', 'Gelo e carvão', 'UN', 12, 6],
      ['Carvão 4kg', 'Gelo e carvão', 'UN', 22.9, 15],
    ],
  },
  roupas: {
    nome: 'Roupas e calçados',
    descricao: 'Moda, calçados e acessórios',
    ocultar: ['/atacado'],
    pdv: 'lista',
    barra: ['/vender', '/produtos', '/fiado', '/painel'],
    inicio: ['/vender', '/produtos', '/fiado', '/mensagens', '/etiquetas', '/promocoes', '/painel', '/vendas'],
    passos: [
      { titulo: 'Crediário com limite', texto: 'Venda a prazo pelo Fiado, com limite por cliente e cobrança pelo WhatsApp.', to: '/fiado' },
      { titulo: 'Etiquetas com código de barras', texto: 'Imprima as etiquetas das peças e venda bipando.', to: '/etiquetas' },
    ],
    emBreve: 'Grade de tamanho e cor para cada peça',
    exemplos: [
      ['Camiseta básica', 'Camisetas', 'UN', 49.9, 22],
      ['Calça jeans', 'Calças', 'UN', 129.9, 62],
      ['Bermuda', 'Bermudas', 'UN', 79.9, 38],
      ['Vestido', 'Vestidos', 'UN', 119.9, 55],
      ['Tênis casual', 'Calçados', 'UN', 199.9, 110],
      ['Sandália', 'Calçados', 'UN', 69.9, 32],
      ['Meia', 'Acessórios', 'UN', 12.9, 5],
      ['Boné', 'Acessórios', 'UN', 49.9, 20],
    ],
  },
  lanchonete: {
    nome: 'Lanchonete',
    descricao: 'Lanches, salgados, açaí e bebidas',
    ocultar: ['/etiquetas', '/atacado', '/inventario', '/sugestao'],
    pdv: 'grade',
    barra: ['/vender', '/caixa', '/vendas', '/painel'],
    inicio: ['/vender', '/caixa', '/vendas', '/produtos', '/painel', '/compras', '/financeiro', '/promocoes'],
    passos: [
      { titulo: 'Toque no lanche para vender', texto: 'O caixa mostra o cardápio em quadros: um toque e o item entra no pedido.', to: '/vender' },
      { titulo: 'Acompanhe o custo', texto: 'Lance as compras de insumos e veja o lucro de verdade no Financeiro.', to: '/financeiro' },
    ],
    emBreve: 'Comanda por mesa e pedido para a cozinha',
    exemplos: [
      ['X-burguer', 'Lanches', 'UN', 18, 7.5],
      ['X-tudo', 'Lanches', 'UN', 26, 11],
      ['Misto quente', 'Lanches', 'UN', 9, 3.5],
      ['Coxinha', 'Salgados', 'UN', 6, 2.2],
      ['Pastel', 'Salgados', 'UN', 8, 3],
      ['Batata frita (porção)', 'Porções', 'UN', 22, 8],
      ['Suco natural 500ml', 'Bebidas', 'UN', 9, 3],
      ['Refrigerante lata', 'Bebidas', 'UN', 6, 3.2],
      ['Açaí 500ml', 'Sobremesas', 'UN', 18, 8],
    ],
  },
  petshop: {
    nome: 'Pet shop',
    descricao: 'Rações, acessórios e cuidados para pets',
    ocultar: ['/atacado'],
    pdv: 'lista',
    barra: ['/vender', '/produtos', '/fiado', '/painel'],
    inicio: ['/vender', '/produtos', '/fiado', '/mensagens', '/compras', '/painel', '/vendas', '/promocoes'],
    passos: [
      { titulo: 'Ração a granel', texto: 'Cadastre a ração por quilo e venda o peso certo pela balança.', to: '/produtos' },
      { titulo: 'Lembre os clientes', texto: 'Mensagens prontas de aniversário e ofertas pelo WhatsApp.', to: '/mensagens' },
    ],
    emBreve: 'Agenda de banho e tosa',
    exemplos: [
      ['Ração cão adulto 15kg', 'Rações', 'UN', 159.9, 115],
      ['Ração gato 1kg', 'Rações', 'UN', 24.9, 16],
      ['Ração a granel', 'Rações', 'KG', 14.9, 9.5],
      ['Areia sanitária 4kg', 'Higiene', 'UN', 19.9, 12],
      ['Antipulgas', 'Saúde', 'UN', 49.9, 30],
      ['Petisco', 'Petiscos', 'UN', 12.9, 7],
      ['Brinquedo mordedor', 'Acessórios', 'UN', 19.9, 8],
      ['Coleira', 'Acessórios', 'UN', 29.9, 12],
    ],
  },
} as const satisfies Record<
  string,
  {
    nome: string;
    descricao: string;
    ocultar: readonly string[];
    pdv: 'lista' | 'grade';
    barra: readonly [string, string, string, string];
    inicio: readonly string[];
    passos: readonly { titulo: string; texto: string; to: string }[];
    emBreve: string | null;
    exemplos: readonly (readonly [string, string, 'UN' | 'KG', number, number])[];
  }
>;

export type Segmento = keyof typeof segmentos;
export const listaSegmentos = Object.keys(segmentos) as Segmento[];
export const ehSegmento = (v: unknown): v is Segmento => typeof v === 'string' && v in segmentos;

const cores = ['marca', '#1D4ED8', '#15803D', '#C2410C', '#6D28D9', '#0F766E', '#A16207', '#BE185D'];

// o que a escolha do ramo grava na aparência da conta
export function perfilDoSegmento(s: Segmento) {
  const p = segmentos[s];
  return {
    segmento: s,
    ocultas: [...p.ocultar] as string[],
    barra: [...p.barra] as string[],
    inicio: p.inicio.map((to, i): Bloco => ({ to, cor: cores[i % cores.length] })),
  };
}

// linhas no formato da importação de produtos (sem código de barras: são exemplos)
export const exemplosDoSegmento = (s: Segmento) =>
  segmentos[s].exemplos.map(([nome, categoria, unidade, preco_venda, preco_custo], i) => ({ linha: i + 2, nome, categoria, unidade, preco_venda, preco_custo }));
