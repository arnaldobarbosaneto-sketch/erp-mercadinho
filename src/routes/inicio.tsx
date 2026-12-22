import { createRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { coresBloco, padrao, useAparencia, type Bloco } from '@/features/erp/aparencia';
import { useLoja } from '@/features/erp/loja';
import { nav } from '@/features/erp/nav';
import { caixaPode, useAcesso } from '@/features/erp/acesso';
import { PageHeading } from '@/features/erp/shared';
import { appRoute } from './root';
import { useQuery } from '@tanstack/react-query';
import { alertasQuery, ListaAlertas } from './analises';

export const inicioRoute = createRoute({ getParentRoute: () => appRoute, path: 'inicio', component: Inicio });

// a cor do bloco vira o destaque (faixa de cima e ícone); o bloco fica branco como o resto do sistema
const fundo = (cor: string) => ({ '--cor': cor === 'marca' ? 'var(--primary)' : cor }) as React.CSSProperties;
const saudacao = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
};

function Inicio() {
  const { aparencia, salvar } = useAparencia();
  const { loja } = useLoja();
  const [rascunho, setRascunho] = useState<Bloco[] | null>(null); // não nulo = editando
  const [busy, setBusy] = useState(false);
  const dono = useAcesso().papel === 'dono';
  const blocos = rascunho ?? aparencia.inicio.filter((b) => dono || caixaPode(b.to));
  const item = (to: string) => nav.find((n) => n.to === to)!;
  const mudar = (i: number, b: Partial<Bloco>) => setRascunho((r) => r!.map((x, j) => (j === i ? { ...x, ...b } : x)));
  const mover = (i: number, d: number) =>
    setRascunho((r) => {
      const n = [...r!];
      [n[i], n[i + d]] = [n[i + d], n[i]];
      return n;
    });
  const faltam = nav.filter((n) => n.to !== '/inicio' && !blocos.some((b) => b.to === n.to));

  return (
    <>
      <PageHeading title={`${saudacao()}!`} description={`${loja.nome} · ${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}`}>
        {rascunho ? (
          <>
            <Button variant="ghost" onClick={() => setRascunho(null)}>
              Cancelar
            </Button>
            <Button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await salvar({ inicio: rascunho });
                setBusy(false);
                setRascunho(null);
              }}
            >
              Salvar
            </Button>
          </>
        ) : (
          dono && (
            <Button variant="outline" onClick={() => setRascunho(aparencia.inicio)}>
              Personalizar
            </Button>
          )
        )}
      </PageHeading>
      {!rascunho && <AlertasDoDia />}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {blocos.map((b, i) => {
          const n = item(b.to);
          const corpo = (
            <>
              <span className="flex size-9 items-center justify-center rounded-[var(--radius)] bg-[var(--cor)] text-white">
                <n.icon className="size-5" />
              </span>
              <span className="mt-auto font-semibold leading-tight">{n.label}</span>
              {n.descricao && <span className="text-xs leading-snug text-muted-foreground">{n.descricao}</span>}
            </>
          );
          const classe = 'flex min-h-32 flex-col gap-2 rounded-[var(--radius)] border border-t-[3px] border-t-[var(--cor)] bg-card p-4 text-left';
          if (!rascunho)
            return (
              <Link key={b.to} to={n.to} className={`${classe} transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2`} style={fundo(b.cor)}>
                {corpo}
              </Link>
            );
          return (
            <div key={b.to} className="grid gap-2">
              <div className={`${classe} relative`} style={fundo(b.cor)}>
                <button type="button" aria-label={`Tirar ${n.label}`} className="absolute top-2 right-2 rounded-full bg-muted p-1" onClick={() => setRascunho((r) => r!.filter((_, j) => j !== i))}>
                  <X className="size-4" />
                </button>
                {corpo}
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <Button size="icon" variant="outline" className="size-8" aria-label={`Mover ${n.label} para trás`} disabled={i === 0} onClick={() => mover(i, -1)}>
                  <ChevronLeft />
                </Button>
                <Button size="icon" variant="outline" className="size-8" aria-label={`Mover ${n.label} para frente`} disabled={i === blocos.length - 1} onClick={() => mover(i, 1)}>
                  <ChevronRight />
                </Button>
                {coresBloco.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Cor ${c === 'marca' ? 'principal' : c} para ${n.label}`}
                    aria-pressed={b.cor === c}
                    className={`size-6 rounded-full border-2 ${b.cor === c ? 'border-foreground' : 'border-transparent'} ${c === 'marca' ? 'bg-primary' : ''}`}
                    style={c === 'marca' ? undefined : { backgroundColor: c }}
                    onClick={() => mudar(i, { cor: c })}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {rascunho && (
        <section className="mt-6 grid gap-3">
          <h2 className="section-title">Adicionar bloco</h2>
          <div className="flex flex-wrap gap-2">
            {faltam.map((n) => (
              <Button key={n.to} variant="outline" size="sm" onClick={() => setRascunho((r) => [...r!, { to: n.to, cor: coresBloco[r!.length % coresBloco.length] }])}>
                <Plus />
                {n.label}
              </Button>
            ))}
          </div>
          <Button variant="ghost" className="justify-self-start" onClick={() => setRascunho(padrao.inicio)}>
            Voltar ao padrão
          </Button>
        </section>
      )}
    </>
  );
}

// os 3 alertas mais importantes logo na abertura (o resto em Alertas)
function AlertasDoDia() {
  const q = useQuery(alertasQuery(null));
  const lista = [...(q.data ?? [])].sort((a, b) => ['alto', 'medio', 'info'].indexOf(a.nivel) - ['alto', 'medio', 'info'].indexOf(b.nivel));
  if (!lista.length) return null;
  return (
    <section className="mb-4 grid gap-2">
      <ListaAlertas alertas={lista} max={3} />
      {lista.length > 3 && (
        <Link to="/alertas" className="text-sm text-primary">
          Ver todos os {lista.length} alertas
        </Link>
      )}
    </section>
  );
}
