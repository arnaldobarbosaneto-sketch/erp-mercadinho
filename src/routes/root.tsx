import { createRootRouteWithContext, createRoute, Link, Outlet, redirect } from '@tanstack/react-router';
import { lerAparencia } from '@/features/erp/aparencia';
import { rotasNav } from '@/features/erp/nav';
import type { QueryClient } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { sessaoGuardada, supabase } from '@/lib/supabase';
import { PainelDono } from '@/routes/painel-dono';
import { Shell } from '@/features/erp/shell';
import { avisarErro } from '@/features/erp/erros';

export const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: () => (
    <>
      <Outlet />
      <Toaster richColors position="top-center" closeButton />
    </>
  ),
  onCatch: (error) => avisarErro(error, 'Tela quebrou'),
  errorComponent: ({ error }) => (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-2xl font-semibold">Algo deu errado</h1>
      <p className="max-w-sm text-sm text-muted-foreground">{error instanceof Error ? error.message : String(error)}</p>
      <a href="#/painel" className="text-primary underline-offset-4 hover:underline">
        Voltar ao painel
      </a>
    </div>
  ),
  notFoundComponent: () => (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 text-center">
      <h1 className="text-2xl font-semibold">Página não encontrada</h1>
      <Link to="/painel" className="text-primary underline-offset-4 hover:underline">
        Voltar ao painel
      </Link>
    </div>
  ),
});

// Tudo dentro desta rota exige login.
export const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app',
  beforeLoad: async () => {
    const sessao = sessaoGuardada() ?? (await supabase.auth.getSession()).data.session;
    if (!sessao) throw redirect({ to: '/auth' });
    // veio pelo link de recuperar senha e ainda não criou a nova
    if (sessionStorage.getItem('erp:nova-senha')) throw redirect({ to: '/nova-senha' });
    return { user: sessao.user };
  },
  component: App,
});

function App(): React.JSX.Element {
  const { user } = appRoute.useRouteContext();
  // login do dono do sistema: não tem loja, só o painel de controle (marcado pelo banco, não pelo navegador)
  return user.app_metadata.painel ? <PainelDono user={user} /> : <Shell user={user} />;
}

export const indexRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/',
  // abre na primeira tela da barra de baixo escolhida em Ajustes
  beforeLoad: ({ context }) => {
    throw redirect({ to: lerAparencia(context.user.user_metadata?.aparencia, rotasNav).barra[0] as '/painel' });
  },
});
