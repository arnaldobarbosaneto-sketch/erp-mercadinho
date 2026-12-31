// Conferência local: SUPABASE_URL=https://banco.local SUPABASE_ANON_KEY=a TURN_ID=i TURN_TOKEN=t deno run -A --node-modules-dir=none supabase/functions/rede/teste.ts
import { atender } from './index.ts';
let meus: unknown = [];
let admin = false;
let logado = true;
let cloudflare = 0;
globalThis.fetch = (async (i: Request | string | URL, o?: RequestInit) => {
  const u = new Request(i as string, o).url;
  if (u.endsWith('/rpc/meus_chamados')) return logado ? Response.json(meus) : Response.json({ message: 'permission denied' }, { status: 401 });
  if (u.endsWith('/rpc/plataforma_chamados')) return admin ? Response.json([]) : Response.json({ message: 'Só o dono do sistema' }, { status: 400 });
  cloudflare++;
  return Response.json({ iceServers: [{ urls: ['turn:x'], username: 'u', credential: 'c' }] }, { status: 201 });
}) as typeof fetch;
const chamar = async () => (await atender(new Request('https://f.local', { method: 'POST', headers: { authorization: 'Bearer x' }, body: '{}' }))).status;
const certo = (ok: boolean, o: string) => { if (!ok) throw new Error(o); };
const pedido = (min: number, texto = 'Pedido de acesso remoto: abc') => [{ criado_em: new Date(Date.now() - min * 60_000).toISOString(), mensagens: [{ texto }] }];
certo((await chamar()) === 403, 'loja sem pedido não recebe');
meus = pedido(1, 'Como desfaço uma venda?'); certo((await chamar()) === 403, 'pedido comum não serve');
meus = pedido(120); certo((await chamar()) === 403, 'pedido velho não serve');
certo(cloudflare === 0, 'nada foi pedido à Cloudflare até aqui');
meus = pedido(1); certo((await chamar()) === 200, 'quem pediu acesso agora recebe');
meus = []; admin = true; certo((await chamar()) === 200, 'o painel recebe');
logado = false; certo((await chamar()) === 403, 'sem login não recebe');
console.log('REDE: TESTES PASSARAM');
Deno.exit(0);
