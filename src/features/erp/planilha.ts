import { numero } from './format';

// Lê o que vem do Excel/Google Planilhas: células copiadas (separadas por tabulação) ou arquivo CSV (; ou ,).
// A primeira linha tem os nomes das colunas; os nomes aceitos estão em `colunas`.
export type Tipo = 'produtos' | 'clientes' | 'fornecedores' | 'contas' | 'estoque' | 'custos' | 'fiscais' | 'vendas_antigas';

const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export const colunas: Record<Tipo, Record<string, string[]>> = {
  produtos: {
    nome: ['nome', 'produto', 'descricao', 'descricao do produto', 'nome do produto'],
    codigo_barras: ['codigo', 'codigo de barras', 'cod barras', 'ean', 'gtin', 'cod', 'cod de barras', 'codigo barras', 'ean13'],
    categoria: ['categoria', 'grupo', 'secao', 'departamento'],
    unidade: ['unidade', 'un', 'und', 'medida'],
    preco_venda: ['preco', 'preco de venda', 'preco venda', 'venda', 'valor', 'pr venda', 'valor venda', 'valor de venda'],
    preco_custo: ['custo', 'preco de custo', 'preco custo', 'pr custo', 'valor custo', 'custo unitario'],
    estoque: ['estoque', 'quantidade', 'qtd', 'saldo', 'estoque atual', 'qtd estoque', 'saldo estoque'],
    ncm: ['ncm', 'codigo ncm', 'ncm sh', 'classificacao fiscal', 'class fiscal'],
    cest: ['cest', 'codigo cest'],
    csosn: ['csosn', 'icms', 'cst csosn', 'csosn icms'],
  },
  clientes: {
    nome: ['nome', 'cliente'],
    telefone: ['telefone', 'fone', 'celular', 'whatsapp', 'contato'],
    limite: ['limite', 'limite de fiado', 'limite fiado'],
    saldo: ['saldo', 'deve', 'divida', 'fiado', 'valor'],
  },
  fornecedores: {
    nome: ['nome', 'fornecedor', 'razao social', 'nome fantasia', 'empresa'],
    documento: ['cnpj', 'cpf', 'documento', 'cnpj cpf', 'cpf cnpj'],
    telefone: ['telefone', 'fone', 'celular', 'whatsapp'],
    contato: ['contato', 'vendedor', 'representante'],
  },
  contas: {
    tipo: ['tipo', 'pagar receber', 'natureza'],
    descricao: ['descricao', 'conta', 'historico', 'nome'],
    valor: ['valor', 'valor total', 'total'],
    vencimento: ['vencimento', 'data de vencimento', 'vence', 'data vencimento'],
    categoria: ['categoria', 'plano de contas', 'grupo'],
    fornecedor: ['fornecedor', 'credor', 'favorecido'],
    pago_em: ['pago em', 'pagamento', 'data pagamento', 'data de pagamento', 'quitado em'],
  },
  estoque: {
    codigo_barras: ['codigo', 'codigo de barras', 'cod barras', 'ean', 'gtin', 'cod'],
    nome: ['nome', 'produto', 'descricao'],
    estoque: ['estoque', 'quantidade', 'qtd', 'saldo', 'contagem', 'estoque atual'],
  },
  custos: {
    codigo_barras: ['codigo', 'codigo de barras', 'cod barras', 'ean', 'gtin', 'cod'],
    nome: ['nome', 'produto', 'descricao'],
    preco_custo: ['custo', 'preco', 'preco de custo', 'valor', 'preco unitario', 'valor unitario'],
    preco_venda: ['preco de venda', 'venda', 'preco sugerido'],
  },
  fiscais: {
    codigo_barras: ['codigo', 'codigo de barras', 'cod barras', 'ean', 'gtin', 'cod'],
    nome: ['nome', 'produto', 'descricao'],
    ncm: ['ncm', 'codigo ncm', 'ncm sh', 'classificacao fiscal', 'class fiscal'],
    cest: ['cest', 'codigo cest'],
    csosn: ['csosn', 'icms', 'cst csosn', 'csosn icms'],
  },
  vendas_antigas: {
    dia: ['data', 'dia', 'data da venda', 'emissao', 'data emissao'],
    total: ['total', 'valor', 'valor total', 'total da venda', 'faturamento'],
    vendas: ['vendas', 'quantidade de vendas', 'cupons', 'qtd vendas'],
  },
};
const numericos = new Set(['preco_venda', 'preco_custo', 'estoque', 'limite', 'saldo', 'valor', 'total', 'vendas']);
// colunas sem as quais cada tipo não importa (uma lista = precisa de pelo menos uma delas)
const obrigatorias: Record<Tipo, [string[], string][]> = {
  produtos: [[['nome'], 'nome'], [['preco_venda'], 'preço']],
  clientes: [[['nome'], 'nome']],
  fornecedores: [[['nome'], 'nome do fornecedor']],
  contas: [[['descricao'], 'descrição'], [['valor'], 'valor'], [['vencimento'], 'vencimento']],
  estoque: [[['codigo_barras', 'nome'], 'código de barras ou nome'], [['estoque'], 'quantidade']],
  custos: [[['codigo_barras', 'nome'], 'código de barras ou nome'], [['preco_custo'], 'custo']],
  fiscais: [[['codigo_barras', 'nome'], 'código de barras ou nome'], [['ncm', 'cest', 'csosn'], 'ncm']],
  vendas_antigas: [[['dia'], 'data'], [['total'], 'total']],
};
export const exemplosPlanilha: Record<Tipo, string> = {
  produtos: 'nome;codigo de barras;categoria;unidade;preco;custo;estoque;ncm\nArroz Tipo 1 1kg;7896004000015;Mercearia;UN;6,49;4,80;24;10063021',
  clientes: 'nome;telefone;limite;saldo\nDona Maria;84 99999-0000;200;127,40',
  fornecedores: 'nome;cnpj;telefone;contato\nDistribuidora Exemplo;12.345.678/0001-90;84 3333-0000;Carlos',
  contas: 'tipo;descricao;valor;vencimento;categoria;fornecedor;pago em\npagar;Energia;321,50;10/01/2027;Energia;;\nreceber;Convênio;100,00;30/11/2026;;;30/11/2026',
  estoque: 'codigo de barras;nome;estoque\n7896004000015;Arroz Tipo 1 1kg;24',
  custos: 'codigo de barras;nome;custo;preco de venda\n7896004000015;Arroz Tipo 1 1kg;4,95;',
  fiscais: 'codigo de barras;nome;ncm;cest;csosn\n7896004000015;Arroz Tipo 1 1kg;10063021;;102\n7894900011517;Refrigerante 2L;22021000;0300700;500',
  vendas_antigas: 'data;total;vendas\n01/11/2026;1.523,40;87\n02/11/2026;1.210,00;70',
};

