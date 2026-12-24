import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { appRoute } from './root';

// a tela só baixa quando abre (o Shell baixa as outras em segundo plano para funcionar sem internet)
export const comprasRoute = createRoute({ getParentRoute: () => appRoute, path: 'compras', component: lazyRouteComponent(() => import('./compras'), 'Compras') });
export const compraRoute = createRoute({ getParentRoute: () => appRoute, path: 'compras/$id', component: lazyRouteComponent(() => import('./compras'), 'Compra') });
export const compraNovaRoute = createRoute({ getParentRoute: () => appRoute, path: 'compras/nova', component: lazyRouteComponent(() => import('./compras'), 'CompraNova') });
