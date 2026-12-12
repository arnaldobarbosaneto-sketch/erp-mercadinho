// Acesso ao banco direto do navegador. Quem protege os dados é o próprio banco:
// RLS (cada um só vê o que é seu) e as funções RPC (venda, caixa, estoque e fiado só mudam por elas).
import { supabase } from '@/lib/supabase';
import type { Cliente, Fornecedor, Loja, Painel, Produto, Resumo } from './model';

type Resposta = { data: unknown; error: { message: string; code?: string } | null };

function ou<R extends Resposta>(r: R): NonNullable<R['data']> {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<R['data']>;
}

// O PostgREST devolve no máximo 1000 linhas por pedido.
async function todas<R extends Resposta>(pagina: (de: number, ate: number) => PromiseLike<R>): Promise<NonNullable<R['data']>> {
  const linhas: unknown[] = [];
  for (let de = 0; ; de += 1000) {
    const parte = (ou(await pagina(de, de + 999)) ?? []) as unknown[];
    linhas.push(...parte);
    if (parte.length < 1000) return linhas as NonNullable<R['data']>;
  }
}

const comoEscrita = <R extends Resposta>(r: R) => ({
  data: (r.data ?? null) as NonNullable<R['data']> | null,
  error: r.error?.message ?? null,
});

// ---------- leituras ----------

// Toda conta precisa de ao menos uma loja: a primeira é criada aqui.
export async function getLojas(): Promise<Loja[]> {
  const lojas = ou(await supabase.from('lojas').select('*').order('criado_em'));
  if (lojas.length > 0) return lojas;
  return [ou(await supabase.from('lojas').insert({ nome: 'Loja principal' }).select().single())];
}

export async function getPainel({ data }: { data: { inicio: string; fim: string; lojaId: string | null } }) {
  const args = { p_inicio: data.inicio, p_fim: data.fim, ...(data.lojaId ? { p_loja_id: data.lojaId } : {}) };
  return ou(await supabase.rpc('painel', args)) as unknown as Painel;
}

export function getProdutos() {
  return todas((de, ate) => supabase.from('produtos').select('*').order('nome').order('id').range(de, ate));
}

export function getEstoque({ data: lojaId }: { data: string }) {
  return todas((de, ate) => supabase.from('vw_estoque').select('*').eq('loja_id', lojaId).order('nome').order('produto_id').range(de, ate));
}

export async function getMovimentos({ data }: { data: { produtoId: string; lojaId: string } }) {
  return ou(
    await supabase
      .from('estoque_movimentos')
      .select('*')
      .eq('produto_id', data.produtoId)
      .eq('loja_id', data.lojaId)
      .order('criado_em', { ascending: false })
      .limit(50),
  );
}

export function getClientes() {
  return todas((de, ate) =>
    supabase.from('vw_fiado_saldos').select('*').order('saldo', { ascending: false }).order('cliente_id').range(de, ate),
  );
}

export async function getCaixa({ data: lojaId }: { data: string }) {
  const resumo = ou(await supabase.rpc('resumo_caixa', { p_loja_id: lojaId })) as unknown as Resumo | null;
  const historico = ou(
    await supabase
      .from('caixas')
      .select('*')
      .eq('loja_id', lojaId)
      .not('fechado_em', 'is', null)
      .order('fechado_em', { ascending: false })
      .limit(30),
  );
  const vendas = resumo
    ? await todas((de, ate) =>
        supabase.from('vendas').select('*').eq('caixa_id', resumo.caixa_id).order('criado_em', { ascending: false }).order('id').range(de, ate),
      )
    : [];
  return { resumo, historico, vendas };
}

export async function getCliente({ data: id }: { data: string }) {
  const [cliente, saldo, lancamentos] = await Promise.all([
    supabase.from('clientes').select('*').eq('id', id).single().then(ou),
    supabase.from('vw_fiado_saldos').select('*').eq('cliente_id', id).single().then(ou),
    todas((de, ate) =>
      supabase.from('fiado_lancamentos').select('*').eq('cliente_id', id).order('criado_em', { ascending: false }).order('id').range(de, ate),
    ),
  ]);
  return { cliente, saldo, lancamentos };
}

export async function getComprovante({ data: id }: { data: string }) {
  const venda = ou(await supabase.from('vendas').select('*, clientes(nome), lojas(nome)').eq('id', id).single());
  const itens = await todas((de, ate) => supabase.from('venda_itens').select('*').eq('venda_id', id).order('descricao').order('id').range(de, ate));
  return { venda, itens };
}

export function getFornecedores() {
  return todas((de, ate) => supabase.from('fornecedores').select('*').order('nome').order('id').range(de, ate));
}

export async function getEntradas({ data: lojaId }: { data: string }) {
  return ou(
    await supabase
      .from('entradas')
      .select('*, fornecedores(nome)')
      .eq('loja_id', lojaId)
      .order('data', { ascending: false })
      .order('criado_em', { ascending: false })
      .limit(100),
  );
}

export async function getEntrada({ data: id }: { data: string }) {
  const entrada = ou(await supabase.from('entradas').select('*, fornecedores(nome), lojas(nome)').eq('id', id).single());
  const itens = ou(await supabase.from('entrada_itens').select('*, produtos(nome, unidade)').eq('entrada_id', id));
  return { entrada, itens };
}

// ---------- cadastros (gravação direta, protegida pelo RLS) ----------

type ProdutoForm = Pick<Produto, 'codigo_barras' | 'nome' | 'categoria' | 'preco_custo' | 'preco_venda' | 'ativo'> & {
  id?: string;
  unidade: 'UN' | 'KG';
};

