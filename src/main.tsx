import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { supabase } from './lib/supabase';
import { queryClient, router } from './router';
import './styles.css';
import { aplicarTema } from './features/erp/preferencias';

aplicarTema();

// Trocou de conta ou saiu: limpa o que estava em memória e reavalia as rotas.
supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
    queryClient.clear();
    void router.invalidate();
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
