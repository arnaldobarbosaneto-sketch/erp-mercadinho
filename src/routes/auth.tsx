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
  MailCheck,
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
import { LINK_PRIVACIDADE, LINK_TERMOS, VERSAO_TERMOS } from '@/features/erp/termos';
import { PRODUTO, SIMBOLO } from '@/features/erp/marca';
import { ehSegmento, listaSegmentos, perfilDoSegmento, segmentos, type Segmento } from '@/features/erp/segmentos';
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
  [FileText, 'Nota fiscal (NFC-e)', 'Pelo programa do Windows, direto na SEFAZ, sem custo por nota.'],
  [WifiOff, 'Funciona sem internet', 'O caixa continua vendendo e manda tudo quando a conexão volta.'],
];

// volta para este mesmo endereço (GitHub Pages fica numa subpasta)
const voltar = () => window.location.origin + window.location.pathname;
const traduzir = (m: string) =>
  /rate limit/i.test(m)
    ? 'Muitos e-mails enviados agora. Tente de novo em alguns minutos.'
    : /not authorized/i.test(m)
      ? 'O envio de e-mails ainda não está liberado para este endereço. Fale com o suporte.'
      : /signups not allowed/i.test(m)
        ? 'Não achamos conta com este e-mail. Use "Criar conta".'
        : m;

// vindo do site: #/auth?criar=1 abre o cadastro; #/auth?criar=padaria já escolhe o ramo
function pedidoDoSite(): { modo: 'entrar' | 'ramo' | 'dados'; ramo: Segmento | null } {
  const criar = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('criar');
  if (!criar) return { modo: 'entrar', ramo: null };
  return ehSegmento(criar) ? { modo: 'dados', ramo: criar } : { modo: 'ramo', ramo: null };
}

