import { createRoute, Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { nav } from '@/features/erp/nav';
import { useAparencia } from '@/features/erp/aparencia';
import { PageHeading } from '@/features/erp/shared';
import { appRoute } from './root';

export const maisRoute = createRoute({ getParentRoute: () => appRoute, path: 'mais', component: Mais });

function Mais() {
  const { aparencia } = useAparencia();
  const navMais = nav.filter((n) => !aparencia.barra.includes(n.to));
  return (
    <>
      <PageHeading title="Mais" description="Outras áreas do sistema." />
      {navMais.map((n) => (
        <Link key={n.to} to={n.to} className="list-row">
          <span className="product-avatar">
            <n.icon className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{n.label}</span>
            <span className="block text-xs text-muted-foreground">{n.descricao}</span>
          </span>
          <ChevronRight className="size-4 text-muted-foreground" />
        </Link>
      ))}
    </>
  );
}
