import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { appRoute } from './root';

// a tela só baixa quando abre (o Shell baixa as outras em segundo plano para funcionar sem internet)
export const notasRoute = createRoute({ getParentRoute: () => appRoute, path: 'notas', component: lazyRouteComponent(() => import('./notas'), 'Notas') });
export const notaRoute = createRoute({ getParentRoute: () => appRoute, path: 'nota/$chave', component: lazyRouteComponent(() => import('./notas'), 'Danfe') });
