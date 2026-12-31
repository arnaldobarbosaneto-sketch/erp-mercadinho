import { createRoute, Link } from '@tanstack/react-router';
import { toast } from 'sonner';
import { useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus, ShoppingBasket, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { coresBloco, padrao, useAparencia, type Bloco } from '@/features/erp/aparencia';
import { useLoja } from '@/features/erp/loja';
import { nav } from '@/features/erp/nav';
import { caixaPode, useAcesso } from '@/features/erp/acesso';
import { Visor } from '@/features/erp/pdv-balcao';
import { PageHeading } from '@/features/erp/shared';
import { appRoute } from './root';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { caixaQuery, painelQuery, produtosQuery } from '@/features/erp/queries';
import { TECLAS } from '@/features/erp/atalhos';
import { dinheiro, hoje, hora } from '@/features/erp/format';
import { andamentoDaLoja, importar } from '@/features/erp/api';
import { rodar } from '@/features/erp/acoes';
import { exemplosDoSegmento, segmentos, type Segmento } from '@/features/erp/segmentos';
import { alertasQuery, ListaAlertas } from './analises';

export const inicioRoute = createRoute({ getParentRoute: () => appRoute, path: 'inicio', component: Inicio });

// a cor do bloco fica no ícone; o bloco fica branco como o resto do sistema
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
  // Vender já é o botão grande do alto
  const guardados = aparencia.inicio.filter((b) => b.to !== '/vender');
  const blocos = rascunho ?? guardados.filter((b) => dono || caixaPode(b.to));
  const item = (to: string) => nav.find((n) => n.to === to)!;
  const mudar = (i: number, b: Partial<Bloco>) => setRascunho((r) => r!.map((x, j) => (j === i ? { ...x, ...b } : x)));
  const mover = (i: number, d: number) =>
    setRascunho((r) => {
      const n = [...r!];
      [n[i], n[i + d]] = [n[i + d], n[i]];
      return n;
    });
  const faltam = nav.filter((n) => n.to !== '/inicio' && n.to !== '/vender' && !aparencia.ocultas.includes(n.to) && !blocos.some((b) => b.to === n.to));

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
            <Button variant="outline" onClick={() => setRascunho(guardados)}>
              Personalizar
            </Button>
          )
        )}
      </PageHeading>
      {!rascunho && <HojeNaLoja dono={dono} />}
      {!rascunho && dono && aparencia.segmento && !aparencia.passosOk && <PrimeirosPassos segmento={aparencia.segmento} />}
      {!rascunho && <AlertasDoDia />}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {blocos.map((b, i) => {
          const n = item(b.to);
          const corpo = (
            <>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius)] bg-[var(--cor)] text-white">
                <n.icon className="size-5" />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold leading-tight">{n.label}</span>
                {n.descricao && <span className="mt-1 block text-xs leading-snug text-muted-foreground">{n.descricao}</span>}
              </span>
            </>
          );
          const classe = 'flex min-h-20 flex-col gap-3 rounded-[var(--radius)] border bg-card p-4 text-left sm:flex-row sm:items-center';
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
                    className={`size-9 rounded-full border-2 md:size-6 ${b.cor === c ? 'border-foreground' : 'border-transparent'} ${c === 'marca' ? 'bg-primary' : ''}`}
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
          <Button variant="ghost" className="justify-self-start" onClick={() => setRascunho(padrao.inicio.filter((b) => b.to !== '/vender'))}>
            Voltar ao padrão
          </Button>
        </section>
      )}
    </>
  );
}

