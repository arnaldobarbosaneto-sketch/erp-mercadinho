import { createContext, useContext } from 'react';
import { useQuery } from '@tanstack/react-query';
import { meuAcesso, type Acesso } from './api';
import { Empty, Loading } from './shared';

// Papel de quem está logado. Quem garante as permissões é o banco; aqui é só para esconder o que não dá para usar.
const Ctx = createContext<Acesso | null>(null);

export function AcessoProvider({ children }: { children: React.ReactNode }) {
  const { data, isPending, error } = useQuery({ queryKey: ['erp', 'acesso'], queryFn: meuAcesso, staleTime: 5 * 60_000 });
  if (isPending) return <Loading />;
  if (!data) return <Empty title="Não foi possível carregar seu acesso" description={error?.message} />;
  return <Ctx.Provider value={data}>{children}</Ctx.Provider>;
}

export function useAcesso() {
  const a = useContext(Ctx);
  if (!a) throw new Error('useAcesso fora do AcessoProvider');
  return a;
}

// telas que o caixa usa; o resto é só do dono
const rotasCaixa = ['/inicio', '/vender', '/caixa', '/vendas', '/fiado', '/checklist', '/ajustes', '/mais', '/comprovante', '/notas', '/nota', '/ponto', '/mural', '/mensagens', '/alertas'];
export const caixaPode = (rota: string) => rotasCaixa.some((r) => rota === r || rota.startsWith(`${r}/`));
const barraPadraoCaixa = ['/vender', '/caixa', '/vendas', '/fiado'];
// barra de baixo: a do dono, tirando o que o caixa não usa e completando com o básico
export const barraDoCaixa = (barra: readonly string[]) => [...new Set([...barra.filter(caixaPode), ...barraPadraoCaixa])].slice(0, 4);
