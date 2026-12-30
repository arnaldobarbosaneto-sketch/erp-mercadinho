import { createRoute, redirect, useNavigate } from '@tanstack/react-router';
import { useEffect, useState, type FormEvent } from 'react';
import { LoaderCircle, Store } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/lib/supabase';
import { useQueryClient } from '@tanstack/react-query';
import { meuUsuario, trocarAcesso } from '@/features/erp/api';
import { meuUsuarioQuery } from '@/features/erp/convite-usuario';
import { rodar } from '@/features/erp/acoes';
import { Field } from '@/features/erp/shared';
import { CampoUsuario } from './auth';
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
  const [esqueceu] = useState(() => !!sessionStorage.getItem('erp:nova-senha')); // veio do link: a senha nova é obrigatória
  const qc = useQueryClient();
  const [senha, setSenha] = useState('');
  const [repetir, setRepetir] = useState('');
  const [busy, setBusy] = useState(false);
  const [usuario, setUsuario] = useState('');
  const navigate = useNavigate();
  useEffect(() => {
    void meuUsuario().then(
      (u) => u && setUsuario((atual) => atual || u),
      () => {},
    );
  }, []);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (senha !== repetir) return void toast.error('As duas senhas não são iguais');
    setBusy(true);
    const r = await rodar(() => trocarAcesso(usuario, senha || null));
    setBusy(false);
    if (!r.ok) return;
    sessionStorage.removeItem('erp:nova-senha');
    qc.setQueryData(meuUsuarioQuery.queryKey, usuario);
    toast.success(senha ? 'Pronto. Na próxima vez, entre com esse usuário e essa senha.' : 'Pronto. Na próxima vez, entre com esse usuário e a senha de sempre.');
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
          <h1 className="text-lg font-semibold">Seu usuário e sua senha</h1>
          <p className="text-sm text-muted-foreground">{esqueceu ? 'Valem para entrar no computador e no celular.' : 'O usuário entra no lugar do e-mail. Para manter a senha de hoje, deixe a senha em branco.'}</p>
        </div>
        <CampoUsuario valor={usuario} mudar={setUsuario} />
        <Field label="Senha nova">
          <Input className="h-11" placeholder="6 números ou mais" type="password" autoComplete="new-password" minLength={6} required={esqueceu} value={senha} onChange={(e) => setSenha(e.target.value)} />
        </Field>
        <Field label="Repita a senha">
          <Input className="h-11" type="password" autoComplete="new-password" minLength={6} required={!!senha} value={repetir} onChange={(e) => setRepetir(e.target.value)} />
        </Field>
        <Button type="submit" disabled={busy} className="h-11">
          {busy && <LoaderCircle className="animate-spin" />}
          Salvar
        </Button>
      </form>
    </main>
  );
}
