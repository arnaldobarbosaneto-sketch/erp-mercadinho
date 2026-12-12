import { Outlet, Link, useLocation, useNavigate } from '@tanstack/react-router';
import { LayoutDashboard, ShoppingBasket, Package, UsersRound, Wallet, LogOut, Store, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { NOME_LOJA } from '@/config';
import { supabase } from '@/lib/supabase';
import { erro } from './shared';

const nav = [
  { to: '/painel', label: 'Painel', icon: LayoutDashboard },
  { to: '/vender', label: 'Vender', icon: ShoppingBasket },
  { to: '/produtos', label: 'Produtos', icon: Package },
  { to: '/fiado', label: 'Fiado', icon: UsersRound },
  { to: '/caixa', label: 'Caixa', icon: Wallet },
] as const;

export function Shell() {
  const path = useLocation({ select: (s) => s.pathname });
  const navigate = useNavigate();
  const atual = nav.find((n) => path.startsWith(n.to));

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
          <span className="text-xs text-muted-foreground">SUA LOJA</span>
          <p className="mt-1 font-medium">{NOME_LOJA}</p>
        </div>
        <nav className="grid gap-2">
          {nav.map((n) => (
            <Button
              asChild
              variant="ghost"
              key={n.to}
              className={`h-12 justify-start gap-3 px-5 ${path.startsWith(n.to) ? 'bg-primary/8 text-primary hover:bg-primary/10' : 'text-muted-foreground'}`}
            >
              <Link to={n.to}>
                <n.icon size={20} />
                {n.label}
                {path.startsWith(n.to) && <ChevronRight className="ml-auto" />}
              </Link>
            </Button>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="topbar no-print">
          <div className="flex items-center gap-2 text-sm">
            <Store className="size-5 text-primary" />
            <span className="font-medium">{NOME_LOJA}</span>
            <ChevronRight className="hidden size-4 text-muted-foreground md:block" />
            <span className="hidden text-muted-foreground md:block">{atual?.label ?? 'Comprovante'}</span>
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
        {nav.map((n) => (
          <Button
            asChild
            variant="ghost"
            key={n.to}
            className={`h-14 flex-col gap-1 px-1 text-[11px] ${path.startsWith(n.to) ? 'text-primary' : 'text-muted-foreground'}`}
          >
            <Link to={n.to}>
              <n.icon className="size-5" />
              {n.label}
            </Link>
          </Button>
        ))}
      </nav>
    </div>
  );
}
