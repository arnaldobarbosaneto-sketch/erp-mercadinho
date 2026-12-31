// Acesso ao banco direto do navegador. Quem protege os dados é o próprio banco:
// RLS (cada um só vê o que é seu) e as funções RPC (venda, caixa, estoque e fiado só mudam por elas).
import { supabase } from '@/lib/supabase';
import type { Cliente, Dre, Ficha, Fluxo, Fornecedor, Loja, Painel, Produto, Promocao, Resumo } from './model';
import { centavos } from './format';
import { livre } from './avancado';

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
  // nome digitado no cadastro (vem do login, então é conferido antes de usar)
  const pedido = (await supabase.auth.getSession()).data.session?.user.user_metadata?.loja_inicial;
  const nome = typeof pedido === 'string' && pedido.trim() ? pedido.trim().slice(0, 60) : 'Loja principal';
  // o id da primeira loja é o do dono: duas abas abertas juntas não criam duas lojas
  const id = (await supabase.auth.getSession()).data.session?.user.id;
  const nova = await supabase.from('lojas').insert({ id, nome }).select();
  if (!nova.error) return nova.data;
  const criadas = ou(await supabase.from('lojas').select('*').order('criado_em'));
  return criadas.length > 0 ? criadas : ou(nova);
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
  // o banco só manda o total do fiado recebido; a forma de cada pagamento vem daqui
  if (resumo) {
    const pagos = await todas((de, ate) =>
      supabase.from('fiado_lancamentos').select('forma_pagamento, valor').eq('caixa_id', resumo.caixa_id).eq('tipo', 'pagamento').order('id').range(de, ate),
    );
    resumo.fiado_por_forma = {};
    for (const p of pagos) {
      const f = p.forma_pagamento ?? 'dinheiro';
      resumo.fiado_por_forma[f] = centavos((resumo.fiado_por_forma[f] ?? 0) + Number(p.valor));
    }
  }
  return { resumo, historico, vendas };
}

export async function getCliente({ data: id }: { data: string }) {
  const [cliente, saldo, lancamentos] = await Promise.all([
    supabase.from('clientes').select('*').eq('id', id).single().then(ou),
    supabase.from('vw_fiado_saldos').select('*').eq('cliente_id', id).single().then(ou),
    todas((de, ate) =>
      supabase.from('fiado_lancamentos').select('*, vendas(comprador)').eq('cliente_id', id).order('criado_em', { ascending: false }).order('id').range(de, ate),
    ),
  ]);
  return { cliente, saldo, lancamentos };
}

export async function getComprovante({ data: id }: { data: string }) {
  const venda = ou(
    await supabase
      .from('vendas')
      .select('*, clientes(nome, telefone), lojas(nome), venda_pagamentos(forma, valor), devolucoes!devolucoes_venda_id_fkey(id, valor, forma, motivo, criado_em)')
      .eq('id', id)
      .single(),
  );
  const itens = await todas((de, ate) =>
    supabase.from('venda_itens').select('*, devolucao_itens(quantidade), produtos(id, nome, unidade, codigo_barras, ncm, cest, cfop, csosn, origem)').eq('venda_id', id).order('descricao').order('id').range(de, ate),
  );
  return { venda, itens };
}

// vendas de um dia (horário de Natal, sem horário de verão) na loja
export async function getVendas({ data }: { data: { lojaId: string; dia: string } }) {
  const fim = new Date(`${data.dia}T12:00:00Z`);
  fim.setUTCDate(fim.getUTCDate() + 1);
  return todas((de, ate) =>
    supabase
      .from('vendas')
      .select('*, clientes(nome), devolucoes!devolucoes_venda_id_fkey(valor)')
      .eq('loja_id', data.lojaId)
      .gte('criado_em', `${data.dia}T00:00:00-03:00`)
      .lt('criado_em', `${fim.toISOString().slice(0, 10)}T00:00:00-03:00`)
      .order('criado_em', { ascending: false })
      .order('id')
      .range(de, ate),
  );
}

export async function getFicha({ data: id }: { data: string }) {
  return ou(await supabase.rpc('ficha_cliente', { p_cliente_id: id })) as unknown as Ficha;
}

export async function getCadastrosCliente({ data: id }: { data: string }) {
  const [autorizados, rancho, avisos] = await Promise.all([
    supabase.from('autorizados').select('*').eq('cliente_id', id).order('nome').then(ou),
    supabase.from('rancho_itens').select('*, produtos(nome, unidade, preco_venda, ativo)').eq('cliente_id', id).then(ou),
    supabase.from('avisos').select('*, produtos(nome)').eq('cliente_id', id).is('avisado_em', null).order('criado_em').then(ou),
  ]);
  return { autorizados, rancho, avisos };
}

export async function getAvisosProntos() {
  return ou(await supabase.from('vw_avisos_prontos').select('*').order('criado_em'));
}

export async function getKit({ data: id }: { data: string }) {
  return ou(await supabase.from('kit_itens').select('*, produtos(nome, unidade)').eq('kit_id', id));
}