// o alto do Início, no mesmo visual da tela de vender: como está o dia, começar a vender e as teclas
function HojeNaLoja({ dono }: { dono: boolean }) {
  const { loja } = useLoja();
  const { aparencia } = useAparencia();
  const dia = hoje();
  const painel = useQuery({ ...painelQuery(dia, dia, loja.id), enabled: dono }).data; // faturamento é só do dono
  const { data: caixa } = useQuery(caixaQuery(loja.id));
  const aberto = caixa?.resumo;
  const teclas = TECLAS.filter((t) => t.to !== '/vender' && !aparencia.ocultas.includes(t.to) && (dono || caixaPode(t.to)));
  return (
    <section className="hoje" aria-label="Hoje na loja">
      <dl className={`hoje-visores ${dono ? 'hoje-dono' : ''}`}>
        {dono && <Visor nome="Vendido hoje" valor={painel ? dinheiro(painel.faturamento) : '—'} grande />}
        {dono ? <Visor nome="Vendas hoje" valor={painel ? String(painel.qtd_vendas) : '—'} /> : <Visor nome="Vendas neste caixa" valor={caixa ? String(aberto?.qtd_vendas ?? 0) : '—'} />}
        {dono && <Visor nome="Fiado a receber" valor={painel ? dinheiro(painel.fiado_a_receber) : '—'} />}
        <Visor nome={aberto ? `Caixa aberto às ${hora(aberto.aberto_em)}` : 'Caixa'} valor={!caixa ? '—' : aberto ? 'Aberto' : 'Fechado'} />
      </dl>
      <Link to="/vender" className="hoje-vender">
        <ShoppingBasket className="size-8" />
        <span>Vender</span>
        <kbd>F2</kbd>
      </Link>
      <nav className="pdv-comandos hoje-teclas" aria-label="Atalhos do teclado">
        {teclas.map((t) => (
          <Link key={t.tecla} to={t.to}>
            <kbd>{t.tecla}</kbd> {nav.find((n) => n.to === t.to)!.label}
          </Link>
        ))}
      </nav>
    </section>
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

// conta nova: o que fazer primeiro, de acordo com o ramo escolhido no cadastro
function PrimeirosPassos({ segmento }: { segmento: Segmento }) {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const { salvar } = useAparencia();
  const produtos = useQuery(produtosQuery());
  const [busy, setBusy] = useState(false);
  const s = segmentos[segmento];
  const semProdutos = produtos.data?.length === 0;
  const andamento = useQuery({ queryKey: ['erp', 'andamento', loja.id], queryFn: () => andamentoDaLoja(loja.id) }).data;
  const passos = [
    { titulo: 'Cadastre seus produtos', texto: 'Um por um, pela câmera, ou de uma vez por planilha do Excel.', to: '/produtos', feito: produtos.data ? !semProdutos : false },
    ...s.passos.map((p) => ({ ...p, feito: false })),
    { titulo: 'Abra o caixa', texto: 'Informe o troco inicial. No fim do dia, o fechamento confere o dinheiro.', to: '/caixa', feito: !!andamento?.abriuCaixa },
    { titulo: 'Faça a primeira venda', texto: 'Bipe ou busque o produto, toque em Finalizar e confirme. Para treinar, venda e depois cancele em Vendas.', to: '/vender', feito: !!andamento?.vendeu },
  ];

  async function exemplos() {
    setBusy(true);
    const r = await rodar(() => importar({ data: { tipo: 'produtos', lojaId: loja.id, linhas: exemplosDoSegmento(segmento) } }));
    if (!r.ok) return void setBusy(false);
    toast.success('Produtos de exemplo cadastrados. Mude os preços ou desative quando quiser.');
    await qc.invalidateQueries({ queryKey: ['erp'] });
    setBusy(false);
  }

  return (
    <section className="section-band mb-4">
      <h2 className="section-title flex items-center justify-between gap-2">
        <span>Primeiros passos · {s.nome}</span>
        <Button variant="ghost" size="sm" onClick={() => void salvar({ passosOk: true })}>
          Dispensar
        </Button>
      </h2>
      {passos.map((p, i) => (
        <Link key={p.titulo} to={p.to} className="list-row">
          <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${p.feito ? 'bg-success text-white' : 'bg-secondary text-muted-foreground'}`}>
            {p.feito ? <Check className="size-4" /> : i + 1}
          </span>
          <span className="min-w-0 flex-1">
            <span className={`block font-medium ${p.feito ? 'text-muted-foreground line-through' : ''}`}>{p.titulo}</span>
            <span className="block text-xs text-muted-foreground">{p.texto}</span>
          </span>
          <ChevronRight className="size-4 text-muted-foreground" />
        </Link>
      ))}
      <div className="flex flex-wrap items-center gap-3 py-3">
        {semProdutos && (
          <Button variant="outline" disabled={busy} onClick={exemplos}>
            <Sparkles />
            Adicionar {s.exemplos.length} produtos de exemplo
          </Button>
        )}
        {s.emBreve && <span className="text-xs text-muted-foreground">Em breve para o seu ramo: {s.emBreve.toLowerCase()}.</span>}
      </div>
    </section>
  );
}
