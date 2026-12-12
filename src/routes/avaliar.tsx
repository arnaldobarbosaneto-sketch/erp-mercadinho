import { createRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { CheckCircle2, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { avaliar, getAvaliacaoPublica } from '@/features/erp/api';
import { rodar } from '@/features/erp/acoes';
import { Loading } from '@/features/erp/shared';
import { rootRoute } from './root';

// página sem login que o cliente abre pelo link do WhatsApp
export const avaliarRoute = createRoute({ getParentRoute: () => rootRoute, path: 'avaliar/$id', component: Avaliar });

const rotulos = ['', 'Muito ruim', 'Ruim', 'Mais ou menos', 'Bom', 'Ótimo!'];

function Avaliar() {
  const { id } = avaliarRoute.useParams();
  const { data, isPending, error } = useQuery({ queryKey: ['avaliacao', id], queryFn: () => getAvaliacaoPublica(id), retry: 1 });
  const [nota, setNota] = useState(0);
  const [comentario, setComentario] = useState('');
  const [enviada, setEnviada] = useState(false);
  const [busy, setBusy] = useState(false);

  if (isPending) return <Loading />;
  const caixa = (conteudo: React.ReactNode) => <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-5 p-6 text-center">{conteudo}</div>;
  if (error || !data) return caixa(<p className="text-lg">Este link de avaliação não existe.</p>);
  if (enviada || data.respondida)
    return caixa(
      <>
        <CheckCircle2 className="mx-auto size-14 text-success" />
        <h1 className="text-2xl font-semibold">Obrigado!</h1>
        <p className="text-muted-foreground">Sua opinião ajuda o {data.loja} a atender cada vez melhor.</p>
      </>,
    );
  if (data.vencida) return caixa(<p className="text-lg">Este link passou de 30 dias e não vale mais.</p>);

  return caixa(
    <>
      <h1 className="text-2xl font-semibold">Como foi sua compra no {data.loja}?</h1>
      <div className="flex justify-center gap-1" role="radiogroup" aria-label="Nota de 1 a 5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={nota === n} aria-label={`${n} estrela${n > 1 ? 's' : ''}: ${rotulos[n]}`} className="p-1" onClick={() => setNota(n)}>
            <Star className={`size-12 ${n <= nota ? 'text-amber-500' : 'text-muted-foreground'}`} fill={n <= nota ? 'currentColor' : 'none'} />
          </button>
        ))}
      </div>
      <p className="h-6 font-medium">{rotulos[nota]}</p>
      <Textarea value={comentario} maxLength={500} onChange={(e) => setComentario(e.target.value)} placeholder="Quer contar algo? (opcional)" aria-label="Comentário" />
      <Button
        className="h-12"
        disabled={!nota || busy}
        onClick={async () => {
          setBusy(true);
          const r = await rodar(() => avaliar({ data: { id, nota, comentario } }));
          setBusy(false);
          if (r.ok) setEnviada(true);
        }}
      >
        Enviar
      </Button>
    </>,
  );
}