export async function getRelatorio<T>({ data }: { data: { tipo: string; lojaId: string | null; inicio?: string; fim?: string } }) {
  return ou(
    await supabase.rpc('relatorio', {
      p_tipo: data.tipo,
      ...(data.lojaId ? { p_loja_id: data.lojaId } : {}),
      ...(data.inicio ? { p_inicio: data.inicio } : {}),
      ...(data.fim ? { p_fim: data.fim } : {}),
    }),
  ) as unknown as T;
}
export function getExtrato() {
  return todas((de, ate) => supabase.from('extrato').select('*').order('data', { ascending: false }).range(de, ate));
}
// importar de novo o mesmo arquivo não duplica (fitid único)
export async function importarExtrato({ data }: { data: { fitid: string; data: string; valor: number; descricao: string }[] }) {
  return comoEscrita(await supabase.from('extrato').upsert(data, { onConflict: 'user_id,fitid', ignoreDuplicates: true }).select());
}
export async function marcarExtrato({ data }: { data: { id: string; conta_id?: string | null; ignorado?: boolean } }) {
  const { id, ...campos } = data;
  return comoEscrita(await supabase.from('extrato').update(campos).eq('id', id).select().single());
}
export async function lancarDoExtrato({ data }: { data: { id: string; lojaId: string; descricao: string; categoria: string; valor: number; dia: string; tipo: 'pagar' | 'receber' } }) {
  const r = await supabase.rpc('lancar_contas', {
    p_loja_id: data.lojaId,
    p_tipo: data.tipo,
    p_descricao: data.descricao,
    p_valor_total: data.valor,
    p_vencimento: data.dia,
    p_parcelas: 1,
    p_categoria: data.categoria,
    p_pago: true,
    p_forma: 'transferencia',
  });
  if (r.error) return { data: null, error: r.error.message };
  return marcarExtrato({ data: { id: data.id, conta_id: (r.data as string[])[0] } });
}
// tudo o que é seu, tabela por tabela (para backup ou para o contador)
export const tabelasBackup = [
  'lojas', 'produtos', 'estoques', 'estoque_movimentos', 'embalagens', 'kit_itens', 'promocoes', 'clientes', 'autorizados', 'rancho_itens',
  'avisos', 'fiado_lancamentos', 'vendas', 'venda_itens', 'venda_pagamentos', 'devolucoes', 'devolucao_itens', 'caixas', 'caixa_movimentos',
  'fornecedores', 'entradas', 'entrada_itens', 'contas', 'extrato', 'notas_fiscais', 'inutilizacoes',
] as const;
// shortcut: páginas de 1000 sem ORDER BY; o Postgres devolve na mesma ordem se nada mudar durante o backup. Ordenar por chave se der diferença.
export function getTabela(nome: (typeof tabelasBackup)[number], filtro?: { coluna: string; de: string; ate: string }) {
  return todas((de, ate) => {
    let q = livre.from(nome).select('*'); // notas_fiscais e inutilizacoes (018) ainda não estão nos tipos gerados
    if (filtro) q = q.gte(filtro.coluna, filtro.de).lte(filtro.coluna, filtro.ate);
    return q.range(de, ate);
  }) as Promise<Record<string, unknown>[]>;
}

export type ItemVitrine = {
  id: string; nome: string; categoria: string | null; unidade: string; codigo_barras: string | null; foto_url: string | null;
  preco_venda: number; preco: number; promo_ate: string | null; disponivel: boolean;
};
export type Vitrine = { loja: { nome: string; whatsapp: string | null; endereco: string | null }; produtos: ItemVitrine[] };
export async function getVitrine(lojaId: string) {
  return ou(await supabase.rpc('vitrine', { p_loja_id: lojaId })) as unknown as Vitrine;
}
export async function reajustar({ data }: { data: { ids: string[]; modo: 'percentual' | 'margem'; valor: number; final99: boolean } }) {
  return comoEscrita(await supabase.rpc('reajustar_precos', { p_produtos: data.ids, p_modo: data.modo, p_valor: data.valor, p_final99: data.final99 }));
}
export async function getChecklist({ data }: { data: { lojaId: string; dia: string } }) {
  const [itens, feitos] = await Promise.all([
    supabase.from('checklist_itens').select('*').eq('loja_id', data.lojaId).eq('ativo', true).order('ordem').order('texto').then(ou),
    supabase.from('checklist_feitos').select('item_id').eq('dia', data.dia).then(ou),
  ]);
  return { itens, feitos: new Set(feitos.map((f) => f.item_id)) };
}
export async function marcarChecklist({ data }: { data: { itemId: string; dia: string; feito: boolean } }) {
  return comoEscrita(
    data.feito
      ? await supabase.from('checklist_feitos').insert({ item_id: data.itemId, dia: data.dia }).select().single()
      : await supabase.from('checklist_feitos').delete().eq('item_id', data.itemId).eq('dia', data.dia).select().single(),
  );
}
export async function addChecklist({ data }: { data: { lojaId: string; momento: string; texto: string } }) {
  return comoEscrita(await supabase.from('checklist_itens').insert({ loja_id: data.lojaId, momento: data.momento, texto: data.texto }).select().single());
}
export async function removerChecklist({ data: id }: { data: string }) {
  return comoEscrita(await supabase.from('checklist_itens').update({ ativo: false }).eq('id', id).select().single());
}

// ---- contas fixas
export function getContasFixas() {
  return todas((de, ate) => supabase.from('contas_fixas').select('*').order('dia').order('descricao').range(de, ate));
}
export type ContaFixaForm = { id: string | null; lojaId: string; tipo: 'pagar' | 'receber'; descricao: string; categoria: string; valor: number; dia: number; ativo: boolean };
export async function salvarContaFixa({ data: f }: { data: ContaFixaForm }) {
  return comoEscrita(
    await supabase.rpc('salvar_conta_fixa', {
      p_id: f.id, p_loja_id: f.lojaId, p_tipo: f.tipo, p_descricao: f.descricao, p_categoria: f.categoria, p_valor: f.valor, p_dia: f.dia, p_ativo: f.ativo,
    }),
  );
}
export async function excluirContaFixa({ data: id }: { data: string }) {
  return comoEscrita(await supabase.from('contas_fixas').delete().eq('id', id).select().single());
}
export async function gerarContasFixas() {
  const r = await supabase.rpc('gerar_contas_fixas');
  return r.error ? 0 : (r.data ?? 0);
}

