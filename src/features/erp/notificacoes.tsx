import { useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bell, BellOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { supabase } from '@/lib/supabase';
import { useAcesso } from './acesso';
import { rodar } from './acoes';
import { chamar, chaveBytes, fazer, gravar, tabela } from './avancado';
import { desktop } from './desktop';


const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const instalado = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const temPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const aparelho = () => {
  const ua = navigator.userAgent;
  return /Android/.test(ua) ? 'Android' : ios() ? 'iPhone' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Outro';
};

type Prefs = { alertas: boolean; resumo: boolean; na_hora: boolean; equipe: boolean };
const rotulos: Record<keyof Prefs, [string, string]> = {
  alertas: ['Alertas da manhã', 'Às 8h: contas vencidas, falta de estoque, saldo que vai ficar negativo…'],
  resumo: ['Resumo do dia', 'Às 21h: quanto vendeu, lucro e o que precisa de atenção'],
  na_hora: ['Na hora em que acontece', 'Caixa fechado com falta ou sobra, venda cancelada, desconto grande, sangria, devolução, ponto batido'],
  equipe: ['Equipe', 'Tarefa nova, comunicado no mural e lembrete de bater o ponto'],
};

// liga e desliga os avisos neste aparelho; Ajustes põe as preferências embaixo
export function AvisosNoAparelho({ children }: { children?: ReactNode }) {
  const [inscrito, setInscrito] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (desktop || !temPush()) return setInscrito(false);
    void navigator.serviceWorker.getRegistration().then(async (r) => setInscrito(!!(await r?.pushManager.getSubscription())));
  }, []);

  async function ativar() {
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== 'granted')
        return void toast.error('Notificações bloqueadas. Libere nas configurações do navegador para este site e tente de novo.');
      const chave = await chamar<string | null>('chave_push');
      if (!chave) return void toast.error('O envio de notificações ainda não foi ligado no Supabase. Faça o passo a passo e espere 1 minuto.');
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveBytes(chave) });
      const j = sub.toJSON();
      const r = await rodar(() => gravar('push_inscricoes', 'upsert', { endpoint: j.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth, aparelho: aparelho() }));
      if (r.ok) {
        setInscrito(true);
        toast.success('Notificações ligadas neste aparelho');
      }
    } catch (e) {
      toast.error(`Não foi possível ligar: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(false);
    }
  }
  async function desativar() {
    setBusy(true);
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (sub) {
      await gravar('push_inscricoes', 'delete', null, { endpoint: sub.endpoint });
      await sub.unsubscribe();
    }
    setInscrito(false);
    setBusy(false);
  }
  async function testar() {
    if ((await rodar(() => fazer('testar_notificacao'))).ok) toast.info(desktop ? 'O aviso aparece em alguns segundos' : 'O aviso chega em até 1 minuto');
  }

  return (
    <section className="metric-card mb-4 grid max-w-xl gap-3">
      <h3 className="flex items-center gap-2 font-semibold">
        <Bell className="size-4" />
        Notificações
      </h3>
      {desktop ? (
        <p className="text-sm text-muted-foreground">No programa do Windows, os avisos aparecem no canto da tela enquanto ele estiver aberto (pode deixar minimizado).</p>
      ) : !temPush() || (ios() && !instalado()) ? (
        <p className="text-sm text-muted-foreground">
          {ios()
            ? 'No iPhone, abra o sistema pelo Safari, toque em Compartilhar → "Adicionar à Tela de Início", abra pelo ícone novo e volte aqui.'
            : 'Este navegador não recebe notificações. Use o Chrome, o Edge ou o Firefox.'}
        </p>
      ) : inscrito ? (
        <div className="flex flex-wrap gap-2">
          <span className="flex-1 self-center text-sm text-success">Ligadas neste aparelho</span>
          <Button variant="outline" size="sm" disabled={busy} onClick={desativar}>
            <BellOff />
            Desligar
          </Button>
        </div>
      ) : (
        <Button disabled={busy || inscrito === null} onClick={ativar}>
          <Bell />
          Ligar notificações neste aparelho
        </Button>
      )}
      {(desktop || inscrito) && (
        <Button variant="ghost" size="sm" className="justify-self-start" onClick={testar}>
          Mandar um aviso de teste
        </Button>
      )}
      {children}
    </section>
  );
}

export function AjustesNotificacoes() {
  const dono = useAcesso().papel === 'dono';
  const qc = useQueryClient();
  const prefs = useQuery({ queryKey: ['erp', 'pref-notificacao'], queryFn: async () => (await tabela<Prefs>('preferencias_notificacao'))[0] });
  const valor = (k: keyof Prefs) => prefs.data?.[k] ?? true;
  const tipos = (dono ? ['alertas', 'resumo', 'na_hora'] : ['equipe']) as (keyof Prefs)[];

  return (
    <AvisosNoAparelho>
      <div className="grid gap-2 border-t pt-3">
        {tipos.map((k) => (
          <label key={k} className="flex items-center gap-3 text-sm">
            <span className="flex-1">
              <span className="block font-medium">{rotulos[k][0]}</span>
              <span className="block text-xs text-muted-foreground">{rotulos[k][1]}</span>
            </span>
            <Switch
              checked={valor(k)}
              onCheckedChange={async (v) => {
                const r = await rodar(() => gravar('preferencias_notificacao', 'upsert', { ...{ alertas: true, resumo: true, na_hora: true, equipe: true }, ...prefs.data, [k]: v }));
                if (r.ok) await qc.invalidateQueries({ queryKey: ['erp', 'pref-notificacao'] });
              }}
            />
          </label>
        ))}
        <p className="text-xs text-muted-foreground">Vale para todos os seus aparelhos.</p>
      </div>
    </AvisosNoAparelho>
  );
}

// no programa do Windows não existe push: os avisos chegam pelo Realtime enquanto ele está aberto
export function useAvisosNoComputador(userId: string) {
  useEffect(() => {
    if (!desktop) return;
    const canal = supabase
      .channel(`avisos-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notificacoes', filter: `para_usuario=eq.${userId}` }, ({ new: n }) => {
        const aviso = new Notification(String(n.titulo), { body: String(n.corpo ?? ''), icon: './icons/icon-192.png', tag: String(n.id) });
        aviso.onclick = () => {
          void desktop?.mostrar?.();
          location.hash = `#${n.rota}`;
        };
      })
      .subscribe();
    return () => void supabase.removeChannel(canal);
  }, [userId]);
}