function separar(texto: string): string[][] {
  const linhas = texto.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim());
  if (linhas.length === 0) return [];
  const cab = linhas[0];
  const sep = cab.includes('\t') ? '\t' : (cab.match(/;/g)?.length ?? 0) >= (cab.match(/,/g)?.length ?? 0) ? ';' : ',';
  return linhas.map((linha) => {
    const cels: string[] = [];
    let atual = '';
    let aspas = false;
    for (let i = 0; i < linha.length; i++) {
      const c = linha[i];
      if (c === '"' && aspas && linha[i + 1] === '"') {
        atual += '"';
        i++;
      } else if (c === '"') aspas = !aspas;
      else if (c === sep && !aspas) {
        cels.push(atual);
        atual = '';
      } else atual += c;
    }
    cels.push(atual);
    return cels.map((x) => x.trim());
  });
}

export type Leitura = { linhas: Record<string, string | number>[]; reconhecidas: string[]; erros: string[] };

export function lerPlanilha(texto: string, tipo: Tipo): Leitura {
  const [cab, ...dados] = separar(texto);
  if (!cab) return { linhas: [], reconhecidas: [], erros: ['Cole as células ou escolha um arquivo CSV.'] };
  const mapa = cab.map((c) => Object.entries(colunas[tipo]).find(([, nomes]) => nomes.includes(norm(c)))?.[0]);
  const reconhecidas = mapa.filter((x): x is string => !!x);
  const erros: string[] = [];
  for (const [opcoes, rotulo] of obrigatorias[tipo]) if (!opcoes.some((o) => reconhecidas.includes(o))) erros.push(`Falta a coluna "${rotulo}" na primeira linha.`);
  const linhas = dados.flatMap((cels, i) => {
    const linha: Record<string, string | number> = { linha: i + 2 };
    mapa.forEach((chave, j) => {
      const v = cels[j]?.trim();
      if (!chave || !v) return;
      if (!numericos.has(chave)) return void (linha[chave] = v);
      const n = numero(v);
      if (Number.isFinite(n)) linha[chave] = n;
      else erros.push(`Linha ${i + 2}: "${v}" não é um número`);
    });
    return Object.keys(linha).length > 1 ? [linha] : [];
  });
  return { linhas, reconhecidas, erros };
}
