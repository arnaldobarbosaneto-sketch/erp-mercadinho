import { Navigate, Outlet, Link, useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { AcessoProvider, barraDoCaixa, caixaPode, useAcesso } from './acesso';
import { enviarFila } from './fila';
import { fiscal, sincronizarNotas } from './fiscal';
import { estadoFiscalQuery } from './fiscal-ajustes';
import { FilaAviso } from './fila-aviso';
import { useAvisosNoComputador } from './notificacoes';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { gerarContasFixas } from './api';
import { TravaPin } from './preferencias';
import { ChevronRight, CircleHelp, Keyboard, LogOut, Menu } from 'lucide-react';
import { Ajuda } from './ajuda';
import { meusChamadosQuery } from './chamados';
import { AjudaAtalhos, rotaDaTecla } from './atalhos';
import { ConviteInstalar } from './instalar';
import { ConviteUsuario } from './convite-usuario';
import { carregarLeitor } from './scanner';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase';
import { LojaProvider, useLoja } from './loja';
import { grupos, nav, rotasNav } from './nav';
import { PRODUTO, SIMBOLO } from './marca';
import { AparenciaProvider, useAparencia } from './aparencia';
import type { User } from '@supabase/supabase-js';
import { erro } from './shared';
import { AvisoAssinatura, TravaAssinatura } from './assinatura';
import { FaixaTelaRemota } from './tela-remota';

export function Shell({ user }: { user: User }) {
  return (
    <TravaPin userId={user.id}>
      <AcessoProvider>
        <ComAparencia user={user} />
      </AcessoProvider>
    </TravaPin>
  );
}

function ComAparencia({ user }: { user: User }) {
  const acesso = useAcesso();
  useAvisosNoComputador(user.id);
  return (
    <AparenciaProvider user={user} rotas={rotasNav} doDono={acesso.papel === 'caixa' ? (acesso.aparencia ?? null) : undefined}>
      <LojaProvider userId={user.id}>
        <Layout />
      </LojaProvider>
    </AparenciaProvider>
  );
}

function Logo({ className }: { className: string }) {
  const { aparencia } = useAparencia();
  return aparencia.logo ? <img src={aparencia.logo} alt="" className={`${className} object-contain`} /> : null;
}

function SeletorLoja({ className = '' }: { className?: string }) {
  const { ativas, loja, setLojaId } = useLoja();
  if (ativas.length < 2) return <span className={`truncate font-medium ${className}`}>{loja.nome}</span>;
  return (
    <select aria-label="Loja" className={`h-9 max-w-48 font-medium ${className}`} value={loja.id} onChange={(e) => setLojaId(e.target.value)}>
      {ativas.map((l) => (
        <option key={l.id} value={l.id}>
          {l.nome}
        </option>
      ))}
    </select>
  );
}

function Layout() {
  const qc = useQueryClient();
  const acesso = useAcesso();
  const dono = acesso.papel === 'dono';
  // lança as contas fixas do mês (o banco não duplica, então pode rodar em todo aparelho)
  useEffect(() => {
    if (!dono) return;
    void gerarContasFixas().then(async (n) => {
      if (n <= 0) return;
      toast.info(`${n} conta(s) fixa(s) do mês lançada(s) no Financeiro`);
      await qc.invalidateQueries({ queryKey: ['erp'] });
    });
  }, [qc, dono]);
  // vendas feitas sem internet sobem quando ela volta (e de tempos em tempos)
  useEffect(() => {
    const subir = () =>
      void enviarFila().then(async (n) => {
        if (n <= 0) return;
        toast.success(`${n} venda(s) feita(s) sem internet enviada(s)`);
        await qc.invalidateQueries({ queryKey: ['erp'] });
      });
    subir();
    void sincronizarNotas();
    const notas = setInterval(() => void sincronizarNotas(), 5 * 60_000);
    window.addEventListener('online', subir);
    const t = setInterval(subir, 30_000);
    return () => {
      window.removeEventListener('online', subir);
      clearInterval(t);
      clearInterval(notas);
    };
  }, [qc]);
  const path = useLocation({ select: (s) => s.pathname });
  const navigate = useNavigate();
  const ativo = (to: string) => path === to || path.startsWith(`${to}/`);
  const atual = nav.find((n) => ativo(n.to));
  const { aparencia } = useAparencia();
  const permitidos = nav.filter((n) => (dono || caixaPode(n.to)) && !aparencia.ocultas.includes(n.to));
  const rotasBarra = dono ? aparencia.barra : barraDoCaixa(aparencia.barra);
  const barra = rotasBarra.map((to) => nav.find((n) => n.to === to)!).filter(Boolean);
  const emMais = path === '/mais' || !barra.some((n) => ativo(n.to));
  const respondido = useQuery(meusChamadosQuery).data?.some((c) => !c.lido);
  const [ajuda, setAjuda] = useState(false);
  const [suporte, setSuporte] = useState(false);
  // telas, câmera, QR do Pix e gráfico baixam depois que o sistema abriu: ficam guardados para quando faltar internet
  const router = useRouter();
  useEffect(() => {
    const t = setTimeout(() => {
      if (!navigator.onLine) return;
      const telas = Object.values(router.routesById).map((rota) => router.loadRouteChunk(rota));
      void Promise.all([carregarLeitor(), import('qrcode'), import('./grafico-dia'), ...telas]).catch(() => {});
    }, 4000);
    return () => clearTimeout(t);
  }, [router]);
  useEffect(() => {
    const rotas = permitidos.map((n) => n.to);
    function tecla(e: KeyboardEvent) {
      if (e.key === 'F1' && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setAjuda(true);
        return;
      }
      const to = rotaDaTecla(e, rotas);
      if (!to) return;
      e.preventDefault(); // F3 é "localizar" no navegador
      if (to !== path) void navigate({ to });
    }
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [permitidos, path, navigate]);

  async function sair() {
    const { error } = await supabase.auth.signOut();
    if (error) return erro(error);
    await navigate({ to: '/auth' });
  }

  return (
    <div className="app-layout">
      <aside className="sidebar no-print">
        <Link to="/inicio" className="brand">
          {aparencia.logo ? (
            <Logo className="h-9 max-w-[180px]" />
          ) : (
            <>
              <img src={SIMBOLO} alt="" className="h-8 w-auto" />
              <strong className="text-base">{PRODUTO}</strong>
            </>
          )}
        </Link>
        <div className="sidebar-shop">
          <SeletorLoja className="w-full" />
        </div>
        <nav className="menu" aria-label="Menu">
          {grupos.map((g) => {
            const itens = permitidos.filter((n) => n.grupo === g);
            if (itens.length === 0) return null;
            // o grupo da tela aberta (e a Operação) começam abertos; o resto a pessoa abre
            return (
              <details key={g} className="menu-grupo" open={g === 'Operação' || g === atual?.grupo || undefined}>
                <summary>
                  {g}
                  <ChevronRight className="size-3.5" />
                </summary>
                {itens.map((n) => (
                  <Link key={n.to} to={n.to} className="menu-item" data-ativo={ativo(n.to) || undefined} aria-current={ativo(n.to) ? 'page' : undefined}>
                    <n.icon />
                    {n.label}
                  </Link>
                ))}
              </details>
            );
          })}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="topbar no-print">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            {aparencia.logo ? <Logo className="h-8 max-w-24 shrink-0 md:hidden" /> : <img src={SIMBOLO} alt="" className="h-6 w-auto shrink-0 md:hidden" />}
            <SeletorLoja className="md:hidden" />
            {atual && (
              <span className="hidden truncate text-muted-foreground md:block">
                {atual.grupo} / <span className="font-medium text-foreground">{atual.label}</span>
              </span>
            )}
          </div>
          <div className="flex items-center">
            <Button variant="ghost" onClick={() => setAjuda(true)} className="hidden text-muted-foreground md:inline-flex" title="Atalhos do teclado (F1)">
              <Keyboard />
              Atalhos
            </Button>
            <Button variant="ghost" onClick={() => setSuporte(true)} className="text-muted-foreground" aria-label={respondido ? 'Ajuda: o suporte respondeu' : 'Ajuda'}>
              <CircleHelp />
              <span className="hidden md:inline">Ajuda</span>
              {respondido && <span className="badge status-open">Respondido</span>}
            </Button>
            <Button variant="ghost" onClick={sair} className="text-muted-foreground">
              <LogOut />
              Sair
            </Button>
          </div>
        </header>
        <ConviteInstalar />
        {(path === '/inicio' || path === '/painel') && <ConviteUsuario />}
        <FilaAviso />
        <NotasPendentes />
        <FaixaTelaRemota />
        <AvisoAssinatura />
        <main className="main-content">
          {dono || caixaPode(path) ? (
            <TravaAssinatura path={path}>
              <Outlet />
            </TravaAssinatura>
          ) : (
            <Navigate to="/vender" />
          )}
        </main>
      </div>
      <Ajuda open={suporte} onClose={() => setSuporte(false)} tela={atual?.label ?? path} onAtalhos={() => (setSuporte(false), setAjuda(true))} />
      <AjudaAtalhos open={ajuda} onClose={() => setAjuda(false)} nomes={Object.fromEntries(permitidos.map((n) => [n.to, n.label]))} />
      <nav className="bottom-nav no-print">
        {[...barra, { to: '/mais' as const, label: 'Mais', icon: Menu }].map((n) => {
          const marcado = n.to === '/mais' ? emMais : ativo(n.to);
          return (
            <Button asChild variant="ghost" key={n.to} className={`h-14 flex-col gap-1 px-1 text-[11px] ${marcado ? 'text-primary' : 'text-muted-foreground'}`}>
              <Link to={n.to}>
                <n.icon className="size-5" />
                {n.label}
              </Link>
            </Button>
          );
        })}
      </nav>
    </div>
  );
}

// NFC-e emitida sem internet: a SEFAZ aceita até 24 h depois (o programa tenta mandar sozinho a cada 5 min)
function NotasPendentes() {
  const { data } = useQuery({ ...estadoFiscalQuery, refetchInterval: 5 * 60_000 });
  if (!fiscal || !data?.pendentes) return null;
  return (
    <Link to="/notas" className="no-print block bg-warning-soft px-4 py-2 text-center text-sm">
      {data.pendentes} nota(s) fiscal(is) esperando internet para ir à SEFAZ. Toque para ver.
    </Link>
  );
}
