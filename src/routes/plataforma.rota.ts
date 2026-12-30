import { createRoute, redirect } from '@tanstack/react-router';
import { ABAS, type Aba } from '@/features/erp/pendencias';
import { appRoute } from './root';

// endereço das telas do painel do sistema (quem desenha é o PainelDono); login de loja não tem nada aqui
export const plataformaRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'plataforma',
  validateSearch: (s: Record<string, unknown>): { aba?: Aba } => ({ aba: ABAS.find((a) => a === s.aba) }),
  beforeLoad: ({ context }) => {
    if (!context.user.app_metadata.painel) throw redirect({ to: '/inicio' });
  },
});
