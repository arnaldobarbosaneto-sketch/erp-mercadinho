import { createRootRouteWithContext, createRoute, Link, Outlet, redirect } from '@tanstack/react-router';
import type { QueryClient } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { supabase } from '@/lib/supabase';
import { Shell } from '@/features/erp/shell';

export const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: () => (
    <>
      <Outlet />
      <Toaster richColors position="top-center" closeButton />
    </>
  ),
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
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: '/auth' });
    return { user: data.session.user };
  },
  component: App,
});

function App(): React.JSX.Element {
  const { user } = appRoute.useRouteContext();
  return <Shell userId={user.id} />;
}

export const indexRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/painel' });
  },
});
