import { createRoute, useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Beef,
  Beer,
  ChartNoAxesCombined,
  Croissant,
  Eye,
  EyeOff,
  FileText,
  HandCoins,
  LoaderCircle,
  PawPrint,
  Sandwich,
  ScanBarcode,
  Shirt,
  ShoppingBasket,
  Store,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/lib/supabase';
import { erro, Field } from '@/features/erp/shared';
import { PRODUTO } from '@/features/erp/marca';
import { listaSegmentos, perfilDoSegmento, segmentos, type Segmento } from '@/features/erp/segmentos';
import { rootRoute } from './root';

export const authRoute = createRoute({ getParentRoute: () => rootRoute, path: '/auth', component: Auth });

const icones: Record<Segmento, LucideIcon> = {
  mercadinho: ShoppingBasket,
  padaria: Croissant,
  acougue: Beef,
  bebidas: Beer,
  roupas: Shirt,
  lanchonete: Sandwich,
  petshop: PawPrint,
};

const recursos: [LucideIcon, string, string][] = [
  [ScanBarcode, 'Caixa rápido', 'Leitor de código, balança, Pix e troco calculado.'],
  [HandCoins, 'Fiado sob controle', 'Limite por cliente e cobrança pronta pelo WhatsApp.'],
  [Store, 'Estoque e compras', 'Validade, estoque baixo e sugestão do que comprar.'],
  [ChartNoAxesCombined, 'Painel e financeiro', 'Faturamento, lucro, contas a pagar e relatórios.'],
  [FileText, 'Nota fiscal (NFC-e)', 'Pelo programa do Windows, direto na SEFAZ. Em fase de testes.'],
  [WifiOff, 'Funciona sem internet', 'O caixa continua vendendo e manda tudo quando a conexão volta.'],
];

function Auth() {
  const [modo, setModo] = useState<'entrar' | 'ramo' | 'dados'>('entrar');
  const [ramo, setRamo] = useState<Segmento | null>(null);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [loja, setLoja] = useState('');
  const [nome, setNome] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [mostrar, setMostrar] = useState(false);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function entrar(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
      if (error) return void toast.error(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos' : error.message);
      await navigate({ to: '/painel' });
    } catch (e) {
      erro(e);
    } finally {
      setBusy(false);
    }
  }

  async function criar(e: FormEvent) {
    e.preventDefault();
    if (busy || !ramo) return;
    setBusy(true);
    try {
      // volta para este mesmo endereço (GitHub Pages fica numa subpasta)
      const redirect = window.location.origin + window.location.pathname;
      const { data, error } = await supabase.auth.signUp({
        email,
        password: senha,
        options: {
          emailRedirectTo: redirect,
          // o ramo já monta o menu, a barra e a tela inicial; o nome da loja vira a primeira loja
          data: { nome: nome.trim(), whatsapp: whatsapp.replace(/\D/g, '') || null, loja_inicial: loja.trim(), aparencia: perfilDoSegmento(ramo) },
        },
      });
      if (error) return void toast.error(error.message === 'User already registered' ? 'Este e-mail já tem conta. Entre com ele.' : error.message);
      if (data.session) await navigate({ to: '/inicio' });
      else {
        toast.success('Conta criada. Confirme pelo link que enviamos ao seu e-mail e depois entre.');
        setModo('entrar');
      }
    } catch (e) {
      erro(e);
    } finally {
      setBusy(false);
    }
  }

  const campoSenha = (novo: boolean) => (
    <Field label="Senha">
      <div className="relative">
        <Input
          className="h-11 pr-12"
          type={mostrar ? 'text' : 'password'}
          autoComplete={novo ? 'new-password' : 'current-password'}
          placeholder={novo ? 'Pelo menos 6 letras ou números' : 'Sua senha'}
          minLength={novo ? 6 : 1}
          required
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        <Button type="button" variant="ghost" size="icon" className="absolute top-0 right-0.5 md:top-1" aria-label={mostrar ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setMostrar(!mostrar)}>
          {mostrar ? <EyeOff /> : <Eye />}
        </Button>
      </div>
    </Field>
  );

  return (
    <main className="vitrine">
      <section className="vitrine-cartao" aria-label={modo === 'entrar' ? 'Entrar' : 'Criar conta'}>
        <div className="mb-6 flex items-center gap-2.5">
          <span className="brand-icon">
            <Store size={18} />
          </span>
          <strong className="text-lg">{PRODUTO}</strong>
        </div>
        <div className="mb-6 grid grid-cols-2 rounded-[var(--radius)] border p-1" role="tablist">
          <button type="button" role="tab" aria-selected={modo === 'entrar'} className="aba" onClick={() => setModo('entrar')}>
            Entrar
          </button>
          <button type="button" role="tab" aria-selected={modo !== 'entrar'} className="aba" onClick={() => setModo(ramo ? 'dados' : 'ramo')}>
            Criar conta
          </button>
        </div>

        {modo === 'entrar' && (
          <form className="grid gap-4" onSubmit={entrar}>
            <Field label="E-mail">
              <Input className="h-11" type="email" autoComplete="email" placeholder="seu@email.com" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            {campoSenha(false)}
            <Button type="submit" disabled={busy} className="mt-1 h-11 w-full">
              {busy && <LoaderCircle className="animate-spin" />}
              Entrar
            </Button>
          </form>
        )}

        {modo === 'ramo' && (
          <div className="grid gap-3">
            <div>
              <h1 className="text-lg font-semibold">Qual é o seu ramo?</h1>
              <p className="text-sm text-muted-foreground">O sistema já começa com o menu e os exemplos do seu tipo de comércio.</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {listaSegmentos.map((s) => {
                const Icone = icones[s];
                return (
                  <button key={s} type="button" className="ramo" aria-pressed={ramo === s} onClick={() => (setRamo(s), setModo('dados'))}>
                    <Icone className="size-5 shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{segmentos[s].nome}</span>
                      {segmentos[s].emBreve && <span className="block text-[11px] text-muted-foreground">mais funções em breve</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {modo === 'dados' && ramo && (
          <form className="grid gap-4" onSubmit={criar}>
            <button type="button" className="flex items-center gap-2 text-left text-sm text-muted-foreground hover:text-foreground" onClick={() => setModo('ramo')}>
              <ArrowLeft className="size-4" />
              Ramo: <strong className="text-foreground">{segmentos[ramo].nome}</strong> (trocar)
            </button>
            <Field label="Nome da loja">
              <Input className="h-11" required maxLength={60} placeholder="Ex.: Mercadinho Santa Luzia" value={loja} onChange={(e) => setLoja(e.target.value)} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Seu nome">
                <Input className="h-11" required autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} />
              </Field>
              <Field label="WhatsApp (opcional)">
                <Input className="h-11" type="tel" inputMode="tel" autoComplete="tel" placeholder="(84) 9 9999-9999" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
              </Field>
            </div>
            <Field label="E-mail">
              <Input className="h-11" type="email" autoComplete="email" placeholder="seu@email.com" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            {campoSenha(true)}
            <Button type="submit" disabled={busy} className="mt-1 h-11 w-full">
              {busy && <LoaderCircle className="animate-spin" />}
              Criar conta grátis
              {!busy && <ArrowRight className="ml-auto" />}
            </Button>
            <p className="text-xs text-muted-foreground">Seus dados e os dos seus clientes ficam só na sua conta.</p>
          </form>
        )}
      </section>

      <section className="vitrine-produto">
        <h2 className="vitrine-titulo">Venda, estoque, fiado e nota fiscal no mesmo balcão.</h2>
        <p className="vitrine-sub">
          Sistema de gestão para o comércio do bairro. Funciona no computador do caixa, no celular do dono e continua vendendo quando a internet cai.
        </p>
        <ul className="vitrine-ramos" aria-label="Ramos atendidos">
          {listaSegmentos.map((s) => {
            const Icone = icones[s];
            return (
              <li key={s}>
                <Icone className="size-4" />
                {segmentos[s].nome}
              </li>
            );
          })}
        </ul>
        <figure className="vitrine-tela">
          <img src={`${import.meta.env.BASE_URL}vitrine/caixa.jpg`} alt="Tela de vendas do sistema: produtos, carrinho e total a pagar" width={1600} height={960} />
        </figure>
        <ul className="vitrine-recursos">
          {recursos.map(([Icone, titulo, texto]) => (
            <li key={titulo}>
              <Icone className="size-5" />
              <span>
                <strong>{titulo}</strong>
                {texto}
              </span>
            </li>
          ))}
        </ul>
        <figure className="vitrine-telas">
          <img src={`${import.meta.env.BASE_URL}vitrine/painel.jpg`} alt="Painel com faturamento, ticket médio e gráfico por dia" loading="lazy" width={1600} height={960} />
          <img src={`${import.meta.env.BASE_URL}vitrine/celular.jpg`} alt="O sistema no celular" loading="lazy" width={390} height={844} />
        </figure>
        <p className="mt-10 text-xs opacity-60">© {new Date().getFullYear()} {PRODUTO}</p>
      </section>
    </main>
  );
}
