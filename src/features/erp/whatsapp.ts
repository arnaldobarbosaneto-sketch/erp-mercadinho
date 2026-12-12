import { dataHora, dinheiro, quantidade } from './format';
import { formaLabel } from './model';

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

type VendaTexto = { criado_em: string; subtotal: number; desconto: number; total: number; troco: number; lojas: { nome: string } | null };
type ItemTexto = { descricao: string; quantidade: number; preco_unitario: number; total: number };

export function textoComprovante(venda: VendaTexto, itens: ItemTexto[], pagamentos: { forma: string; valor: number }[]) {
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
    'Não é documento fiscal.',
  ];
  return linhas.join('\n');
}
