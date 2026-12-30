import { Link, lazyRouteComponent, useLocation } from '@tanstack/react-router';
import type { User } from '@supabase/supabase-js';
import { useQuery } from '@tanstack/react-query';
import { House, LifeBuoy, LogOut, Settings, Store, UserPlus } from 'lucide-react';
import { Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { PRODUTO, SIMBOLO } from '@/features/erp/marca';
import { ABAS, chamadosQuery, errosQuery, interessadosQuery, type Aba } from '@/features/erp/pendencias';
import { erro, Loading } from '@/features/erp/shared';
import { supabase } from '@/lib/supabase';

const Painel = lazyRouteComponent(() => import('./plataforma'), 'PainelSistema');
const itens = {
  inicio: ['Início', House],
  pedidos: ['Pedidos', LifeBuoy],
  lojas: ['Lojas', Store],
  contatos: ['Contatos', UserPlus],
  config: ['Ajustes', Settings],
} as const;

export function PainelDono({ user }: { user: User }) {
  const aba = useLocation({ select: (l) => ABAS.find((a) => a === (l.search as { aba?: string }).aba) }) ?? 'inicio';
  const chamados = useQuery(chamadosQuery).data?.filter((c) => c.status === 'aberto').length ?? 0;
  const erros = useQuery(errosQuery).data?.length ?? 0;
  const contatos = useQuery(interessadosQuery).data?.filter((i) => !i.atendido).length ?? 0;
  const quantos: Partial<Record<Aba, number>> = { pedidos: chamados + erros, contatos };

  async function sair() {
    const { error } = await supabase.auth.signOut();
    if (error) return erro(error);
    location.reload(); // limpa os dados das contas da memória
  }
  return (
    <div className="app-layout">
      <aside className="sidebar no-print">
        <Link to="/plataforma" className="brand">
          <img src={SIMBOLO} alt="" className="h-8 w-auto" />
          <strong className="text-base">{PRODUTO}</strong>
        </Link>
        <div className="sidebar-shop">
          <span className="block text-sm font-medium">Administração</span>
          <span className="block truncate text-xs opacity-70">{user.email}</span>
        </div>
        <nav className="menu" aria-label="Menu">
          {ABAS.map((a) => {
            const [nome, Icone] = itens[a];
            return (
              <Link key={a} to="/plataforma" search={{ aba: a }} className="menu-item" data-ativo={a === aba || undefined} aria-current={a === aba ? 'page' : undefined}>
                <Icone />
                <span className="flex-1">{nome}</span>
                {!!quantos[a] && <span className="badge bg-warning-soft text-foreground">{quantos[a]}</span>}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="topbar no-print">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <img src={SIMBOLO} alt="" className="h-6 w-auto shrink-0 md:hidden" />
            <span className="truncate text-muted-foreground">
              Administração / <span className="font-medium text-foreground">{itens[aba][0]}</span>
            </span>
          </div>
          <Button variant="ghost" onClick={sair} className="text-muted-foreground">
            <LogOut />
            Sair
          </Button>
        </header>
        <main className="main-content">
          <Suspense fallback={<Loading />}>
            <Painel aba={aba} userId={user.id} />
          </Suspense>
        </main>
      </div>
      <nav className="bottom-nav no-print" aria-label="Menu">
        {ABAS.map((a) => {
          const [nome, Icone] = itens[a];
          return (
            <Button asChild variant="ghost" key={a} className={`relative h-14 flex-col gap-1 px-1 text-[11px] ${a === aba ? 'text-primary' : 'text-muted-foreground'}`}>
              <Link to="/plataforma" search={{ aba: a }}>
                <Icone className="size-5" />
                {nome}
                {!!quantos[a] && <span className="badge absolute top-0 right-2 bg-warning-soft text-foreground">{quantos[a]}</span>}
              </Link>
            </Button>
          );
        })}
      </nav>
    </div>
  );
}
