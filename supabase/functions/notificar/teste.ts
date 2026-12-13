// Conferência local: deno run -A --node-modules-dir=none supabase/functions/notificar/teste.ts
import { montar, novasChaves } from './index.ts';
// um "celular" de mentira: chave e segredo como o navegador gera
const cel = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const p256dh = b64(new Uint8Array(await crypto.subtle.exportKey('raw', cel.publicKey)));
const auth = b64(crypto.getRandomValues(new Uint8Array(16)));
const k = await novasChaves();
if (k.publica.length !== 87) throw new Error('chave pública deveria ter 65 bytes: ' + k.publica.length);
const r = await montar(k, { id: 1, titulo: 'Teste', corpo: 'oi', rota: '/inicio', tipo: 'na_hora', aparelhos: [] }, { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh, auth });
const h = new Headers(r.headers);
console.log(r.method, r.endpoint, h.get('authorization')?.slice(0, 22), h.get('content-encoding'), h.get('urgency'), h.get('ttl'), r.body?.byteLength);
if (!/^vapid t=.+k=/.test(h.get('authorization') ?? '') || h.get('content-encoding') !== 'aes128gcm' || h.get('urgency') !== 'high') throw new Error('cabeçalhos errados');
console.log('PUSH OK');
Deno.exit(0);
