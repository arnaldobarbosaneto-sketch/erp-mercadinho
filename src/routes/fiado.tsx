import { createRoute, Link, useNavigate } from '@tanstack/react-router';
import { appRoute } from './root';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Check, ChevronRight, MessageCircle, UserPlus } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useLoja } from '@/features/erp/loja';
import { linkWhatsApp, textoCobranca, textoSaudade } from '@/features/erp/whatsapp';
import { Button } from '@/components/ui/button';
import { clientesQuery } from '@/features/erp/queries';
import { dataHora, dinheiro } from '@/features/erp/format';
import { usoDoLimite } from '@/features/erp/model';
import { ClienteForm } from '@/features/erp/cliente-form';
import { Visor } from '@/features/erp/pdv-balcao';
import { Empty, Loading, Modal, PageHeading, SearchField } from '@/features/erp/shared';

export const fiadoRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'fiado',
  component: Fiado,
});

type Filtro = 'todos' | 'devendo' | 'sumidos' | 'convenios' | 'cobrar';
const filtros: { id: Filtro; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'devendo', label: 'Devendo' },
  { id: 'cobrar', label: 'Cobrar em lote' },
  { id: 'sumidos', label: 'Sumidos' },
  { id: 'convenios', label: 'Convênios' },
];

function Fiado() {
  const navigate = useNavigate();
  const { data, isPending, error } = useQuery(clientesQuery());
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState(false);
  const { loja } = useLoja();
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [dias, setDias] = useState('30');
  const [enviados, setEnviados] = useState<Set<string>>(new Set());

  const termo = busca.trim().toLowerCase();
  const corte = Date.now() - (Number(dias) || 0) * 86400000;
  const antes = (d: string | null) => !d || new Date(d).getTime() < corte;
  const lista = (data ?? [])
    .filter((c) => !termo || (c.nome ?? '').toLowerCase().includes(termo))
    .filter((c) =>
      filtro === 'devendo' ? (c.saldo ?? 0) > 0
      : filtro === 'convenios' ? c.convenio
      : filtro === 'sumidos' ? c.ativo && !!c.ultima_venda && antes(c.ultima_venda)
      : filtro === 'cobrar' ? (c.saldo ?? 0) > 0 && antes(c.ultimo_pagamento)
      : true,
    );
  const whats = (c: (typeof lista)[number]) =>
    filtro === 'sumidos' ? linkWhatsApp(c.telefone, textoSaudade(c.nome ?? '', loja.nome))
    : filtro === 'cobrar' ? linkWhatsApp(c.telefone, textoCobranca(c.nome ?? '', c.saldo ?? 0, loja.nome))
    : null;
  const aReceber = (data ?? []).reduce((s, c) => s + Math.max(c.saldo ?? 0, 0), 0);

  return (
    <>
      <PageHeading title="Fiado" description="Quem está devendo e quanto." />
      <section className="hoje hoje-caixa" aria-label="Resumo do fiado">
        <dl className="hoje-visores">
          <Visor nome="Total a receber" valor={data ? dinheiro(aReceber) : '—'} grande />
          <Visor nome="Clientes devendo" valor={data ? String(data.filter((c) => (c.saldo ?? 0) > 0).length) : '—'} />
          <Visor nome="No limite ou acima" valor={data ? String(data.filter((c) => (usoDoLimite(c) ?? 0) >= 100).length) : '—'} />
        </dl>
        <button type="button" className="hoje-vender" onClick={() => setNovo(true)}>
          <UserPlus className="size-6" />
          Novo cliente
        </button>
      </section>
      <SearchField value={busca} onChange={setBusca} placeholder="Buscar cliente por nome" />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {filtros.map((f) => (
          <Button key={f.id} size="sm" variant={filtro === f.id ? 'default' : 'outline'} onClick={() => setFiltro(f.id)}>
            {f.label}
          </Button>
        ))}
      </div>
      {(filtro === 'sumidos' || filtro === 'cobrar') && (
        <label className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          {filtro === 'sumidos' ? 'Sem comprar há mais de' : 'Sem pagar há mais de'}
          <Input className="h-9 w-20" inputMode="numeric" value={dias} onChange={(e) => setDias(e.target.value)} />
          dias
        </label>
      )}

      {isPending ? (
        <Loading />
      ) : error ? (
        <Empty title="Não foi possível carregar os clientes" description={error.message} />
      ) : lista.length === 0 ? (
        <Empty title={termo ? 'Nenhum cliente encontrado' : 'Nenhum cliente cadastrado'} />
      ) : (
        <div className="mt-2">
          {lista.map((c) => {
            const link = whats(c);
            const uso = usoDoLimite(c);
            return (
              <div key={c.cliente_id} className="list-row">
                <Link to="/fiado/$id" params={{ id: c.cliente_id! }} className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate font-medium ${c.ativo ? '' : 'text-muted-foreground line-through'}`}>
                      {c.nome}
                      {c.convenio && <span className="ml-2 text-xs font-normal text-muted-foreground">convênio</span>}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {filtro === 'sumidos' && c.ultima_venda ? `Última compra ${dataHora(c.ultima_venda)}`
                        : filtro === 'cobrar' ? (c.ultimo_pagamento ? `Último pagamento ${dataHora(c.ultimo_pagamento)}` : 'Nunca pagou')
                        : c.telefone || 'Sem telefone'}
                    </span>
                    {uso !== null && (
                      <span className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
                        <span className="limite">
                          <span className={uso >= 100 ? 'bg-destructive' : uso >= 70 ? 'bg-warning' : 'bg-primary'} style={{ width: `${Math.min(uso, 100)}%` }} />
                        </span>
                        {uso >= 100 ? <strong className="font-medium text-destructive">{uso > 100 ? 'Passou do limite' : 'No limite'} de {dinheiro(c.limite_fiado)}</strong> : <span>{uso}% de {dinheiro(c.limite_fiado)}</span>}
                      </span>
                    )}
                  </span>
                  <span className={`font-medium ${(c.saldo ?? 0) > 0 ? 'text-destructive' : 'text-muted-foreground'}`}>{dinheiro(c.saldo)}</span>
                  {!link && <ChevronRight className="size-4 text-muted-foreground" />}
                </Link>
                {link && (
                  <Button asChild size="sm" variant={enviados.has(c.cliente_id!) ? 'ghost' : 'outline'}>
                    <a href={link} target="_blank" rel="noreferrer" onClick={() => setEnviados((s) => new Set(s).add(c.cliente_id!))}>
                      {enviados.has(c.cliente_id!) ? <Check /> : <MessageCircle />}
                      {enviados.has(c.cliente_id!) ? 'Enviado' : filtro === 'cobrar' ? 'Cobrar' : 'Chamar'}
                    </a>
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={novo} onClose={() => setNovo(false)} title="Novo cliente">
        <ClienteForm
          onSalvo={(id) => {
            setNovo(false);
            void navigate({ to: '/fiado/$id', params: { id } });
          }}
        />
      </Modal>
    </>
  );
}
