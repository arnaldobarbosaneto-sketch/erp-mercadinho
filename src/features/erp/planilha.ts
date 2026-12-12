import { numero } from './format';

// Lê o que vem do Excel/Google Planilhas: células copiadas (separadas por tabulação) ou arquivo CSV (; ou ,).
// A primeira linha tem os nomes das colunas; os nomes aceitos estão em `colunas`.
export type Tipo = 'produtos' | 'clientes';

const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export const colunas: Record<Tipo, Record<string, string[]>> = {
  produtos: {
    nome: ['nome', 'produto', 'descricao'],
    codigo_barras: ['codigo', 'codigo de barras', 'cod barras', 'ean', 'gtin', 'cod'],
    categoria: ['categoria', 'grupo', 'secao', 'departamento'],
    unidade: ['unidade', 'un', 'und', 'medida'],
    preco_venda: ['preco', 'preco de venda', 'preco venda', 'venda', 'valor'],
    preco_custo: ['custo', 'preco de custo', 'preco custo'],
    estoque: ['estoque', 'quantidade', 'qtd', 'saldo'],
  },
  clientes: {
    nome: ['nome', 'cliente'],
    telefone: ['telefone', 'fone', 'celular', 'whatsapp', 'contato'],
    limite: ['limite', 'limite de fiado', 'limite fiado'],
    saldo: ['saldo', 'deve', 'divida', 'fiado', 'valor'],
  },
};
const numericos = new Set(['preco_venda', 'preco_custo', 'estoque', 'limite', 'saldo']);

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
  if (!reconhecidas.includes('nome')) erros.push('Falta a coluna "nome" na primeira linha.');
  if (tipo === 'produtos' && !reconhecidas.includes('preco_venda')) erros.push('Falta a coluna "preço" na primeira linha.');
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
