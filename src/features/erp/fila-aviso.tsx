import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { confirmar } from './confirmar';
import { toast } from 'sonner';
import { CloudOff, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { descartarVenda, enviarFila, useFila, useOnline } from './fila';
import { dataHora, dinheiro } from './format';
import { Modal } from './shared';

// faixa no topo: sem internet e/ou vendas guardadas esperando para subir
export function FilaAviso() {
  const online = useOnline();
  const fila = useFila();
  const qc = useQueryClient();
  const [aberta, setAberta] = useState(false);
  const [busy, setBusy] = useState(false);
  if (online && fila.length === 0) return null;
  const comErro = fila.filter((v) => v.erro).length;

  async function tentar() {
    setBusy(true);
    const n = await enviarFila();
    setBusy(false);
    if (n > 0) {
      toast.success(`${n} venda(s) enviada(s)`);
      await qc.invalidateQueries({ queryKey: ['erp'] });
    } else if (!navigator.onLine) toast.error('Ainda sem internet');
  }

  return (
    <>
      <div className={`no-print flex flex-wrap items-center gap-2 px-4 py-2 text-sm ${comErro ? 'bg-destructive/10 text-destructive' : 'bg-warning-soft'}`} role="status">
        {!online && <CloudOff className="size-4 shrink-0" />}
        <span className="flex-1">
          {!online && 'Sem internet: as vendas ficam guardadas neste aparelho. '}
          {fila.length > 0 && `${fila.length} venda(s) esperando para subir${comErro ? ` (${comErro} com problema)` : ''}.`}
        </span>
        {fila.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => setAberta(true)}>
            Ver
          </Button>
        )}
      </div>
      <Modal open={aberta} onClose={() => setAberta(false)} title="Vendas feitas sem internet" description="Sobem sozinhas quando a internet volta. As com problema precisam de atenção.">
        <div className="grid gap-2">
          {fila.map((v) => (
            <div key={v.chave} className="flex items-start gap-2 border-b py-2 text-sm">
              <span className="min-w-0 flex-1">
                {dataHora(v.quando)} · <b>{dinheiro(v.total)}</b>
                {v.fiado > 0 && ' · fiado'}
                {v.erro && <span className="block text-destructive">{v.erro}</span>}
              </span>
              {v.erro && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={async () => {
                    if (await confirmar('Descartar esta venda? Ela não vai entrar no sistema.', 'Descartar')) descartarVenda(v.chave);
                  }}
                >
                  Descartar
                </Button>
              )}
            </div>
          ))}
          <Button className="mt-2" disabled={busy} onClick={tentar}>
            <RefreshCw />
            Tentar enviar agora
          </Button>
        </div>
      </Modal>
    </>
  );
}
