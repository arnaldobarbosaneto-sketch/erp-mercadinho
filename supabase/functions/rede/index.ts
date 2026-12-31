// Edge Function "rede": senha de 2 horas para o servidor que liga dois computadores quando a internet de um deles
// bloqueia a ligação direta (dados móveis, principalmente). Segredos no Supabase: TURN_ID e TURN_TOKEN, da Cloudflare.
// Só recebe quem está em atendimento: o cliente que acabou de pedir acesso remoto ou quem administra o sistema.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info' };
const resposta = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers: CORS });

type Chamado = { criado_em: string; mensagens: { texto: string }[] };
export const emAtendimento = (lista: Chamado[] | null, agora = Date.now()) =>
  !!lista?.some((c) => agora - Date.parse(c.criado_em) < 90 * 60_000 && c.mensagens[0]?.texto.startsWith('Pedido de acesso remoto: '));

export async function atender(req: Request) {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const [id, token] = [Deno.env.get('TURN_ID'), Deno.env.get('TURN_TOKEN')];
  if (!id || !token) return resposta({ erro: 'não configurado' }, 503);
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: req.headers.get('authorization') ?? '' } },
  });
  // as duas funções do banco já conferem quem é: uma só devolve os próprios pedidos, a outra só responde ao administrador
  const meus = await sb.rpc('meus_chamados');
  if (meus.error || (!emAtendimento(meus.data) && (await sb.rpc('plataforma_chamados')).error)) return resposta({ erro: 'sem atendimento aberto' }, 403);
  const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ ttl: 7200 }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  const j = await r?.json().catch(() => null);
  if (!r?.ok || !Array.isArray(j?.iceServers)) {
    console.error('Cloudflare TURN', r?.status); // sem o corpo: pode trazer a senha
    return resposta({ erro: 'indisponível' }, 502);
  }
  return resposta({ iceServers: j.iceServers });
}
Deno.serve(atender);