// ---- preço de atacado
export async function getTabelasPreco() {
  const [tabelas, itens] = await Promise.all([
    supabase.from('tabelas_preco').select('*').order('nome').then(ou),
    todas((de, ate) => supabase.from('tabela_preco_itens').select('*').order('tabela_id').order('produto_id').range(de, ate)),
  ]);
  return { tabelas, itens };
}
export async function salvarTabelaPreco({ data }: { data: { id?: string; nome: string; desconto: number } }) {
  const { id, ...campos } = data;
  return comoEscrita(
    id ? await supabase.from('tabelas_preco').update(campos).eq('id', id).select().single() : await supabase.from('tabelas_preco').insert(campos).select().single(),
  );
}
export async function excluirTabelaPreco({ data: id }: { data: string }) {
  return comoEscrita(await supabase.from('tabelas_preco').delete().eq('id', id).select().single());
}
export async function salvarPrecoTabela({ data }: { data: { tabela_id: string; produto_id: string; preco: number | null } }) {
  if (data.preco === null)
    return comoEscrita(await supabase.from('tabela_preco_itens').delete().eq('tabela_id', data.tabela_id).eq('produto_id', data.produto_id).select().single());
  return comoEscrita(await supabase.from('tabela_preco_itens').upsert({ tabela_id: data.tabela_id, produto_id: data.produto_id, preco: data.preco }).select().single());
}

export async function definirTabelaCliente({ data }: { data: { clienteId: string; tabelaId: string | null } }) {
  return comoEscrita(await supabase.from('clientes').update({ tabela_id: data.tabelaId }).eq('id', data.clienteId).select().single());
}

// ---- equipe
export type Acesso = { papel: 'dono' | 'caixa'; nome: string; aparencia: unknown };
export async function meuAcesso() {
  return ou(await supabase.rpc('meu_acesso')) as unknown as Acesso;
}
export async function getEquipe() {
  const [membros, convites] = await Promise.all([
    supabase.from('equipe').select('*').order('nome').then(ou),
    supabase.from('convites').select('*').is('usado_em', null).order('criado_em', { ascending: false }).then(ou),
  ]);
  return { membros, convites };
}
export async function criarConvite({ data: nome }: { data: string }) {
  return comoEscrita(await supabase.rpc('criar_convite', { p_nome: nome }));
}
export async function apagarConvite({ data: codigo }: { data: string }) {
  return comoEscrita(await supabase.from('convites').delete().eq('codigo', codigo).select().single());
}
export async function entrarEquipe({ data: codigo }: { data: string }) {
  return comoEscrita(await supabase.rpc('entrar_equipe', { p_codigo: codigo }));
}
export async function mudarMembro({ data }: { data: { usuarioId: string; ativo?: boolean; nome?: string } }) {
  const { usuarioId, ...campos } = data;
  return comoEscrita(await supabase.from('equipe').update(campos).eq('usuario_id', usuarioId).select().single());
}
export async function removerMembro({ data: usuarioId }: { data: string }) {
  return comoEscrita(await supabase.from('equipe').delete().eq('usuario_id', usuarioId).select().single());
}
export async function salvarDescontoCaixa({ data }: { data: { lojaId: string; desconto: number } }) {
  return comoEscrita(await supabase.from('lojas').update({ desconto_caixa: data.desconto }).eq('id', data.lojaId).select().single());
}
export async function getAuditoria({ data: desde }: { data: string }) {
  return ou(await supabase.from('auditoria').select('*').gte('criado_em', desde).order('criado_em', { ascending: false }).limit(500));
}

// ---- avaliações
export async function pedirAvaliacao({ data }: { data: { lojaId: string; vendaId: string | null; clienteId: string | null } }) {
  return comoEscrita(await supabase.from('avaliacoes').insert({ loja_id: data.lojaId, venda_id: data.vendaId, cliente_id: data.clienteId }).select('id').single());
}
export async function getAvaliacoes({ data: desde }: { data: string }) {
  return ou(
    await supabase.from('avaliacoes').select('nota, comentario, respondida_em, clientes(nome)').not('nota', 'is', null).gte('respondida_em', desde).order('respondida_em', { ascending: false }),
  );
}
export async function getAvaliacaoPublica(id: string) {
  return ou(await supabase.rpc('avaliacao_publica', { p_id: id })) as unknown as { loja: string; respondida: boolean; vencida: boolean } | null;
}
export async function avaliar({ data }: { data: { id: string; nota: number; comentario: string } }) {
  return comoEscrita(await supabase.rpc('avaliar', { p_id: data.id, p_nota: data.nota, p_comentario: data.comentario }));
}

