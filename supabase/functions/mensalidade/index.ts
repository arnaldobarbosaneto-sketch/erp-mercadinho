// Edge Function "mensalidade": cria o link de pagamento na InfinitePay e libera a loja quando o dinheiro cai.
// No Supabase, deixe "Verify JWT" desligado: a InfinitePay avisa sem login. O aviso não tem assinatura, então
// nada é liberado pelo que chega aqui; a função pergunta à InfinitePay e o banco confere o valor (migração 028).
import { createClient } from 'npm:@supabase/supabase-js@2';

const API = 'https://api.checkout.infinitepay.io';
const SITE = 'https://ecilasistemas.com.br';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info' };
const url = Deno.env.get('SUPABASE_URL')!;
const resposta = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers: CORS });
const codigo = (v: unknown) => (typeof v === 'string' && /^[\w-]{1,100}$/.test(v) ? v : null);

async function infinite(caminho: string, corpo: unknown) {
  const r = await fetch(`${API}/${caminho}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error(`InfinitePay ${caminho} ${r.status}: ${JSON.stringify(j)}`);
  return j;
}

async function criar(req: Request, b: Record<string, unknown>) {
  const loja = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: req.headers.get('authorization') ?? '' } },
  });
  const { data: c, error } = await loja.rpc('cobranca_criar', { p_meses: b.meses, p_plano_id: b.plano_id });
  if (error) return resposta({ erro: error.message });
  const link = await infinite('links', {
    handle: c.tag,
    order_nsu: c.id,
    redirect_url: `${SITE}/pagamento.html`,
    webhook_url: `${url}/functions/v1/mensalidade`,
    items: [{ quantity: 1, price: c.centavos, description: c.descricao }],
  });
  if (!/^https:\/\//.test(link.url)) throw new Error(`InfinitePay sem link: ${JSON.stringify(link)}`);
  return resposta({ url: link.url });
}

// chega da InfinitePay (invoice_slug) e da página de volta do cliente (slug)
async function confirmar(b: Record<string, unknown>) {
  const id = codigo(b.order_nsu);
  const transacao = codigo(b.transaction_nsu);
  const fatura = codigo(b.invoice_slug ?? b.slug);
  if (!id || !transacao || !fatura) return resposta({ pago: false }, 400);
  const sb = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: cfg } = await sb.from('plataforma_config').select('infinite_tag').eq('id', 1).single();
  const p = await infinite('payment_check', { handle: cfg?.infinite_tag, order_nsu: id, transaction_nsu: transacao, slug: fatura });
  if (p.paid !== true) return resposta({ pago: false }, 400);
  const { error } = await sb.rpc('cobranca_paga', {
    p_id: id,
    p_transacao: transacao,
    p_fatura: fatura,
    p_centavos: Math.min(Number(p.amount), Number(p.paid_amount)),
  });
  if (error) throw new Error(error.message);
  return resposta({ pago: true });
}

export async function atender(req: Request) {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  try {
    const b = await req.json();
    return await (b.order_nsu ? confirmar(b) : criar(req, b));
  } catch (e) {
    console.error(e); // aparece em Edge Functions → mensalidade → Logs
    return resposta({ pago: false, erro: 'Não deu para falar com a InfinitePay agora. Tente de novo em instantes.' }, 400);
  }
}
if (import.meta.main) Deno.serve(atender);
