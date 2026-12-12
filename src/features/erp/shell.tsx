import { Outlet, Link, useLocation, useNavigate } from '@tanstack/react-router';
import { TravaPin } from './preferencias';
import { ChevronRight, LogOut, Menu, Store } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase';
import { LojaProvider, useLoja } from './loja';
import { nav, navMais, navPrincipal } from './nav';
import { erro } from './shared';

export function Shell({ userId }: { userId: string }) {
  return (
    <TravaPin userId={userId}>
      <LojaProvider userId={userId}>
        <Layout />
      </LojaProvider>
    </TravaPin>
  );
}

function SeletorLoja({ className = '' }: { className?: string }) {
  const { ativas, loja, setLojaId } = useLoja();
  if (ativas.length < 2) return <span className={`truncate font-medium ${className}`}>{loja.nome}</span>;
  return (
    <select aria-label="Loja" className={`h-10 max-w-48 font-medium ${className}`} value={loja.id} onChange={(e) => setLojaId(e.target.value)}>
      {ativas.map((l) => (
        <option key={l.id} value={l.id}>
          {l.nome}
        </option>
      ))}
    </select>
  );
}

function Layout() {
  const path = useLocation({ select: (s) => s.pathname });
  const navigate = useNavigate();
  const ativo = (to: string) => path === to || path.startsWith(`${to}/`);
  const atual = nav.find((n) => ativo(n.to));
  const emMais = path === '/mais' || navMais.some((n) => ativo(n.to));

  async function sair() {
    const { error } = await supabase.auth.signOut();
    if (error) return erro(error);
    await navigate({ to: '/auth' });
  }

  return (
    <div className="app-layout">
      <aside className="sidebar no-print">
        <Link to="/painel" className="brand">
          <span className="brand-icon">
            <Store size={24} />
          </span>
          <span>
            ERP <strong>Mercadinho</strong>
          </span>
        </Link>
        <div className="sidebar-shop">
          <span className="text-xs text-muted-foreground">LOJA</span>
          <div className="mt-1">
            <SeletorLoja className="w-full" />
          </div>
        </div>
        <nav className="grid gap-1 overflow-y-auto">
          {nav.map((n) => (
            <Button
              asChild
              variant="ghost"
              key={n.to}
              className={`h-11 justify-start gap-3 px-5 ${ativo(n.to) ? 'bg-primary/8 text-primary hover:bg-primary/10' : 'text-muted-foreground'}`}
            >
              <Link to={n.to}>
                <n.icon size={20} />
                {n.label}
                {ativo(n.to) && <ChevronRight className="ml-auto" />}
              </Link>
            </Button>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="topbar no-print">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <Store className="size-5 shrink-0 text-primary" />
            <SeletorLoja />
            <ChevronRight className="hidden size-4 text-muted-foreground md:block" />
            <span className="hidden text-muted-foreground md:block">{atual?.label ?? ''}</span>
          </div>
          <Button variant="ghost" onClick={sair} className="text-muted-foreground">
            <LogOut />
            Sair
          </Button>
        </header>
        <main className="main-content">
          <Outlet />
        </main>
      </div>
      <nav className="bottom-nav no-print">
        {[...navPrincipal, { to: '/mais' as const, label: 'Mais', icon: Menu }].map((n) => {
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