export function getEmbalagens() {
  return todas((de, ate) => supabase.from('embalagens').select('*').order('codigo_barras').range(de, ate));
}
export async function getCustos({ data: id }: { data: string }) {
  return ou(await supabase.from('vw_custos').select('*').eq('produto_id', id).order('data', { ascending: false }).limit(30));
}
export type Sugestao = {
  produto_id: string; nome: string; unidade: string; estoque: number; minimo: number; por_dia: number;
  fornecedor: string | null; telefone: string | null; custo: number; comprar: number;
};
export async function getSugestao({ data }: { data: { lojaId: string; dias: number } }) {
  return ou(await supabase.rpc('sugestao_compra', { p_loja_id: data.lojaId, p_dias: data.dias })) as unknown as Sugestao[];
}
export async function getVencendo({ data: lojaId }: { data: string }) {
  return ou(await supabase.from('vw_vencendo').select('*').eq('loja_id', lojaId).order('validade'));
}
export async function saveEmbalagem({ data }: { data: { codigo_barras: string; produto_id: string; fator: number; descricao: string | null } }) {
  const r = await supabase.from('embalagens').insert(data).select().single();
  if (r.error?.code === '23505') return { data: null, error: 'Esse código já está em outra embalagem' };
  return comoEscrita(r);
}
export async function excluirEmbalagem({ data: codigo }: { data: string }) {
  return comoEscrita(await supabase.from('embalagens').delete().eq('codigo_barras', codigo).select().single());
}
// foto comprimida no aparelho (até 600 px) e guardada na pasta da conta no Storage
export async function enviarLogo(foto: Blob) {
  const uid = (await supabase.auth.getSession()).data.session?.user.id;
  if (!uid) return { data: null, error: 'Faça login de novo' };
  const caminho = `${uid}/logo-${Date.now()}.png`;
  const up = await supabase.storage.from('fotos').upload(caminho, foto, { contentType: 'image/png' });
  if (up.error) return { data: null, error: up.error.message };
  return { data: supabase.storage.from('fotos').getPublicUrl(caminho).data.publicUrl, error: null };
}
export async function salvarFoto({ data }: { data: { produtoId: string; foto: Blob } }) {
  const uid = (await supabase.auth.getSession()).data.session?.user.id;
  if (!uid) return { data: null, error: 'Faça login de novo' };
  const caminho = `${uid}/${data.produtoId}-${Date.now()}.jpg`;
  const up = await supabase.storage.from('fotos').upload(caminho, data.foto, { contentType: 'image/jpeg' });
  if (up.error) return { data: null, error: up.error.message };
  const url = supabase.storage.from('fotos').getPublicUrl(caminho).data.publicUrl;
  return comoEscrita(await supabase.from('produtos').update({ foto_url: url }).eq('id', data.produtoId).select().single());
}

