import { createRoute } from '@tanstack/react-router';
import { AjustesComputador } from '@/features/erp/desktop';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { pesar, temSerial } from '@/features/erp/balanca-serial';
import { quantidade } from '@/features/erp/format';
import { baudBalanca, definirPin, letraAtual, minutosPin, pinLigado, salvarBaudBalanca, salvarLetra, salvarTema, salvarVisaoPdv, tamanhosLetra, temaAtual, visaoPdv, type Letra, type Tema } from '@/features/erp/preferencias';
import { AparenciaLoja, BarraDeBaixo } from '@/features/erp/ajustes-loja';
import { LayoutGrid, List } from 'lucide-react';
import { Field, PageHeading } from '@/features/erp/shared';
import { appRoute } from './root';

export const ajustesRoute = createRoute({ getParentRoute: () => appRoute, path: 'ajustes', component: Ajustes });

function Ajustes() {
  const { user } = ajustesRoute.useRouteContext();
  const [tema, setTema] = useState<Tema>(temaAtual);
  const [temPin, setTemPin] = useState(pinLigado);
  const [pin, setPin] = useState('');
  const [minutos, setMinutos] = useState(String(minutosPin()));
  const [baud, setBaud] = useState(baudBalanca());
  const [letra, setLetra] = useState(letraAtual);
  const [visao, setVisao] = useState(visaoPdv);

  return (
    <>
      <PageHeading title="Ajustes" description="Deixe o sistema com a cara da sua loja." />
      <AparenciaLoja />
      <BarraDeBaixo />

      <h2 className="mt-8 mb-3 text-lg font-semibold">Neste aparelho</h2>
      <AjustesComputador />
      <section className="metric-card mb-4 grid max-w-xl gap-4">
        <div className="grid gap-2">
          <h3 className="font-semibold">Claro ou escuro</h3>
          <div className="grid grid-cols-3 gap-2">
            {(['claro', 'escuro', 'sistema'] as const).map((t) => (
              <Button key={t} variant={t === tema ? 'default' : 'outline'} onClick={() => (salvarTema(t), setTema(t))}>
                {t === 'claro' ? 'Claro' : t === 'escuro' ? 'Escuro' : 'Igual ao celular'}
              </Button>
            ))}
          </div>
        </div>
        <div className="grid gap-2">
          <h3 className="font-semibold">Tamanho da letra</h3>
          <div className="grid grid-cols-4 gap-2">
            {(Object.keys(tamanhosLetra) as Letra[]).map((l) => (
              <Button key={l} variant={l === letra ? 'default' : 'outline'} aria-label={`Letra ${l}`} onClick={() => (salvarLetra(l), setLetra(l))}>
                <span style={{ fontSize: tamanhosLetra[l] }}>Aa</span>
              </Button>
            ))}
          </div>
        </div>
        <div className="grid gap-2">
          <h3 className="font-semibold">Produtos no PDV</h3>
          <div className="grid grid-cols-2 gap-2">
            {(['lista', 'grade'] as const).map((v) => (
              <Button key={v} variant={v === visao ? 'default' : 'outline'} onClick={() => (salvarVisaoPdv(v), setVisao(v))}>
                {v === 'lista' ? <List /> : <LayoutGrid />}
                {v === 'lista' ? 'Lista compacta' : 'Grade com fotos'}
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Grade: blocos grandes para tocar, com o carrinho ao lado no computador e no tablet.</p>
        </div>
      </section>

      <section className="metric-card mb-4 grid max-w-xl gap-3">
        <h2 className="font-semibold">PIN para abrir o sistema</h2>
        <p className="text-sm text-muted-foreground">
          Pede um PIN ao abrir o app e depois de um tempo parado. Bom para o celular que fica no balcão. Esqueceu? Dá para sair e entrar de novo com e-mail e senha.
        </p>
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const m = Number(minutos);
            if (!/^\d{4,8}$/.test(pin)) return void toast.error('O PIN tem de 4 a 8 números');
            if (!Number.isInteger(m) || m < 1 || m > 240) return void toast.error('Tempo entre 1 e 240 minutos');
            await definirPin(user.id, pin, m);
            sessionStorage.setItem('erp:destravado', '1');
            setTemPin(true);
            setPin('');
            toast.success('PIN ligado');
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label={temPin ? 'Trocar PIN' : 'Novo PIN'}>
              <Input type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} />
            </Field>
            <Field label="Travar depois de (min)">
              <Input inputMode="numeric" value={minutos} onChange={(e) => setMinutos(e.target.value)} />
            </Field>
          </div>
          <div className="flex gap-2">
            <Button type="submit">{temPin ? 'Trocar PIN' : 'Ligar PIN'}</Button>
            {temPin && (
              <Button type="button" variant="outline" onClick={async () => (await definirPin(user.id, null), setTemPin(false), toast.success('PIN desligado'))}>
                Desligar PIN
              </Button>
            )}
          </div>
        </form>
      </section>

      <section className="metric-card grid max-w-xl gap-3">
        <h2 className="font-semibold">Balança ligada ao computador</h2>
        {!temSerial() ? (
          <p className="text-sm text-muted-foreground">Só funciona no Chrome ou no Edge de computador, com a balança ligada pelo cabo USB/serial.</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Liga o botão "Ler da balança" no PDV ao vender produto por kg. A velocidade (baud) está no manual da balança; a maioria usa 9600.
            </p>
            <Field label="Velocidade">
              <select value={baud ?? ''} onChange={(e) => (salvarBaudBalanca(Number(e.target.value) || null), setBaud(Number(e.target.value) || null))}>
                <option value="">Desligada</option>
                {[2400, 4800, 9600, 19200].map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </Field>
            {baud && (
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    toast.success(`A balança marcou ${quantidade(await pesar(baud))} kg`);
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : 'Não deu para ler a balança');
                  }
                }}
              >
                Testar: coloque algo na balança e toque aqui
              </Button>
            )}
          </>
        )}
      </section>
    </>
  );
}
