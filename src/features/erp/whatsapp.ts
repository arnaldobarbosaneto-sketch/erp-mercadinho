import { dataHora, dinheiro, quantidade } from './format';
import { entradasPorForma, formaLabel, type Painel, type Resumo } from './model';

// Telefone brasileiro com DDD (10 ou 11 dígitos) ganha o 55; sem número válido o WhatsApp abre para escolher o contato.
export function linkWhatsApp(telefone: string | null | undefined, texto: string) {
  let n = (telefone ?? '').replace(/\D/g, '').replace(/^0+/, '');
  if (n.length === 10 || n.length === 11) n = `55${n}`;
  return `https://wa.me/${n.length >= 12 ? n : ''}?text=${encodeURIComponent(texto)}`;
}

export function textoCobranca(nome: string, saldo: number, loja: string) {
  const primeiro = nome.trim().split(/\s+/)[0];
  return `Olá, ${primeiro}! Aqui é do ${loja}. Passando para lembrar que o seu fiado está em ${dinheiro(saldo)}. Quando puder acertar, é só chamar. Obrigado!`;
}

export const textoSaudade = (nome: string, loja: string) =>
  `Olá, ${nome.trim().split(/\s+/)[0]}! Aqui é do ${loja}. Faz tempo que você não aparece, estamos com saudade. Passa aqui!`;

export const textoAviso = (nome: string, produto: string, loja: string) =>
  `Olá, ${nome.trim().split(/\s+/)[0]}! Aqui é do ${loja}. Chegou ${produto}, que você pediu. Quer que eu separe?`;

export function textoResumoDia(loja: string, r: Resumo, fechamento: { esperado: number; contado: number; diferenca: number }) {
  const linhas = [
    `*Resumo do caixa — ${loja} — ${dataHora(new Date().toISOString()).slice(0, 10)}*`,
    `Vendas: ${r.qtd_vendas} · ${dinheiro(r.total_vendas)}`,
    ...Object.entries(r.por_forma).map(([f, v]) => `  ${formaLabel(f)}: ${dinheiro(v)}`),
    ...(r.fiado_recebido > 0 ? [`Fiado recebido: ${dinheiro(r.fiado_recebido)}`] : []),
    ...Object.entries(r.fiado_por_forma ?? {}).map(([f, v]) => `  ${formaLabel(f)}: ${dinheiro(v)}`),
    'Entrou no caixa (vendas + fiado):',
    ...Object.entries(entradasPorForma(r)).map(([f, v]) => `  ${formaLabel(f)}: ${dinheiro(v)}`),
    ...(r.suprimentos > 0 ? [`Suprimentos: ${dinheiro(r.suprimentos)}`] : []),
    ...(r.sangrias > 0 ? [`Sangrias: ${dinheiro(r.sangrias)}`] : []),
    ...(r.devolucoes > 0 ? [`Devoluções em dinheiro: ${dinheiro(r.devolucoes)}`] : []),
    `Dinheiro esperado: ${dinheiro(fechamento.esperado)} · contado: ${dinheiro(fechamento.contado)}`,
    fechamento.diferenca === 0 ? 'Caixa bateu certinho.' : `${fechamento.diferenca > 0 ? 'Sobrou' : 'Faltou'}: ${dinheiro(Math.abs(fechamento.diferenca))}`,
  ];
  return linhas.join('\n');
}

type VendaTexto = { criado_em: string; subtotal: number; desconto: number; total: number; troco: number; lojas: { nome: string } | null };
type ItemTexto = { descricao: string; quantidade: number; preco_unitario: number; total: number };

export function textoComprovante(venda: VendaTexto, itens: ItemTexto[], pagamentos: { forma: string; valor: number }[], nota?: { numero: number; url: string | null } | null) {
  const linhas = [
    `*${venda.lojas?.nome ?? 'Comprovante'}*`,
    dataHora(venda.criado_em),
    '',
    ...itens.map((i) => `${i.descricao}\n  ${quantidade(i.quantidade)} x ${dinheiro(i.preco_unitario)} = ${dinheiro(i.total)}`),
    '',
    ...(venda.desconto > 0 ? [`Subtotal: ${dinheiro(venda.subtotal)}`, `Desconto: -${dinheiro(venda.desconto)}`] : []),
    `*Total: ${dinheiro(venda.total)}*`,
    ...pagamentos.map((p) => `${formaLabel(p.forma)}: ${dinheiro(p.valor)}`),
    ...(venda.troco > 0 ? [`Troco: ${dinheiro(venda.troco)}`] : []),
    '',
    // com nota: o link do QR Code abre a NFC-e no site da SEFAZ
    nota ? `Nota fiscal (NFC-e) nº ${nota.numero}${nota.url ? `\nConsulte: ${nota.url}` : ''}` : 'Não é documento fiscal.',
  ];
  return linhas.join('\n');
}

export function textoPedido(loja: string, itens: { nome: string; comprar: number; unidade: string }[]) {
  const linhas = itens.map((i) => `• ${String(i.comprar).replace('.', ',')} ${i.unidade === 'KG' ? 'kg' : 'un'} — ${i.nome}`);
  return `Olá! Pedido do ${loja}:\n\n${linhas.join('\n')}\n\nPode me passar o valor e o prazo de entrega? Obrigado!`;
}

export function textoPedidoCliente(
  loja: string,
  itens: { nome: string; qtd: number; preco: number; unidade: string }[],
  cliente: { nome: string; entrega: boolean; endereco: string; obs: string },
) {
  const linhas = itens.map((i) => `• ${quantidade(i.qtd)}${i.unidade === 'KG' ? ' kg' : 'x'} ${i.nome} — ${dinheiro(i.qtd * i.preco)}`);
  const total = itens.reduce((t, i) => t + i.qtd * i.preco, 0);
  return [
    `Olá, ${loja}! Quero fazer um pedido:`,
    '',
    ...linhas,
    '',
    `Total aproximado: ${dinheiro(total)}`,
    `Nome: ${cliente.nome}`,
    cliente.entrega ? `Entregar em: ${cliente.endereco}` : 'Vou buscar na loja',
    cliente.obs.trim() ? `Obs.: ${cliente.obs.trim()}` : null,
  ]
    .filter((l) => l !== null)
    .join('\n');
}

export function textoResumoSemana(loja: string, semana: Painel, anterior: Painel | undefined) {
  const variacao =
    anterior && anterior.faturamento > 0
      ? ` (${semana.faturamento >= anterior.faturamento ? '+' : ''}${(((semana.faturamento - anterior.faturamento) / anterior.faturamento) * 100).toFixed(0)}% sobre a semana anterior)`
      : '';
  return [
    `📊 Resumo da semana — ${loja}`,
    '',
    `Vendas: ${dinheiro(semana.faturamento)}${variacao}`,
    `Atendimentos: ${semana.qtd_vendas} · Ticket médio: ${dinheiro(semana.ticket_medio)}`,
    `Lucro bruto: ${dinheiro(semana.lucro_bruto)}`,
    `Fiado na rua: ${dinheiro(semana.fiado_a_receber)} (${semana.clientes_devendo} cliente(s))`,
    '',
    'Mais vendidos:',
    ...semana.top_produtos.slice(0, 5).map((p, i) => `${i + 1}. ${p.nome} — ${dinheiro(p.receita)}`),
    ...(semana.abaixo_minimo.length ? ['', `⚠️ ${semana.abaixo_minimo.length} produto(s) abaixo do mínimo`] : []),
    ...(semana.vencendo.length ? [`⚠️ ${semana.vencendo.length} lote(s) vencendo`] : []),
  ].join('\n');
}
