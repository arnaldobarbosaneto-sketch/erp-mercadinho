import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/lib/supabase';

// Preferências deste aparelho (ficam no navegador, não no banco).
const ler = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const gravar = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    // modo privado: a preferência só vale até fechar
  }
};

export type Tema = 'claro' | 'escuro' | 'sistema';
export const temaAtual = () => (ler('erp:tema') as Tema | null) ?? 'claro';
export function aplicarTema(tema = temaAtual()) {
  const escuro = tema === 'escuro' || (tema === 'sistema' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', escuro);
}
export function salvarTema(tema: Tema) {
  gravar('erp:tema', tema);
  aplicarTema(tema);
}

// PIN: só o resumo (SHA-256) fica guardado. É uma trava de tela para quem passa no balcão,
// não substitui a senha da conta.
async function resumo(userId: string, pin: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${userId}:${pin}`));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export const pinLigado = () => !!ler('erp:pin');
export const minutosPin = () => Number(ler('erp:pin-minutos') ?? '5');
export async function definirPin(userId: string, pin: string | null, minutos = 5) {
  gravar('erp:pin', pin ? await resumo(userId, pin) : null);
  gravar('erp:pin-minutos', String(minutos));
}

export function TravaPin({ userId, children }: { userId: string; children: React.ReactNode }) {
  const [travado, setTravado] = useState(() => pinLigado() && sessionStorage.getItem('erp:destravado') !== '1');
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState(false);

  useEffect(() => {
    if (!pinLigado()) return;
    let ultimo = Date.now();
    const mexeu = () => (ultimo = Date.now());
    const t = setInterval(() => {
      if (Date.now() - ultimo > minutosPin() * 60_000) {
        sessionStorage.removeItem('erp:destravado');
        setTravado(true);
      }
    }, 15_000);
    addEventListener('pointerdown', mexeu);
    addEventListener('keydown', mexeu);
    return () => {
      clearInterval(t);
      removeEventListener('pointerdown', mexeu);
      removeEventListener('keydown', mexeu);
    };
  }, [travado]);

  if (!travado) return <>{children}</>;
  async function conferir(e: React.FormEvent) {
    e.preventDefault();
    if ((await resumo(userId, pin)) === ler('erp:pin')) {
      sessionStorage.setItem('erp:destravado', '1');
      setTravado(false);
      setPin('');
      setErro(false);
    } else {
      setErro(true);
      setPin('');
    }
  }
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6">
      <Lock className="size-10 text-primary" />
      <h1 className="text-xl font-semibold">Digite o PIN</h1>
      <form className="grid w-full max-w-xs gap-3" onSubmit={conferir}>
        <Input
          autoFocus
          type="password"
          inputMode="numeric"
          autoComplete="off"
          aria-label="PIN"
          className="h-14 text-center text-2xl tracking-[0.5em]"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
        />
        {erro && <p className="text-center text-sm text-destructive">PIN errado</p>}
        <Button className="h-12" disabled={pin.length < 4}>
          Entrar
        </Button>
      </form>
      <Button
        variant="link"
        onClick={async () => {
          await definirPin(userId, null);
          await supabase.auth.signOut();
        }}
      >
        Esqueci o PIN (sair e entrar com usuário e senha)
      </Button>
    </div>
  );
}

// balança no computador: velocidade da porta (null = desligada)
export const baudBalanca = () => {
  const b = Number(ler('erp:balanca-baud'));
  return b > 0 ? b : null;
};
export const salvarBaudBalanca = (b: number | null) => gravar('erp:balanca-baud', b ? String(b) : null);

// tamanho da letra deste aparelho: a interface inteira é em rem, então tudo cresce junto
export const tamanhosLetra = { pequena: '14px', normal: '16px', grande: '18px', enorme: '20px' } as const;
export type Letra = keyof typeof tamanhosLetra;
export const letraAtual = (): Letra => {
  const l = ler('erp:letra');
  return l && l in tamanhosLetra ? (l as Letra) : 'normal';
};
export function aplicarLetra(l = letraAtual()) {
  document.documentElement.style.fontSize = tamanhosLetra[l];
}
export function salvarLetra(l: Letra) {
  gravar('erp:letra', l);
  aplicarLetra(l);
}

// PDV em lista (compacto) ou grade (blocos com foto) neste aparelho
export type VisaoPdv = 'lista' | 'grade';
// sem escolha neste aparelho, vale a do ramo (padaria e lanchonete: grade; mercadinho: lista)
export const visaoPdv = (padrao: VisaoPdv = 'lista'): VisaoPdv => {
  const v = ler('erp:pdv-visao');
  return v === 'grade' || v === 'lista' ? v : padrao;
};
export const salvarVisaoPdv = (v: VisaoPdv) => gravar('erp:pdv-visao', v);