export async function saveProduto({ data }: { data: ProdutoForm }) {
  const { id, ...campos } = data;
  const r = id
    ? await supabase.from('produtos').update(campos).eq('id', id).select().single()
    : await supabase.from('produtos').insert(campos).select().single();
  if (r.error?.code === '23505') return { data: null, error: 'Já existe um produto com esse código' };
  return comoEscrita(r);
}

type ClienteForm = Pick<Cliente, 'nome' | 'telefone' | 'limite_fiado' | 'observacao' | 'ativo'> & { id?: string };

export async function saveCliente({ data }: { data: ClienteForm }) {
  const { id, ...campos } = data;
  const r = id
    ? await supabase.from('clientes').update(campos).eq('id', id).select().single()
    : await supabase.from('clientes').insert(campos).select().single();
  return comoEscrita(r);
}

type FornecedorForm = Pick<Fornecedor, 'nome' | 'documento' | 'telefone' | 'contato' | 'observacao' | 'ativo'> & { id?: string };

export async function saveFornecedor({ data }: { data: FornecedorForm }) {
  const { id, ...campos } = data;
  const r = id
    ? await supabase.from('fornecedores').update(campos).eq('id', id).select().single()
    : await supabase.from('fornecedores').insert(campos).select().single();
  return comoEscrita(r);
}

export async function saveLoja({ data }: { data: { id?: string; nome: string; ativo: boolean } }) {
  const { id, ...campos } = data;
  const r = id
    ? await supabase.from('lojas').update(campos).eq('id', id).select().single()
    : await supabase.from('lojas').insert(campos).select().single();
  return comoEscrita(r);
}

// ---------- operações (sempre pelas funções do banco) ----------

type FormaPagamento = 'dinheiro' | 'pix' | 'debito' | 'credito';
export type ItemEntrada = { produto_id: string; quantidade: number; custo_unitario: number; validade: string | null };

export type Operacao =
  | { action: 'abrir'; lojaId: string; valor: number }
  | { action: 'movimentar'; lojaId: string; tipo: 'sangria' | 'suprimento'; valor: number; motivo: string }
  | { action: 'fechar'; lojaId: string; valor: number; observacao: string }
  | { action: 'cancelar'; vendaId: string }
  | { action: 'receber'; lojaId: string; clienteId: string; valor: number; forma: FormaPagamento; observacao: string }
  | {
      action: 'vender';
      lojaId: string;
      itens: { produto_id: string; quantidade: number }[];
      forma: FormaPagamento | 'fiado';
      desconto: number;
      clienteId: string | null;
      recebido: number | null;
    }
  | {
      action: 'entrada';
      lojaId: string;
      itens: ItemEntrada[];
      fornecedorId: string | null;
      numeroNota: string;
      data: string;
      observacao: string;
    }
  | { action: 'ajustar'; lojaId: string; produtoId: string; contada: number; motivo: string }
  | { action: 'transferir'; origem: string; destino: string; produtoId: string; quantidade: number; motivo: string }
  | { action: 'minimo'; lojaId: string; produtoId: string; minimo: number };

// Devolve { data, error } com a mensagem do banco em português.
export async function operar({ data: op }: { data: Operacao }): Promise<{ data: unknown; error: string | null }> {
  switch (op.action) {
    case 'abrir':
      return comoEscrita(await supabase.rpc('abrir_caixa', { p_loja_id: op.lojaId, p_valor_abertura: op.valor }));
    case 'movimentar':
      return comoEscrita(
        await supabase.rpc('movimentar_caixa', { p_loja_id: op.lojaId, p_tipo: op.tipo, p_valor: op.valor, p_motivo: op.motivo }),
      );
    case 'fechar':
      return comoEscrita(
        await supabase.rpc('fechar_caixa', { p_loja_id: op.lojaId, p_valor_contado: op.valor, p_observacao: op.observacao }),
      );
    case 'cancelar':
      return comoEscrita(await supabase.rpc('cancelar_venda', { p_venda_id: op.vendaId }));
    case 'receber':
      return comoEscrita(
        await supabase.rpc('receber_fiado', {
          p_loja_id: op.lojaId,
          p_cliente_id: op.clienteId,
          p_valor: op.valor,
          p_forma_pagamento: op.forma,
          p_observacao: op.observacao,
        }),
      );
    case 'vender':
      return comoEscrita(
        await supabase.rpc('finalizar_venda', {
          p_loja_id: op.lojaId,
          p_itens: op.itens,
          p_forma_pagamento: op.forma,
          p_desconto: op.desconto,
          ...(op.clienteId ? { p_cliente_id: op.clienteId } : {}),
          ...(op.recebido !== null ? { p_valor_recebido: op.recebido } : {}),
        }),
      );
    case 'entrada':
      return comoEscrita(
        await supabase.rpc('registrar_entrada', {
          p_loja_id: op.lojaId,
          p_itens: op.itens,
          ...(op.fornecedorId ? { p_fornecedor_id: op.fornecedorId } : {}),
          p_numero_nota: op.numeroNota,
          p_data: op.data,
          p_observacao: op.observacao,
        }),
      );
    case 'ajustar':
      return comoEscrita(
        await supabase.rpc('ajustar_estoque', {
          p_loja_id: op.lojaId,
          p_produto_id: op.produtoId,
          p_quantidade_contada: op.contada,
          p_motivo: op.motivo,
        }),
      );
    case 'transferir':
      return comoEscrita(
        await supabase.rpc('transferir_estoque', {
          p_origem: op.origem,
          p_destino: op.destino,
          p_produto_id: op.produtoId,
          p_quantidade: op.quantidade,
          p_motivo: op.motivo,
        }),
      );
    case 'minimo':
      return comoEscrita(
        await supabase.rpc('definir_estoque_minimo', { p_loja_id: op.lojaId, p_produto_id: op.produtoId, p_minimo: op.minimo }),
      );
  }
}
