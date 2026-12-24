import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { appRoute } from './root';

// a tela só baixa quando abre (o Shell baixa as outras em segundo plano para funcionar sem internet)
export const promocoesRoute = createRoute({ getParentRoute: () => appRoute, path: 'promocoes', component: lazyRouteComponent(() => import('./promocoes'), 'Promocoes') });
