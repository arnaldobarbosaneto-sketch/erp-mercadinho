import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { rootRoute } from './root';

// a tela só baixa quando abre (o Shell baixa as outras em segundo plano para funcionar sem internet)
export const contadorRoute = createRoute({ getParentRoute: () => rootRoute, path: 'contador', component: lazyRouteComponent(() => import('./contador'), 'AreaContador') });
