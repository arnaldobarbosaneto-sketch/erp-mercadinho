import { createRoute, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, ShieldCheck, Store } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NOME_LOJA } from '@/config';
import { supabase } from '@/lib/supabase';
import { erro, Field } from '@/features/erp/shared';
import { rootRoute } from './root';

export const authRoute = createRoute({ getParentRoute: () => rootRoute, path: '/auth', component: Auth });

function Auth() {
  const [cadastro, setCadastro] = useState(false);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [mostrar, setMostrar] = useState(false);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      if (cadastro) {
        // volta para este mesmo endereço (GitHub Pages fica numa subpasta)
        const redirect = window.location.origin + window.location.pathname;
        const { data, error } = await supabase.auth.signUp({ email, password: senha, options: { emailRedirectTo: redirect } });
        if (error) return void toast.error(error.message);
        if (data.session) await navigate({ to: '/painel' });
        else {
          toast.success('Conta criada. Confira seu e-mail para confirmar o cadastro e depois entre.');
          setCadastro(false);
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
        if (error) return void toast.error(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos' : error.message);
        await navigate({ to: '/painel' });
      }
    } catch (e) {
      erro(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-brand">
        <span className="brand-icon">
          <Store size={26} />
        </span>
        <span>
          ERP <strong>Mercadinho</strong>
        </span>
      </div>
      <div className="auth-wrap">
        <div className="mb-7">
          <h1 className="text-3xl font-semibold">{cadastro ? 'Sua loja começa aqui.' : 'Bom ter você por aqui.'}</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            {cadastro ? 'Crie sua conta no ERP Mercadinho.' : 'Entre na sua conta para cuidar do seu mercadinho.'}
          </p>
        </div>
        <form className="grid gap-5" onSubmit={enviar}>
          <Field label="E-mail">
            <div className="relative">
              <Mail className="absolute left-3.5 top-3.5 size-5 text-muted-foreground" />
              <Input className="h-12 pl-11" type="email" autoComplete="email" placeholder="seu@email.com" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </Field>
          <Field label="Senha">
            <div className="relative">
              <LockKeyhole className="absolute left-3.5 top-3.5 size-5 text-muted-foreground" />
              <Input
                className="h-12 pl-11 pr-12"
                type={mostrar ? 'text' : 'password'}
                autoComplete={cadastro ? 'new-password' : 'current-password'}
                placeholder="Sua senha"
                minLength={cadastro ? 6 : 1}
                required
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
              />
              <Button type="button" variant="ghost" size="icon" className="absolute right-0.5 top-0.5" aria-label={mostrar ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setMostrar(!mostrar)}>
                {mostrar ? <EyeOff /> : <Eye />}
              </Button>
            </div>
          </Field>
          <Button type="submit" disabled={busy} className="mt-1 h-12 w-full">
            {busy && <LoaderCircle className="animate-spin" />}
            {cadastro ? 'Criar conta' : 'Entrar'}
            {!busy && <ArrowRight className="ml-auto" />}
          </Button>
        </form>
        <div className="mt-6 flex items-center justify-center gap-1 text-sm">
          <span className="text-muted-foreground">{cadastro ? 'Já tem uma conta?' : 'Primeiro acesso?'}</span>
          <Button variant="link" className="px-2" onClick={() => setCadastro(!cadastro)}>
            {cadastro ? 'Entrar' : 'Criar conta'}
          </Button>
        </div>
        <div className="mt-7 flex items-center justify-center gap-2 border-t pt-6 text-xs text-muted-foreground">
          <ShieldCheck className="size-4 text-success" />
          Seus dados, só seus.
        </div>
      </div>
      <p className="auth-footer">ERP Mercadinho · {NOME_LOJA}</p>
    </main>
  );
}
