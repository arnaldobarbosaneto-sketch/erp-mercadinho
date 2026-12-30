import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { meuUsuario } from './api';

export const meuUsuarioQuery = { queryKey: ['erp', 'meu-usuario'], queryFn: meuUsuario, retry: false, staleTime: Infinity } as const;
const CHAVE = 'erp:convite-usuario';

/** Quem criou a conta antes só tem e-mail: convida a criar o usuário, sem obrigar. */
export function ConviteUsuario() {
  const [dispensado, setDispensado] = useState(() => !!localStorage.getItem(CHAVE));
  const { data } = useQuery(meuUsuarioQuery);
  if (dispensado || data !== null) return null; // undefined = ainda não sabe, ou sem internet
  return (
    <div className="no-print flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-card px-4 py-2 text-sm">
      <span className="min-w-0 flex-1 basis-60">Agora dá para entrar com um usuário, sem digitar o e-mail.</span>
      <Button asChild size="sm">
        <Link to="/nova-senha">Criar meu usuário</Link>
      </Button>
      <Button size="icon" variant="ghost" aria-label="Dispensar" onClick={() => (localStorage.setItem(CHAVE, '1'), setDispensado(true))}>
        <X />
      </Button>
    </div>
  );
}
