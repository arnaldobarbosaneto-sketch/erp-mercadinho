// Troca em andamento: o comprovante guarda o que volta e o PDV usa o valor como crédito na venda nova.
// Nada é gravado no banco até a venda nova ser confirmada (a função trocar faz tudo de uma vez).
export type Troca = { vendaId: string; itens: { venda_item_id: string; quantidade: number }[]; valor: number; quando: string };

export const trocaKey = (userId: string) => `erp-mercadinho:troca:${userId}`;

export function lerTroca(raw: string | null): Troca | null {
  try {
    const t = JSON.parse(raw ?? 'null') as Troca | null;
    return t && typeof t.vendaId === 'string' && Array.isArray(t.itens) && typeof t.valor === 'number' ? t : null;
  } catch {
    return null;
  }
}
