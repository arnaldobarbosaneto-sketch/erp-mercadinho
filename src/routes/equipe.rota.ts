import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { appRoute } from './root';

// a tela só baixa quando abre (o Shell baixa as outras em segundo plano para funcionar sem internet)
export const equipeRoute = createRoute({ getParentRoute: () => appRoute, path: 'equipe', component: lazyRouteComponent(() => import('./equipe'), 'Equipe') });
export const auditoriaRoute = createRoute({ getParentRoute: () => appRoute, path: 'auditoria', component: lazyRouteComponent(() => import('./equipe'), 'Auditoria') });
