import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { appRoute } from './root';

// a tela só baixa quando abre (o Shell baixa as outras em segundo plano para funcionar sem internet)
export const sugestaoRoute = createRoute({ getParentRoute: () => appRoute, path: 'sugestao', component: lazyRouteComponent(() => import('./sugestao'), 'SugestaoCompra') });
