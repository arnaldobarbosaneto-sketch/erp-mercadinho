import { createRoute } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { addChecklist, getChecklist, marcarChecklist, removerChecklist } from '@/features/erp/api';
import { rodar } from '@/features/erp/acoes';
import { hoje } from '@/features/erp/format';
import { useLoja } from '@/features/erp/loja';
import { Empty, Loading, PageHeading } from '@/features/erp/shared';
import { appRoute } from './root';

export const checklistRoute = createRoute({ getParentRoute: () => appRoute, path: 'checklist', component: Checklist });

const momentos = [
  ['abrir', 'Ao abrir'],
  ['fechar', 'Ao fechar'],
  ['semana', 'Toda semana'],
] as const;
const sugestoes: Record<string, string[]> = {
  abrir: ['Conferir temperatura do freezer e da geladeira', 'Repor pão e frios', 'Abrir o caixa com o troco', 'Olhar produtos vencendo'],
  fechar: ['Fechar o caixa e contar a gaveta', 'Desligar luzes e equipamentos que não ficam ligados', 'Trancar portas e ligar o alarme'],
  semana: ['Limpar a geladeira e o balcão de frios', 'Fazer o pedido aos fornecedores', 'Baixar o backup em Exportar'],
};

// dia da semana conta a partir da segunda: tarefas semanais valem a semana toda
function segunda(dia: string) {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

function Checklist() {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const dia = hoje();
  const semana = segunda(dia);
  const doDia = useQuery({ queryKey: ['erp', 'checklist', loja.id, dia], queryFn: () => getChecklist({ data: { lojaId: loja.id, dia } }) });
  const daSemana = useQuery({ queryKey: ['erp', 'checklist', loja.id, semana], queryFn: () => getChecklist({ data: { lojaId: loja.id, dia: semana } }) });
  const [novo, setNovo] = useState<Record<string, string>>({});
  const [editando, setEditando] = useState(false);
  const atualizar = () => qc.invalidateQueries({ queryKey: ['erp', 'checklist'] });

  if (doDia.isPending || daSemana.isPending) return <Loading />;
  if (doDia.error) return <Empty title="Não foi possível carregar" description={doDia.error.message} />;
  const itens = doDia.data.itens;

  async function adicionar(momento: string, texto: string) {
    if (!texto.trim()) return;
    if ((await rodar(() => addChecklist({ data: { lojaId: loja.id, momento, texto: texto.trim() } }))).ok) {
      setNovo((n) => ({ ...n, [momento]: '' }));
      await atualizar();
    }
  }

  return (
    <>
      <PageHeading title="Checklist da loja" description={`O que precisa ser feito em ${loja.nome}. Marque ao terminar; amanhã começa de novo.`}>
        <Button variant="outline" onClick={() => setEditando((e) => !e)}>
          {editando ? 'Pronto' : 'Editar tarefas'}
        </Button>
      </PageHeading>
      {momentos.map(([m, rotulo]) => {
        const lista = itens.filter((i) => i.momento === m);
        const ref = m === 'semana' ? semana : dia;
        const feitos = m === 'semana' ? daSemana.data!.feitos : doDia.data.feitos;
        const faltam = sugestoes[m].filter((s) => !lista.some((i) => i.texto === s));
        return (
          <section key={m} className="metric-card mb-4">
            <h2 className="mb-2 flex justify-between font-semibold">
              {rotulo}
              <span className="text-sm font-normal text-muted-foreground">
                {lista.filter((i) => feitos.has(i.id)).length}/{lista.length}
              </span>
            </h2>
            {lista.map((i) => (
              <label key={i.id} className="flex items-center gap-3 border-t py-3 text-sm">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={feitos.has(i.id)}
                  onChange={async (e) => {
                    if ((await rodar(() => marcarChecklist({ data: { itemId: i.id, dia: ref, feito: e.target.checked } }))).ok) await atualizar();
                  }}
                />
                <span className={`flex-1 ${feitos.has(i.id) ? 'text-muted-foreground line-through' : ''}`}>{i.texto}</span>
                {editando && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Apagar ${i.texto}`}
                    onClick={async (e) => {
                      e.preventDefault();
                      if ((await rodar(() => removerChecklist({ data: i.id }))).ok) await atualizar();
                    }}
                  >
                    <Trash2 />
                  </Button>
                )}
              </label>
            ))}
            {(editando || lista.length === 0) && (
              <div className="mt-2 grid gap-2 border-t pt-3">
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void adicionar(m, novo[m] ?? '');
                  }}
                >
                  <Input value={novo[m] ?? ''} onChange={(e) => setNovo((n) => ({ ...n, [m]: e.target.value }))} placeholder="Nova tarefa" />
                  <Button type="submit" variant="outline">
                    Adicionar
                  </Button>
                </form>
                <div className="flex flex-wrap gap-2">
                  {faltam.map((s) => (
                    <Button key={s} size="sm" variant="ghost" className="h-auto border border-dashed py-1 text-left whitespace-normal" onClick={() => adicionar(m, s)}>
                      + {s}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}
