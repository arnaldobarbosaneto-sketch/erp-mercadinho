import { createContext, useContext, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { lojasQuery } from './queries';
import { Empty, Loading } from './shared';
import type { Loja } from './model';

type LojaAtual = { lojas: Loja[]; ativas: Loja[]; loja: Loja; setLojaId: (id: string) => void };
const Ctx = createContext<LojaAtual | null>(null);

// A loja escolhida fica lembrada neste aparelho; todas as telas trabalham nela.
export function LojaProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const chave = `erp-mercadinho:loja:${userId}`;
  const { data: lojas, isPending, error } = useQuery(lojasQuery());
  const [lojaId, setId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(chave);
    } catch {
      return null;
    }
  });

  if (isPending) return <Loading />;
  // atualização que falhou não apaga o que está guardado: dá para vender sem internet
  if (!lojas) return <Empty title="Não foi possível carregar as lojas" description={error?.message} />;

  const ativas = lojas.filter((l) => l.ativo);
  const opcoes = ativas.length > 0 ? ativas : lojas;
  const loja = opcoes.find((l) => l.id === lojaId) ?? opcoes[0];
  const setLojaId = (id: string) => {
    setId(id);
    try {
      localStorage.setItem(chave, id);
    } catch {
      // sem localStorage: volta para a primeira loja ao recarregar
    }
  };
  return <Ctx.Provider value={{ lojas, ativas: opcoes, loja, setLojaId }}>{children}</Ctx.Provider>;
}

export function useLoja() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useLoja fora do LojaProvider');
  return c;
}
