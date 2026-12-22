import { useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { enviarLogo } from './api';
import { rodar } from './acoes';
import { aplicarAparencia, temas, useAparencia, type Aparencia } from './aparencia';
import { comprimir } from './estoque-extras';
import { nav } from './nav';
import { Field } from './shared';

// Ajustes que valem para a conta inteira (todos os aparelhos).
export function AparenciaLoja() {
  const { aparencia, salvar } = useAparencia();
  const [enviando, setEnviando] = useState(false);
  const [corLocal, setCorLocal] = useState<string | null>(null);
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  const personalizada = !temas.some(([, c]) => c.toLowerCase() === aparencia.cor.toLowerCase());

  return (
    <section className="metric-card mb-4 grid max-w-xl gap-5">
      <div>
        <h2 className="font-semibold">Cores e logo da loja</h2>
        <p className="text-sm text-muted-foreground">Valem em todos os aparelhos em que você entrar.</p>
      </div>

      <div className="grid gap-2">
        <h3 className="text-sm font-medium">Cor principal</h3>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
          {temas.map(([nome, cor]) => (
            <button
              key={cor}
              type="button"
              aria-pressed={aparencia.cor.toLowerCase() === cor.toLowerCase()}
              className={`grid justify-items-center gap-1 rounded-[var(--radius)] border-2 p-1.5 text-[11px] ${aparencia.cor.toLowerCase() === cor.toLowerCase() ? 'border-foreground' : 'border-transparent'}`}
              onClick={() => salvar({ cor })}
            >
              <span className="size-8 rounded-full" style={{ backgroundColor: cor }} />
              {nome}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-3 text-sm">
          <input
            type="color"
            className="h-10 w-14 cursor-pointer rounded border bg-transparent"
            value={corLocal ?? aparencia.cor}
            aria-label="Escolher outra cor"
            onChange={(e) => {
              // mostra na hora e só grava quando parar de mexer
              const cor = e.target.value;
              setCorLocal(cor);
              aplicarAparencia({ ...aparencia, cor });
              clearTimeout(espera.current);
              espera.current = setTimeout(() => void salvar({ cor }).then(() => setCorLocal(null)), 700);
            }}
          />
          {personalizada ? 'Cor própria' : 'Outra cor (a da sua marca)'}
        </label>
        <p className="text-xs text-muted-foreground">Cor muito clara fica um pouco mais escura nos botões para o texto continuar legível.</p>
      </div>

      <div className="grid gap-2">
        <h3 className="text-sm font-medium">Logo</h3>
        <div className="flex flex-wrap items-center gap-3">
          {aparencia.logo ? (
            <img src={aparencia.logo} alt="Logo atual" className="h-16 max-w-40 rounded border bg-white object-contain p-1" />
          ) : (
            <span className="flex h-16 w-28 items-center justify-center rounded border text-xs text-muted-foreground">Sem logo</span>
          )}
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-primary">
            <ImagePlus className="size-4" />
            {enviando ? 'Enviando…' : aparencia.logo ? 'Trocar' : 'Enviar logo'}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={enviando}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                setEnviando(true);
                const r = await rodar(async () => enviarLogo(await comprimir(f, 400, 'image/png')));
                if (r.ok && r.data) await salvar({ logo: r.data });
                setEnviando(false);
              }}
            />
          </label>
          {aparencia.logo && (
            <Button variant="ghost" size="sm" onClick={() => salvar({ logo: null })}>
              <Trash2 />
              Tirar
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Aparece no topo do sistema e no comprovante. Prefira PNG com fundo transparente.</p>
      </div>

      <div className="grid gap-2">
        <h3 className="text-sm font-medium">Cantos</h3>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ['retos', 'Retos', '2px'],
              ['suaves', 'Suaves', '8px'],
              ['redondos', 'Redondos', '16px'],
            ] as const
          ).map(([v, rotulo, raio]) => (
            <button
              key={v}
              type="button"
              aria-pressed={aparencia.cantos === v}
              className={`flex h-14 items-center justify-center border-2 text-sm font-medium ${aparencia.cantos === v ? 'border-primary bg-primary/8 text-primary' : 'border-border'}`}
              style={{ borderRadius: raio }}
              onClick={() => salvar({ cantos: v as Aparencia['cantos'] })}
            >
              {rotulo}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

export function BarraDeBaixo() {
  const { aparencia, salvar } = useAparencia();
  const opcoes = nav.filter((n) => n.to !== '/ajustes' && !aparencia.ocultas.includes(n.to));
  return (
    <section className="metric-card mb-4 grid max-w-xl gap-3">
      <div>
        <h2 className="font-semibold">Barra de baixo do celular</h2>
        <p className="text-sm text-muted-foreground">Escolha as 4 telas que ficam sempre à mão. O resto continua em "Mais". O app abre na primeira.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {aparencia.barra.map((to, i) => (
          <Field key={i} label={`Botão ${i + 1}`}>
            <select
              value={to}
              onChange={(e) => {
                const nova = [...aparencia.barra];
                const j = nova.indexOf(e.target.value);
                if (j >= 0) nova[j] = nova[i]; // já estava em outra posição: troca de lugar
                nova[i] = e.target.value;
                void salvar({ barra: nova });
              }}
            >
              {opcoes.map((n) => (
                <option key={n.to} value={n.to}>
                  {n.label}
                </option>
              ))}
            </select>
          </Field>
        ))}
      </div>
    </section>
  );
}
