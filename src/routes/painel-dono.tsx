import { lazyRouteComponent } from '@tanstack/react-router';
import type { User } from '@supabase/supabase-js';
import { LogOut } from 'lucide-react';
import { Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { PRODUTO, SIMBOLO } from '@/features/erp/marca';
import { AvisosNoAparelho } from '@/features/erp/notificacoes';
import { erro, Loading } from '@/features/erp/shared';
import { supabase } from '@/lib/supabase';

const Painel = lazyRouteComponent(() => import('./plataforma'), 'PainelSistema');

export function PainelDono({ user }: { user: User }) {
  async function sair() {
    const { error } = await supabase.auth.signOut();
    if (error) return erro(error);
    location.reload(); // limpa os dados das contas da memória
  }
  return (
    <>
      <header className="topbar no-print">
        <div className="flex min-w-0 items-center gap-2">
          <img src={SIMBOLO} alt="" className="h-7 w-auto shrink-0" />
          <strong>{PRODUTO}</strong>
          <span className="hidden truncate text-sm text-muted-foreground md:block">{user.email}</span>
        </div>
        <Button variant="ghost" onClick={sair} className="text-muted-foreground">
          <LogOut />
          Sair
        </Button>
      </header>
      <main className="main-content">
        <Suspense fallback={<Loading />}>
          <Painel />
        </Suspense>
        <AvisosNoAparelho />
      </main>
    </>
  );
}
