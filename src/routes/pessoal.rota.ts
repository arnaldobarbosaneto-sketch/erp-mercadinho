import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { appRoute } from './root';

// a tela só baixa quando abre (o Shell baixa as outras em segundo plano para funcionar sem internet)
export const pessoalRoute = createRoute({ getParentRoute: () => appRoute, path: 'pessoal', component: lazyRouteComponent(() => import('./pessoal'), 'Pessoal') });
export const pontoRoute = createRoute({ getParentRoute: () => appRoute, path: 'ponto', component: lazyRouteComponent(() => import('./pessoal'), 'MeuPonto') });
export const muralRoute = createRoute({ getParentRoute: () => appRoute, path: 'mural', component: lazyRouteComponent(() => import('./pessoal'), 'Mural') });
