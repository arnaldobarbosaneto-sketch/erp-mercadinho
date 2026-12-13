import { dinheiro, quantidade } from './format';

// detalhe do histórico em uma linha para gente ler
export function resumoAuditoria(d: Record<string, unknown>) {
  const r = (k: string) => (d[k] == null ? null : dinheiro(Number(d[k])));
  const partes = [
    (d.produto ?? d.cliente) != null && String(d.produto ?? d.cliente),
    d.quantidade != null && `${quantidade(Number(d.quantidade))} un.`,
    d.desconto != null && `${r('desconto')} de ${r('subtotal')}`,
    d.total != null && `total ${r('total')}`,
    d.valor != null && r('valor'),
    d.de != null && `${r('de')} → ${r('para')}`,
    d.esperado != null && `esperado ${r('esperado')}, contado ${r('contado')} (${Number(d.diferenca) >= 0 ? 'sobra' : 'falta'} ${dinheiro(Math.abs(Number(d.diferenca)))})`,
    d.deve != null && `devia ${r('deve')} + ${r('compra')}, limite ${r('limite')}`,
    d.motivo && `motivo: ${String(d.motivo)}`,
  ];
  return partes.filter(Boolean).join(' · ');
}
