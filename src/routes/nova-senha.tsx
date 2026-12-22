import { createRoute, redirect, useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { LoaderCircle, Store } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/lib/supabase';
import { Field } from '@/features/erp/shared';
import { PRODUTO } from '@/features/erp/marca';
import { rootRoute } from './root';

// Aberta pelo link de "esqueci minha senha" (o link já faz o login) ou por Ajustes, para trocar a senha.
export const novaSenhaRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/nova-senha',
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: '/auth' });
  },
  component: NovaSenha,
});

function NovaSenha() {
  const [senha, setSenha] = useState('');
  const [repetir, setRepetir] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (senha !== repetir) return void toast.error('As duas senhas não são iguais');
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: senha });
    setBusy(false);
    if (error) return void toast.error(error.message.includes('different from the old') ? 'Use uma senha diferente da anterior' : error.message);
    sessionStorage.removeItem('erp:nova-senha');
    toast.success('Senha nova salva');
    await navigate({ to: '/' });
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-background p-5">
      <form className="metric-card grid w-full max-w-sm gap-4 p-6" onSubmit={salvar}>
        <div className="flex items-center gap-2.5">
          <span className="brand-icon">
            <Store size={18} />
          </span>
          <strong className="text-lg">{PRODUTO}</strong>
        </div>
        <div>
          <h1 className="text-lg font-semibold">Crie uma senha nova</h1>
          <p className="text-sm text-muted-foreground">Ela vale para entrar no computador e no celular.</p>
        </div>
        <Field label="Senha nova">
          <Input className="h-11" type="password" autoComplete="new-password" minLength={6} required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </Field>
        <Field label="Repita a senha">
          <Input className="h-11" type="password" autoComplete="new-password" minLength={6} required value={repetir} onChange={(e) => setRepetir(e.target.value)} />
        </Field>
        <Button type="submit" disabled={busy} className="h-11">
          {busy && <LoaderCircle className="animate-spin" />}
          Salvar senha nova
        </Button>
      </form>
    </main>
  );
}
