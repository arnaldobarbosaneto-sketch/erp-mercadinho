// Edge Function "notificar": manda para os celulares os avisos que estão na fila (tabela notificacoes).
// O relógio do banco (migração 017) chama a cada minuto. Na 1ª vez cria as chaves do push sozinha.
// No Supabase, deixe "Verify JWT" desligado nesta função: o relógio chama sem login, e quem chamar
// só faz sair o que já está na fila.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { generateRequestDetails, generateVAPIDKeys } from 'npm:web-push-neo@0.1.2';

const CONTATO = 'https://arnaldobarbosaneto-sketch.github.io/erp-mercadinho/';
type Chaves = { publica: string; privada: string };
type Aparelho = { endpoint: string; p256dh: string; auth: string };
type Aviso = { id: number; titulo: string; corpo: string; rota: string; tipo: string; aparelhos: Aparelho[] };

export async function novasChaves(): Promise<Chaves> {
  const k = await generateVAPIDKeys();
  return { publica: k.publicKey, privada: k.privateKey };
}

export function montar(chaves: Chaves, n: Aviso, a: Aparelho) {
  return generateRequestDetails(
    { endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
    JSON.stringify({ titulo: n.titulo, corpo: n.corpo, rota: n.rota, id: n.id }),
    {
      TTL: 86400,
      urgency: n.tipo === 'na_hora' ? 'high' : 'normal',
      vapidDetails: { subject: CONTATO, publicKey: chaves.publica, privateKey: chaves.privada },
    },
  );
}

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

async function chaves(): Promise<Chaves> {
  const atual = await sb.from('push_config').select('publica, privada').eq('id', 1).maybeSingle();
  if (atual.data) return atual.data;
  await sb.from('push_config').upsert({ id: 1, ...(await novasChaves()) }, { onConflict: 'id', ignoreDuplicates: true });
  return (await sb.from('push_config').select('publica, privada').eq('id', 1).single()).data!;
}

Deno.serve(async () => {
  const k = await chaves();
  const { data, error } = await sb.rpc('push_pegar');
  if (error) return new Response(error.message, { status: 500 });
  const fila = (data ?? []) as Aviso[];
  let enviadas = 0;
  let falhas = 0;
  for (const n of fila)
    for (const a of n.aparelhos) {
      try {
        const r = await montar(k, n, a);
        const resp = await fetch(r.endpoint, { method: r.method, headers: r.headers, body: r.body });
        // aparelho que desinstalou ou trocou de navegador: sai da lista
        if (resp.status === 404 || resp.status === 410) await sb.from('push_inscricoes').delete().eq('endpoint', a.endpoint);
        if (resp.ok) enviadas++;
        else falhas++;
      } catch {
        falhas++;
      }
    }
  return Response.json({ avisos: fila.length, enviadas, falhas });
});