export function getPromocoes() {
  return todas((de, ate) =>
    supabase.from('promocoes').select('*, produtos(nome, unidade, preco_venda)').order('criado_em', { ascending: false }).order('id').range(de, ate),
  );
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

export function getContas({ data: lojaId }: { data: string | null }) {
  return todas((de, ate) => {
    let q = supabase.from('contas').select('*, fornecedores(nome), lojas(nome)');
    if (lojaId) q = q.eq('loja_id', lojaId);
    return q.order('vencimento').order('id').range(de, ate);
  });
}

export async function getFluxo({ data }: { data: { inicio: string; fim: string; lojaId: string | null } }) {
  const args = { p_inicio: data.inicio, p_fim: data.fim, ...(data.lojaId ? { p_loja_id: data.lojaId } : {}) };
  return ou(await supabase.rpc('fluxo_caixa', args)) as unknown as Fluxo;
}

export async function getDre({ data }: { data: { inicio: string; fim: string; lojaId: string | null } }) {
  const args = { p_inicio: data.inicio, p_fim: data.fim, ...(data.lojaId ? { p_loja_id: data.lojaId } : {}) };
  return ou(await supabase.rpc('dre', args)) as unknown as Dre;
}

// ---------- cadastros (gravação direta, protegida pelo RLS) ----------

type ProdutoForm = Pick<Produto, 'codigo_barras' | 'nome' | 'categoria' | 'preco_custo' | 'preco_venda' | 'ativo' | 'atalho' | 'localizacao' | 'grupo'> &
  Partial<Pick<Produto, 'ncm' | 'cest' | 'cfop' | 'csosn' | 'origem'>> & {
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

type ClienteForm = Pick<Cliente, 'nome' | 'telefone' | 'limite_fiado' | 'observacao' | 'ativo' | 'convenio'> & { id?: string; tabela_id?: string | null; nascimento?: string | null; aceita_mensagens?: boolean };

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

// conta em aberto: corrigir ou apagar direto (o banco recusa se já estiver paga)
export async function saveConta({ data }: { data: { id: string; descricao: string; categoria: string; valor: number; vencimento: string } }) {
  const { id, ...campos } = data;
  return comoEscrita(await supabase.from('contas').update(campos).eq('id', id).select().single());
}

export async function excluirConta({ data: id }: { data: string }) {
  return comoEscrita(await supabase.from('contas').delete().eq('id', id).select().single());
}

type PromocaoForm = Pick<Promocao, 'produto_id' | 'tipo' | 'preco' | 'a_partir_de' | 'leve' | 'pague' | 'inicio' | 'fim' | 'ativo'> & { id?: string };

export async function savePromocao({ data }: { data: PromocaoForm }) {
  const { id, ...campos } = data;
  const r = id
    ? await supabase.from('promocoes').update(campos).eq('id', id).select().single()
    : await supabase.from('promocoes').insert(campos).select().single();
  return comoEscrita(r);
}

export async function excluirPromocao({ data: id }: { data: string }) {
  return comoEscrita(await supabase.from('promocoes').delete().eq('id', id).select().single());
}

// lista de itens ligada a um dono (itens do kit, rancho do cliente): grava os que ficaram e apaga os que saíram
async function gravarLista(
  tabela: 'kit_itens' | 'rancho_itens',
  dono: { kit_id: string } | { cliente_id: string },
  itens: { produto_id: string; quantidade: number }[],
) {
  const [coluna, id] = Object.entries(dono)[0];
  const linhas = itens.map((i) => ({ ...dono, ...i }));
  if (linhas.length) {
    const r = await supabase.from(tabela).upsert(linhas as never, { onConflict: `${coluna},produto_id` });
    if (r.error) return { data: null, error: r.error.message };
  }
  let apagar = supabase.from(tabela).delete().eq(coluna, id);
  if (itens.length) apagar = apagar.not('produto_id', 'in', `(${itens.map((i) => i.produto_id).join(',')})`);
  const r = await apagar;
  return { data: null, error: r.error?.message ?? null };
}

export const saveKit = ({ data }: { data: { kitId: string; itens: { produto_id: string; quantidade: number }[] } }) =>
  gravarLista('kit_itens', { kit_id: data.kitId }, data.itens);
export const saveRancho = ({ data }: { data: { clienteId: string; itens: { produto_id: string; quantidade: number }[] } }) =>
  gravarLista('rancho_itens', { cliente_id: data.clienteId }, data.itens);

export async function addAutorizado({ data }: { data: { clienteId: string; nome: string } }) {
  const r = await supabase.from('autorizados').insert({ cliente_id: data.clienteId, nome: data.nome }).select().single();
  if (r.error?.code === '23505') return { data: null, error: 'Essa pessoa já está autorizada' };
  return comoEscrita(r);
}
export async function removerAutorizado({ data: id }: { data: string }) {
  return comoEscrita(await supabase.from('autorizados').delete().eq('id', id).select().single());
}
export async function addAviso({ data }: { data: { clienteId: string; produtoId: string } }) {
  return comoEscrita(await supabase.from('avisos').insert({ cliente_id: data.clienteId, produto_id: data.produtoId }).select().single());
}
export async function marcarAvisado({ data: id }: { data: string }) {
  return comoEscrita(await supabase.from('avisos').update({ avisado_em: new Date().toISOString() }).eq('id', id).select().single());
}

export async function importar({ data }: { data: { tipo: string; lojaId: string; linhas: Record<string, string | number>[] } }) {
  if (data.tipo === 'clientes') return comoEscrita(await supabase.rpc('importar_clientes', { p_loja_id: data.lojaId, p_linhas: data.linhas }));
  if (data.tipo === 'produtos') {
    // de 200 em 200: o cadastro inteiro de uma loja passa do tempo que o banco dá para uma chamada
    const soma = { criados: 0, atualizados: 0 };
    for (let i = 0; i < data.linhas.length; i += 200) {
      const r = comoEscrita(await supabase.rpc('importar_produtos', { p_loja_id: data.lojaId, p_linhas: data.linhas.slice(i, i + 200) }));
      if (r.error) return { data: soma, error: i ? `${r.error}. As ${i} primeiras linhas já entraram; corrija e importe de novo, que não duplica.` : r.error };
      const parte = r.data as unknown as typeof soma;
      soma.criados += parte.criados;
      soma.atualizados += parte.atualizados;
    }
    return { data: soma, error: null };
  }
  // tipos da migração 015: os sem loja valem para todas
  const semLoja = data.tipo === 'fornecedores' || data.tipo === 'custos' || data.tipo === 'fiscais';
  const { data: r, error } = await (supabase as unknown as import('@supabase/supabase-js').SupabaseClient).rpc(`importar_${data.tipo}`, {
    ...(semLoja ? {} : { p_loja_id: data.lojaId }),
    p_linhas: data.linhas,
  });
  return { data: r as unknown, error: error?.message ?? null };
}

type LojaForm = { id?: string; nome: string; ativo: boolean; balanca_digitos?: number; balanca_valor?: string; pix_chave?: string | null; pix_nome?: string | null; pix_cidade?: string | null; taxa_debito?: number; taxa_credito?: number; taxa_pix?: number; vitrine?: boolean; whatsapp?: string | null; endereco?: string | null };
export async function saveLoja({ data }: { data: LojaForm }) {
  const { id, ...campos } = data;
  const r = id
    ? await supabase.from('lojas').update(campos).eq('id', id).select().single()
    : await supabase.from('lojas').insert(campos).select().single();
  return comoEscrita(r);
}

// ---------- operações (sempre pelas funções do banco) ----------

type FormaPagamento = 'dinheiro' | 'pix' | 'debito' | 'credito';
export type ItemEntrada = { produto_id: string; quantidade: number; custo_unitario: number; validade: string | null };
// sem valor = fica com o restante do total; recebido só vale para dinheiro (troco)
export type PagamentoVenda = { forma: FormaPagamento | 'fiado'; valor?: number; recebido?: number };
export type PagamentoCompra = null | { pago: true; forma: string } | { parcelas: number; primeiro_vencimento: string; intervalo_dias: number | null };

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
      pagamentos: PagamentoVenda[];
      desconto: number;
      clienteId: string | null;
      comprador: string | null;
      troca: { vendaId: string; itens: { venda_item_id: string; quantidade: number }[] } | null;
    }
  | {
      action: 'devolver';
      lojaId: string;
      vendaId: string;
      itens: { venda_item_id: string; quantidade: number }[];
      forma: FormaPagamento | 'fiado';
      motivo: string;
    }
  | {
      action: 'entrada';
      lojaId: string;
      itens: ItemEntrada[];
      fornecedorId: string | null;
      numeroNota: string;
      data: string;
      observacao: string;
      pagamento: PagamentoCompra;
    }
  | {
      action: 'lancar';
      lojaId: string;
      tipo: 'pagar' | 'receber';
      descricao: string;
      valor: number;
      vencimento: string;
      parcelas: number;
      intervaloDias: number | null;
      categoria: string;
      fornecedorId: string | null;
      pago: boolean;
      forma: string | null;
      observacao?: string | null;
    }
  | { action: 'pagar'; contaId: string; forma: string; valor: number; data: string; doCaixa: boolean }
  | { action: 'estornar'; contaId: string }
  | { action: 'ajustar'; lojaId: string; produtoId: string; contada: number; motivo: string }
  | { action: 'transferir'; origem: string; destino: string; produtoId: string; quantidade: number; motivo: string }
  | { action: 'minimo'; lojaId: string; produtoId: string; minimo: number }
  | { action: 'perda'; lojaId: string; produtoId: string; quantidade: number; motivo: string }
  | { action: 'devolverFornecedor'; lojaId: string; produtoId: string; quantidade: number; fornecedorId: string; motivo: string; credito: boolean };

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
    case 'vender': {
      const comum = {
        p_loja_id: op.lojaId,
        p_itens: op.itens,
        p_pagamentos: op.pagamentos,
        p_desconto: op.desconto,
        ...(op.clienteId ? { p_cliente_id: op.clienteId } : {}),
        ...(op.comprador ? { p_comprador: op.comprador } : {}),
      };
      return comoEscrita(
        op.troca
          ? await supabase.rpc('trocar', { ...comum, p_venda_id: op.troca.vendaId, p_devolver: op.troca.itens })
          : await supabase.rpc('finalizar_venda', comum),
      );
    }
    case 'devolver':
      return comoEscrita(
        await supabase.rpc('devolver_itens', {
          p_loja_id: op.lojaId,
          p_venda_id: op.vendaId,
          p_itens: op.itens,
          p_forma: op.forma,
          p_motivo: op.motivo,
        }),
      );
    case 'entrada':
      return comoEscrita(
        await supabase.rpc('registrar_compra', {
          p_loja_id: op.lojaId,
          p_itens: op.itens,
          ...(op.fornecedorId ? { p_fornecedor_id: op.fornecedorId } : {}),
          p_numero_nota: op.numeroNota,
          p_data: op.data,
          p_observacao: op.observacao,
          ...(op.pagamento ? { p_pagamento: op.pagamento } : {}),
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
    case 'lancar':
      return comoEscrita(
        await supabase.rpc('lancar_contas', {
          p_loja_id: op.lojaId,
          p_tipo: op.tipo,
          p_descricao: op.descricao,
          p_valor_total: op.valor,
          p_vencimento: op.vencimento,
          p_parcelas: op.parcelas,
          ...(op.intervaloDias ? { p_intervalo_dias: op.intervaloDias } : {}),
          p_categoria: op.categoria,
          ...(op.fornecedorId ? { p_fornecedor_id: op.fornecedorId } : {}),
          p_pago: op.pago,
          ...(op.forma ? { p_forma: op.forma } : {}),
          ...(op.observacao ? { p_observacao: op.observacao } : {}),
        }),
      );
    case 'pagar':
      return comoEscrita(
        await supabase.rpc('pagar_conta', { p_conta_id: op.contaId, p_forma: op.forma, p_valor: op.valor, p_data: op.data, p_do_caixa: op.doCaixa }),
      );
    case 'estornar':
      return comoEscrita(await supabase.rpc('estornar_conta', { p_conta_id: op.contaId }));
    case 'perda':
      return comoEscrita(
        await supabase.rpc('registrar_perda', { p_loja_id: op.lojaId, p_produto_id: op.produtoId, p_quantidade: op.quantidade, p_motivo: op.motivo }),
      );
    case 'devolverFornecedor':
      return comoEscrita(
        await supabase.rpc('devolver_ao_fornecedor', {
          p_loja_id: op.lojaId,
          p_produto_id: op.produtoId,
          p_quantidade: op.quantidade,
          p_fornecedor_id: op.fornecedorId,
          p_motivo: op.motivo,
          p_credito: op.credito,
        }),
      );
    case 'minimo':
      return comoEscrita(
        await supabase.rpc('definir_estoque_minimo', { p_loja_id: op.lojaId, p_produto_id: op.produtoId, p_minimo: op.minimo }),
      );
  }
}

// ---- assinatura (migração 020)
export const rpcLivre = (nome: string, args?: Record<string, unknown>) => (supabase as unknown as import('@supabase/supabase-js').SupabaseClient).rpc(nome, args);
export type Situacao = 'ok' | 'avisar' | 'atrasada' | 'bloqueada';
export type Assinatura = {
  status: 'teste' | 'ativa' | 'cortesia' | 'cancelada';
  situacao: Situacao;
  vence_em: string;
  dias: number;
  aviso_em: string;
  bloqueio_em: string;
  plano: string | null;
  preco: number | null;
  max_lojas: number | null;
  plano_id: number | null;
  lojas?: number; // a partir da 022: o preço é por loja
  mensal?: number;
  nfce?: boolean; // plano com nota (ou conta que ainda não pagou); ausente antes da 022 = libera
  pix_chave: string | null;
  pix_nome: string | null;
  pix_cidade: string | null;
  admin: boolean;
  informado: boolean;
  online?: boolean; // a partir da 028: paga pela InfinitePay e libera sozinho
  pagamentos: { valor: number; meses: number; status: 'informado' | 'confirmado' | 'recusado'; informado_em: string; confirmado_em: string | null }[];
};
export type Plano = { id: number; nome: string; preco: number; max_lojas: number | null; ativo: boolean; ordem: number; nfce?: boolean };
export async function minhaAssinatura() {
  return ou(await rpcLivre('minha_assinatura')) as Assinatura;
}
export async function getPlanos() {
  return ou(await supabase.from('planos' as never).select('*').order('ordem')) as unknown as Plano[];
}
export async function informarPagamento({ data }: { data: { meses: number; planoId?: number } }) {
  return comoEscrita(await rpcLivre('informar_pagamento', { p_meses: data.meses, p_plano_id: data.planoId ?? null }));
}

/** Link de pagamento da InfinitePay (Edge Function "mensalidade"). */
export async function linkMensalidade({ data }: { data: { meses: number; planoId: number } }): Promise<{ data: string | null; error: string | null }> {
  const { data: r, error } = await supabase.functions.invoke<{ url?: string; erro?: string }>('mensalidade', { body: { meses: data.meses, plano_id: data.planoId } });
  if (r?.url) return { data: r.url, error: null };
  return { data: null, error: r?.erro ?? (error ? 'Não deu para abrir o pagamento agora. Tente de novo em instantes.' : 'Pagamento indisponível') };
}

export type ContaPlataforma = {
  dono_id: string;
  email: string | null;
  nome: string | null;
  whatsapp: string | null;
  segmento: string | null;
  criada_em: string;
  lojas: string[] | null;
  vendas_30d: number;
  ultima_venda: string | null;
  status: Assinatura['status'];
  situacao: Situacao;
  vence_em: string;
  obs: string | null;
  plano_id: number | null;
  plano: string | null;
  preco: number | null;
  mensal?: number | null;
  informado: { id: number; valor: number; meses: number; em: string } | null;
};
export type ConfigPlataforma = { pix_chave: string | null; pix_nome: string | null; pix_cidade: string; whatsapp: string | null; infinite_tag?: string | null; dias_teste: number; dias_aviso: number; dias_carencia: number; planos: Plano[] };
export async function plataformaContas() {
  return ou(await rpcLivre('plataforma_contas')) as ContaPlataforma[];
}
export async function plataformaConfig() {
  return ou(await rpcLivre('plataforma_config_ver')) as ConfigPlataforma;
}
export async function plataformaConfirmar({ data }: { data: { id: number; ok: boolean } }) {
  return comoEscrita(await rpcLivre('plataforma_confirmar', { p_mensalidade: data.id, p_ok: data.ok }));
}
export async function plataformaRegistrar({ data }: { data: { dono: string; valor: number; meses: number } }) {
  return comoEscrita(await rpcLivre('plataforma_registrar', { p_dono: data.dono, p_valor: data.valor, p_meses: data.meses }));
}
export async function plataformaAjustar({ data }: { data: { dono: string; campos: { plano_id?: number; status?: string; vence_em?: string; obs?: string } } }) {
  return comoEscrita(await rpcLivre('plataforma_ajustar', { p_dono: data.dono, p: data.campos }));
}
export async function plataformaSalvarConfig({ data }: { data: Omit<ConfigPlataforma, 'planos'> & { planos: Partial<Plano>[] } }) {
  const r = comoEscrita(await rpcLivre('plataforma_config_salvar', { p: data }));
  if (r.error) return r;
  const w = comoEscrita(await rpcLivre('plataforma_config_salvar_whatsapp', { p_whatsapp: data.whatsapp ?? '' }));
  if (w.error || data.infinite_tag === undefined) return w; // sem a 028 o campo não existe
  return comoEscrita(await rpcLivre('plataforma_config_salvar_infinite', { p_tag: data.infinite_tag ?? '' }));
}

// pedidos de contato do formulário do site (migração 021)
export type Interessado = { id: number; nome: string; loja: string | null; cidade: string | null; telefone: string; ramo: string | null; mensagem: string | null; criado_em: string; atendido: boolean };
export async function plataformaInteressados() {
  return ou(await rpcLivre('plataforma_interessados')) as Interessado[];
}
export async function plataformaAtender({ data }: { data: { id: number; atendido: boolean } }) {
  return comoEscrita(await rpcLivre('plataforma_atender', { p_id: data.id, p_atendido: data.atendido }));
}

// ---- entrar com usuário e senha curta (migração 027): o banco confere, conta os erros e devolve a chave da sessão
export async function conferirAcesso(login: string, senha: string) {
  return ou(await rpcLivre('entrar_acesso', { p_login: login, p_senha: senha })) as { erro: string } | { email: string; chave: string };
}
export async function usuarioLivre(usuario: string) {
  return ou(await rpcLivre('usuario_livre', { p_usuario: usuario })) as boolean;
}
export async function criarAcesso(email: string, provisoria: string, usuario: string, senha: string) {
  ou(await rpcLivre('criar_acesso', { p_email: email, p_provisoria: provisoria, p_usuario: usuario, p_senha: senha }));
}
export async function trocarAcesso(usuario: string, senha: string | null) {
  return comoEscrita(await rpcLivre('trocar_acesso', { p_usuario: usuario, p_senha: senha }));
}
export async function meuUsuario() {
  return ou(await rpcLivre('meu_usuario')) as string | null;
}

// ---- atendimento (migração 026)
export type MensagemChamado = { suporte: boolean; texto: string; em: string };
export type MeuChamado = { id: number; tela: string; status: 'aberto' | 'respondido' | 'resolvido'; lido: boolean; mensagens: MensagemChamado[]; criado_em: string };
export type Chamado = MeuChamado & { dono_id: string; aparelho: string | null; mudou_em: string; email: string | null; loja: string | null; quem: string };
export type FichaLoja = {
  email_confirmado: boolean;
  ultimo_acesso: string | null;
  produtos: number;
  vendas_7d: number;
  caixas: { loja: string; desde: string }[];
  equipe: { nome: string; email: string; ativo: boolean; ultimo_acesso: string | null }[];
  notas: { autorizadas: number; rejeitadas: number; esperando: number; ultimo_motivo: string | null };
};
export type UsoDia = { dia: string; vendas: number; lojas: number };
export async function meusChamados() {
  return ou(await rpcLivre('meus_chamados')) as MeuChamado[];
}
export async function abrirChamado(texto: string, tela: string) {
  return comoEscrita(await rpcLivre('abrir_chamado', { p_texto: texto, p_tela: tela, p_aparelho: navigator.userAgent }));
}
export async function responderChamado(id: number, texto: string) {
  return comoEscrita(await rpcLivre('chamado_responder', { p_id: id, p_texto: texto }));
}
export async function chamadosLidos() {
  return comoEscrita(await rpcLivre('chamados_lidos'));
}
export async function plataformaChamados() {
  return ou(await rpcLivre('plataforma_chamados')) as Chamado[];
}
export async function plataformaChamadoResolvido(id: number, resolvido: boolean) {
  return comoEscrita(await rpcLivre('plataforma_chamado_resolvido', { p_id: id, p_resolvido: resolvido }));
}
export async function plataformaLoja(dono: string) {
  return ou(await rpcLivre('plataforma_loja', { p_dono: dono })) as FichaLoja;
}
export async function plataformaUso(dono?: string) {
  return ou(await rpcLivre('plataforma_uso', { p_dono: dono ?? null })) as UsoDia[];
}

// mensalidades recebidas nos últimos 13 meses (migração 029)
export type Recebimento = { id: number; dia: string; valor: number; meses: number; origem: string; loja: string };
export async function plataformaRecebimentos() {
  return ou(await rpcLivre('plataforma_recebimentos')) as Recebimento[];
}

// ---- área do contador (migração 022)
export type SituacaoContador = { cnpj: string | null; ligado: boolean; criado_em: string | null; ultimo_uso: string | null };
export async function contadorSituacao(lojaId: string) {
  return ou(await rpcLivre('contador_situacao', { p_loja_id: lojaId })) as SituacaoContador;
}
export async function contadorSenhaNova(lojaId: string) {
  return ou(await rpcLivre('contador_senha_nova', { p_loja_id: lojaId })) as string;
}
export async function contadorDesligar(lojaId: string) {
  return comoEscrita(await rpcLivre('contador_desligar', { p_loja_id: lojaId }));
}
export type NotaContador = { chave: string; serie: number; numero: number; status: string; total: number; emitida_em: string; cancelada_em: string | null; protocolo: string | null; xml: string | null; evento_xml: string | null };
export type PaginaContador = {
  erro?: string;
  loja: string;
  cnpj: string;
  mes: string;
  notas: NotaContador[];
  mais: boolean;
  esperando: number | null;
  inutilizacoes: { serie: number; inicio: number; fim: number; protocolo: string; justificativa: string; criado_em: string; xml: string | null }[] | null;
};
/** Página sem login: CNPJ + senha + mês. Erro de senha vem em `erro` (não é exceção). */
export async function contadorXmls(cnpj: string, senha: string, mes: string, depois = '') {
  return ou(await rpcLivre('contador_xmls', { p_cnpj: cnpj, p_senha: senha, p_mes: mes, p_depois: depois })) as PaginaContador;
}

// ---- o que o site público mostra (migração 021): WhatsApp de atendimento
export async function sitePublico() {
  return ou(await rpcLivre('site_publico')) as { whatsapp: string | null };
}

// ---- erros dos aparelhos e exclusão de conta (migração 023)
export type ErroApp = { id: number; loja: string | null; quem: string | null; tela: string; mensagem: string; detalhe: string | null; aparelho: string | null; vezes: number; ultimo_em: string };
export async function plataformaErros() {
  return ou(await rpcLivre('plataforma_erros')) as ErroApp[];
}
export async function plataformaErroResolvido(id: number) {
  return comoEscrita(await rpcLivre('plataforma_erro_resolvido', { p_id: id }));
}
export async function plataformaExcluirConta(dono: string, email: string) {
  return comoEscrita(await rpcLivre('plataforma_excluir_conta', { p_dono: dono, p_email: email }));
}
export type Andamento = { abriuCaixa: boolean; vendeu: boolean };
export async function andamentoDaLoja(lojaId: string): Promise<Andamento> {
  const [c, v] = await Promise.all((['caixas', 'vendas'] as const).map((t) => supabase.from(t).select('id').eq('loja_id', lojaId).limit(1)));
  return { abriuCaixa: !!c.data?.length, vendeu: !!v.data?.length };
}
