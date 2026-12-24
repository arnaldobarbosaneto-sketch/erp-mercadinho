import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { rootRoute } from './root';

// a tela só baixa quando abre (o Shell baixa as outras em segundo plano para funcionar sem internet)
export const vitrineRoute = createRoute({ getParentRoute: () => rootRoute, path: 'v/$lojaId', component: lazyRouteComponent(() => import('./vitrine'), 'Catalogo') });
export const consultaRoute = createRoute({ getParentRoute: () => rootRoute, path: 'preco/$lojaId', component: lazyRouteComponent(() => import('./vitrine'), 'Consulta') });
export const tvRoute = createRoute({ getParentRoute: () => rootRoute, path: 'tv/$lojaId', component: lazyRouteComponent(() => import('./vitrine'), 'Tv') });
