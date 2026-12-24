import { useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { confirmar } from './confirmar';
import { Button } from '@/components/ui/button';
import { useAparencia } from './aparencia';
import { grupos, nav } from './nav';
import { listaSegmentos, perfilDoSegmento, segmentos, type Segmento } from './segmentos';

const fixas = ['/inicio', '/ajustes', '/vender']; // sem elas não dá para voltar

// Ajustes → Ramo e menu: trocar o ramo (refaz menu, barra e tela inicial) e ligar/desligar telas
export function RamoEMenu() {
  const { aparencia, salvar } = useAparencia();
  const [ramo, setRamo] = useState<Segmento | ''>(aparencia.segmento ?? '');

  async function aplicar() {
    if (!ramo) return;
    if (!(await confirmar(`Usar o menu, a barra de baixo e a tela inicial de ${segmentos[ramo].nome}? Seus produtos e vendas não mudam.`))) return;
    await salvar({ ...perfilDoSegmento(ramo), passosOk: false });
  }
  const alternar = (to: string, ligada: boolean) => void salvar({ ocultas: ligada ? aparencia.ocultas.filter((o) => o !== to) : [...aparencia.ocultas, to] });

  return (
    <section className="metric-card mb-4 grid max-w-xl gap-4">
      <div>
        <h2 className="font-semibold">Ramo e menu</h2>
        <p className="text-xs text-muted-foreground">O ramo arruma o menu, a barra de baixo, a tela inicial e os primeiros passos. Dá para ligar e desligar cada tela.</p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-52 flex-1 gap-2 text-sm font-medium">
          Ramo da loja
          <select value={ramo} onChange={(e) => setRamo(e.target.value as Segmento)}>
            <option value="">Escolha…</option>
            {listaSegmentos.map((s) => (
              <option key={s} value={s}>
                {segmentos[s].nome}
              </option>
            ))}
          </select>
        </label>
        <Button variant="outline" disabled={!ramo || ramo === aparencia.segmento} onClick={aplicar}>
          Usar este ramo
        </Button>
      </div>
      <div className="grid gap-3">
        {grupos.map((g) => {
          const itens = nav.filter((n) => n.grupo === g && !fixas.includes(n.to));
          if (itens.length === 0) return null;
          return (
            <div key={g}>
              <p className="mb-1 text-xs font-medium text-muted-foreground">{g}</p>
              {itens.map((n) => {
                const ligada = !aparencia.ocultas.includes(n.to);
                // tela que está na barra de baixo não some do menu sem antes sair da barra
                const naBarra = aparencia.barra.includes(n.to);
                return (
                  <label key={n.to} className="flex items-center justify-between gap-3 border-b py-2 text-sm last:border-0">
                    <span>
                      {n.label}
                      {naBarra && <span className="ml-2 text-xs text-muted-foreground">na barra de baixo</span>}
                    </span>
                    <Switch checked={ligada} disabled={naBarra && ligada} onCheckedChange={(v) => alternar(n.to, v)} aria-label={`Mostrar ${n.label} no menu`} />
                  </label>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}
