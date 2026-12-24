import { createHashHistory, createRouter } from '@tanstack/react-router';
import { QueryClient } from '@tanstack/react-query';
import { appRoute, indexRoute, rootRoute } from './routes/root';
import { authRoute } from './routes/auth';
import { novaSenhaRoute } from './routes/nova-senha';
import { plataformaRoute } from './routes/plataforma';
import { painelRoute } from './routes/painel';
import { venderRoute } from './routes/vender';
import { produtosRoute } from './routes/produtos';
import { fiadoRoute } from './routes/fiado';
import { clienteRoute } from './routes/cliente';
import { caixaRoute } from './routes/caixa';
import { comprovanteRoute } from './routes/comprovante';
import { compraNovaRoute, compraRoute, comprasRoute } from './routes/compras';
import { fornecedoresRoute } from './routes/fornecedores';
import { lojasRoute } from './routes/lojas';
import { maisRoute } from './routes/mais';
import { financeiroRoute } from './routes/financeiro';
import { vendasRoute } from './routes/vendas';
import { promocoesRoute } from './routes/promocoes';
import { importarRoute } from './routes/importar';
import { sugestaoRoute } from './routes/sugestao';
import { inventarioRoute } from './routes/inventario';
import { relatoriosRoute } from './routes/relatorios';
import { extratoRoute } from './routes/extrato';
import { exportarRoute } from './routes/exportar';
import { precosRoute } from './routes/precos';
import { etiquetasRoute } from './routes/etiquetas';
import { checklistRoute } from './routes/checklist';
import { ajustesRoute } from './routes/ajustes';
import { inicioRoute } from './routes/inicio';
import { atacadoRoute } from './routes/atacado';
import { auditoriaRoute, equipeRoute } from './routes/equipe';
import { alertasRoute, analisesRoute } from './routes/analises';
import { bancosRoute } from './routes/bancos';
import { orcamentoRoute } from './routes/orcamento';
import { muralRoute, pessoalRoute, pontoRoute } from './routes/pessoal';
import { mensagensRoute } from './routes/mensagens';
import { notaRoute, notasRoute } from './routes/notas';
import { avaliarRoute } from './routes/avaliar';
import { contadorRoute } from './routes/contador';
import { consultaRoute, tvRoute, vitrineRoute } from './routes/vitrine';

export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, gcTime: 7 * 24 * 60 * 60 * 1000 } } });

const routeTree = rootRoute.addChildren([
  authRoute,
  novaSenhaRoute,
  vitrineRoute,
  consultaRoute,
  tvRoute,
  avaliarRoute,
  contadorRoute,
  appRoute.addChildren([
    indexRoute,
    painelRoute,
    venderRoute,
    produtosRoute,
    fiadoRoute,
    clienteRoute,
    caixaRoute,
    comprovanteRoute,
    comprasRoute,
    compraNovaRoute,
    compraRoute,
    fornecedoresRoute,
    lojasRoute,
    maisRoute,
    financeiroRoute,
    vendasRoute,
    promocoesRoute,
    importarRoute,
    sugestaoRoute,
    inventarioRoute,
    relatoriosRoute,
    extratoRoute,
    exportarRoute,
    precosRoute,
    etiquetasRoute,
    checklistRoute,
    ajustesRoute,
    inicioRoute,
    atacadoRoute,
    equipeRoute,
    auditoriaRoute,
    analisesRoute,
    alertasRoute,
    bancosRoute,
    orcamentoRoute,
    pessoalRoute,
    pontoRoute,
    muralRoute,
    mensagensRoute,
    notasRoute,
    notaRoute,
    plataformaRoute,
  ]),
]);

// Rotas no "#" (ex.: .../#/vender): o GitHub Pages só serve arquivos, sem rotas no servidor.
export const router = createRouter({ routeTree, history: createHashHistory(), context: { queryClient } });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
