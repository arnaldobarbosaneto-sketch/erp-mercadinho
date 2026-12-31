import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { RouterProvider } from '@tanstack/react-router';
import { Confirmacoes } from './features/erp/confirmar';
import { vigiarErros } from './features/erp/erros';
import { sessaoGuardada, supabase } from './lib/supabase';
import { queryClient, router } from './router';
import './styles.css';
import { aplicarLetra, aplicarTema } from './features/erp/preferencias';
import { aplicarAparenciaGuardada } from './features/erp/aparencia';

aplicarTema();
aplicarLetra();
aplicarAparenciaGuardada();

// O que o PDV precisa para vender sem internet fica guardado no aparelho por 7 dias.
const guardar = new Set(['assinatura', 'produtos', 'promocoes', 'embalagens', 'clientes', 'caixa', 'lojas', 'tabelas-preco', 'cadastros-cliente', 'acesso']);
const persister = createSyncStoragePersister({ storage: window.localStorage, key: 'erp:cache' });
const SEMANA = 7 * 24 * 60 * 60 * 1000;

// Trocou de conta ou saiu: limpa o que estava guardado e reavalia as rotas.
// (o SIGNED_IN também chega ao voltar para a aba; só limpa se a pessoa mudou)
supabase.auth.onAuthStateChange((event, session) => {
  // link de "esqueci minha senha": o login já foi feito pelo link; falta escolher a senha nova
  if (event === 'PASSWORD_RECOVERY') {
    sessionStorage.setItem('erp:nova-senha', '1');
    setTimeout(() => void router.navigate({ to: '/nova-senha' }));
  }
  if (event !== 'SIGNED_IN' && event !== 'SIGNED_OUT' && event !== 'INITIAL_SESSION') return;
  // sem internet o login vencido chega aqui como vazio, mas a pessoa não saiu
  const uid = (session ?? (event === 'SIGNED_OUT' ? null : sessaoGuardada()))?.user.id ?? '';
  if (uid === (localStorage.getItem('erp:usuario') ?? '')) return;
  localStorage.setItem('erp:usuario', uid);
  queryClient.clear();
  if (event !== 'INITIAL_SESSION') void router.invalidate();
});

vigiarErros();

if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js').catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: SEMANA,
        dehydrateOptions: { shouldDehydrateQuery: (q) => q.state.data !== undefined && guardar.has(String(q.queryKey[1])) },
      }}
    >
      <RouterProvider router={router} />
      <Confirmacoes />
    </PersistQueryClientProvider>
  </StrictMode>,
);
