import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { appRoute } from './root';

// a tela só baixa quando abre (o Shell baixa as outras em segundo plano para funcionar sem internet)
export const fornecedoresRoute = createRoute({ getParentRoute: () => appRoute, path: 'fornecedores', component: lazyRouteComponent(() => import('./fornecedores'), 'Fornecedores') });
