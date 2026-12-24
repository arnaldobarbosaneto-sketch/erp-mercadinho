import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { appRoute } from './root';

// a tela só baixa quando abre (o Shell baixa as outras em segundo plano para funcionar sem internet)
export const relatoriosRoute = createRoute({ getParentRoute: () => appRoute, path: 'relatorios', component: lazyRouteComponent(() => import('./relatorios'), 'Relatorios') });