function Auth() {
  const [inicial] = useState(pedidoDoSite);
  const [modo, setModo] = useState<'entrar' | 'ramo' | 'dados' | 'recuperar' | 'link'>(inicial.modo);
  const [enviado, setEnviado] = useState(''); // e-mail para onde foi o link
  const [ramo, setRamo] = useState<Segmento | null>(inicial.ramo);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [loja, setLoja] = useState('');
  const [nome, setNome] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [aceite, setAceite] = useState(false);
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
      const redirect = voltar();
      const { data, error } = await supabase.auth.signUp({
        email,
        password: senha,
        options: {
          emailRedirectTo: redirect,
          // o ramo já monta o menu, a barra e a tela inicial; o nome da loja vira a primeira loja
          data: { nome: nome.trim(), whatsapp: whatsapp.replace(/\D/g, '') || null, loja_inicial: loja.trim(), aparencia: perfilDoSegmento(ramo), termos: { versao: VERSAO_TERMOS, em: new Date().toISOString() } },
        },
      });
      if (error) return void toast.error(error.message === 'User already registered' ? 'Este e-mail já tem conta. Entre com ele.' : traduzir(error.message));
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

  // "esqueci minha senha" e "entrar com link": os dois mandam um link para o e-mail
  async function mandarLink(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const { error } =
        modo === 'recuperar'
          ? await supabase.auth.resetPasswordForEmail(email, { redirectTo: voltar() })
          : await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: voltar(), shouldCreateUser: false } });
      if (error) return void toast.error(traduzir(error.message));
      setEnviado(email);
    } catch (e) {
      erro(e);
    } finally {
      setBusy(false);
    }
  }
  const ir = (m: typeof modo) => (setEnviado(''), setModo(m));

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
      <section className="vitrine-cartao" aria-label="Entrar ou criar conta">
        <div className="mb-6 flex items-center gap-2.5">
          <img src={SIMBOLO} alt="" className="h-9 w-auto" />
          <strong className="text-lg">{PRODUTO}</strong>
        </div>
        <div className="mb-6 grid grid-cols-2 rounded-[var(--radius)] border p-1" role="tablist">
          <button type="button" role="tab" aria-selected={modo === 'entrar' || modo === 'recuperar' || modo === 'link'} className="aba" onClick={() => ir('entrar')}>
            Entrar
          </button>
          <button type="button" role="tab" aria-selected={modo === 'ramo' || modo === 'dados'} className="aba" onClick={() => ir(ramo ? 'dados' : 'ramo')}>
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
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <button type="button" className="text-primary hover:underline" onClick={() => ir('recuperar')}>
                Esqueci minha senha
              </button>
              <button type="button" className="text-primary hover:underline" onClick={() => ir('link')}>
                Entrar com link por e-mail
              </button>
            </div>
          </form>
        )}

        {(modo === 'recuperar' || modo === 'link') &&
          (enviado ? (
            <div className="grid gap-4">
              <div className="flex items-start gap-3 rounded-[var(--radius)] border border-success/40 bg-success-soft p-4 text-sm">
                <MailCheck className="mt-0.5 size-5 shrink-0 text-success" />
                <p>
                  Enviamos um link para <strong>{enviado}</strong>. Abra o e-mail {modo === 'recuperar' ? 'e crie uma senha nova.' : 'e toque no link para entrar.'} Se não chegar em
                  alguns minutos, olhe o spam.
                </p>
              </div>
              <Button variant="outline" className="h-11" onClick={() => ir('entrar')}>
                <ArrowLeft />
                Voltar para entrar
              </Button>
            </div>
          ) : (
            <form className="grid gap-4" onSubmit={mandarLink}>
              <div>
                <h1 className="text-lg font-semibold">{modo === 'recuperar' ? 'Recuperar a senha' : 'Entrar sem senha'}</h1>
                <p className="text-sm text-muted-foreground">
                  {modo === 'recuperar' ? 'Mandamos um link para você criar uma senha nova.' : 'Mandamos um link: é só tocar nele para entrar.'}
                </p>
              </div>
              <Field label="E-mail">
                <Input className="h-11" type="email" autoComplete="email" placeholder="seu@email.com" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <Button type="submit" disabled={busy} className="h-11 w-full">
                {busy && <LoaderCircle className="animate-spin" />}
                Mandar link
              </Button>
              <button type="button" className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground" onClick={() => ir('entrar')}>
                <ArrowLeft className="size-4" />
                Voltar para entrar com senha
              </button>
            </form>
          ))}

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
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0" required checked={aceite} onChange={(e) => setAceite(e.target.checked)} />
              <span>
                Li e aceito os{' '}
                <a className="text-primary underline" href={LINK_TERMOS} target="_blank" rel="noreferrer">
                  Termos de uso
                </a>{' '}
                e a{' '}
                <a className="text-primary underline" href={LINK_PRIVACIDADE} target="_blank" rel="noreferrer">
                  Política de privacidade
                </a>
                .
              </span>
            </label>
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
        <nav className="mb-10 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium" aria-label="Site">
          {[
            ['recursos.html', 'Recursos'],
            ['planos.html', 'Planos e preços'],
            ['perguntas.html', 'Perguntas frequentes'],
          ].map(([href, nome]) => (
            <a key={href} href={`${import.meta.env.BASE_URL}${href}`} className="text-inherit opacity-80 hover:opacity-100 hover:underline">
              {nome}
            </a>
          ))}
        </nav>
        <h2 className="vitrine-titulo">Venda, estoque, fiado e nota fiscal no mesmo balcão.</h2>
        <p className="vitrine-sub">
          Sistema de gestão para o comércio do bairro. Funciona no computador do caixa, no celular do dono e continua vendendo quando a internet cai.
        </p>
        <ul className="vitrine-ramos" aria-label="Ramos atendidos">
          {listaSegmentos.map((s) => {
            const Icone = icones[s];
            return (
              <li key={s}>
                <a href={`${import.meta.env.BASE_URL}ramos/${s}.html`} className="flex items-center gap-2 text-inherit no-underline">
                  <Icone className="size-4" />
                  {segmentos[s].nome}
                </a>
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
