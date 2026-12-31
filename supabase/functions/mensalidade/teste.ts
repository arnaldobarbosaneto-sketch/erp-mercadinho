// Conferência local: SUPABASE_URL=https://banco.local SUPABASE_ANON_KEY=a SUPABASE_SERVICE_ROLE_KEY=s deno run -A --node-modules-dir=none supabase/functions/mensalidade/teste.ts
import { atender } from './index.ts';
let pago = true;
const pedidos: { u: string; b: any; auth: string | null }[] = [];
globalThis.fetch = (async (i: Request | string | URL, o?: RequestInit) => {
  const r = new Request(i as string, o);
  const b = r.method === 'POST' ? await r.json() : null;
  pedidos.push({ u: r.url, b, auth: r.headers.get('authorization') });
  if (r.url.endsWith('/rpc/cobranca_criar')) return b.p_plano_id === 9 ? Response.json({ message: 'Plano não encontrado' }, { status: 400 }) : Response.json({ id: 'c-1', tag: 'loja', centavos: 3500, descricao: 'Ecila' });
  if (r.url.endsWith('/links')) return Response.json({ url: 'https://checkout.infinitepay.io/x' });
  if (r.url.endsWith('/payment_check')) return Response.json({ success: true, paid: pago, amount: 3500, paid_amount: 3700 });
  if (r.url.includes('/plataforma_config')) return Response.json({ infinite_tag: 'loja' });
  return new Response(null, { status: 204 });
}) as typeof fetch;
const chamar = async (b: unknown) => {
  pedidos.length = 0;
  const r = await atender(new Request('https://f.local', { method: 'POST', headers: { authorization: 'Bearer loja' }, body: JSON.stringify(b) }));
  return { s: r.status, j: await r.json() };
};
const certo = (ok: unknown, o: string) => { if (!ok) throw new Error(`${o}: ${JSON.stringify(pedidos)}`); };
let r = await chamar({ meses: 1, plano_id: 1 });
certo(r.j.url && pedidos[0].auth === 'Bearer loja' && pedidos[1].b.items[0].price === 3500 && pedidos[1].b.order_nsu === 'c-1' && pedidos[1].b.handle === 'loja', 'cria o link com o valor do banco');
r = await chamar({ meses: 1, plano_id: 9 });
certo(r.j.erro === 'Plano não encontrado' && pedidos.length === 1, 'erro do banco não gera link');
r = await chamar({ order_nsu: 'c-1', transaction_nsu: 'T1', invoice_slug: 'F1', amount: 1 });
certo(r.s === 200 && r.j.pago && pedidos.at(-1)!.b.p_centavos === 3500, 'usa o valor respondido, não o do aviso');
pago = false;
r = await chamar({ order_nsu: 'c-1', transaction_nsu: 'T1', slug: 'F1' });
certo(r.s === 400 && !pedidos.some((p) => p.u.includes('cobranca_paga')), 'não pago não libera');
r = await chamar({ order_nsu: 'c-1', transaction_nsu: '../x', slug: 'F1' });
certo(r.s === 400 && pedidos.length === 0, 'código estranho nem consulta');
console.log('MENSALIDADE OK');
Deno.exit(0);
