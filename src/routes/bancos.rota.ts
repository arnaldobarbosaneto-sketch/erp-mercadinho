import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { appRoute } from './root';

// a tela só baixa quando abre (o Shell baixa as outras em segundo plano para funcionar sem internet)
export const bancosRoute = createRoute({ getParentRoute: () => appRoute, path: 'bancos', component: lazyRouteComponent(() => import('./bancos'), 'Bancos') });
