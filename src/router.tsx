import { ehErroDeRede } from './features/erp/fila';
import { createHashHistory, createRouter } from '@tanstack/react-router';
import { QueryClient } from '@tanstack/react-query';
import { appRoute, indexRoute, rootRoute } from './routes/root';
import { authRoute } from './routes/auth';
import { novaSenhaRoute } from './routes/nova-senha';
import { plataformaRoute } from './routes/plataforma.rota';
import { painelRoute } from './routes/painel';
import { venderRoute } from './routes/vender';
import { produtosRoute } from './routes/produtos';
import { fiadoRoute } from './routes/fiado';
import { clienteRoute } from './routes/cliente';
import { caixaRoute } from './routes/caixa';
import { comprovanteRoute } from './routes/comprovante';
import { compraNovaRoute, compraRoute, comprasRoute } from './routes/compras.rota';
import { fornecedoresRoute } from './routes/fornecedores.rota';
import { lojasRoute } from './routes/lojas.rota';
import { maisRoute } from './routes/mais';
import { financeiroRoute } from './routes/financeiro.rota';
import { vendasRoute } from './routes/vendas';
import { promocoesRoute } from './routes/promocoes.rota';
import { importarRoute } from './routes/importar.rota';
import { sugestaoRoute } from './routes/sugestao.rota';
import { inventarioRoute } from './routes/inventario.rota';
import { relatoriosRoute } from './routes/relatorios.rota';
import { extratoRoute } from './routes/extrato.rota';
import { exportarRoute } from './routes/exportar.rota';
import { precosRoute } from './routes/precos.rota';
import { etiquetasRoute } from './routes/etiquetas.rota';
import { checklistRoute } from './routes/checklist.rota';
import { ajustesRoute } from './routes/ajustes.rota';
import { inicioRoute } from './routes/inicio';
import { atacadoRoute } from './routes/atacado.rota';
import { auditoriaRoute, equipeRoute } from './routes/equipe.rota';
import { alertasRoute, analisesRoute } from './routes/analises';
import { bancosRoute } from './routes/bancos.rota';
import { orcamentoRoute } from './routes/orcamento.rota';
import { muralRoute, pessoalRoute, pontoRoute } from './routes/pessoal.rota';
import { mensagensRoute } from './routes/mensagens.rota';
import { notaRoute, notasRoute } from './routes/notas.rota';
import { avaliarRoute } from './routes/avaliar.rota';
import { contadorRoute } from './routes/contador.rota';
import { consultaRoute, tvRoute, vitrineRoute } from './routes/vitrine.rota';

export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, refetchInterval: (q) => (q.state.error && ehErroDeRede(q.state.error.message ?? '') ? 15_000 : false), gcTime: 7 * 24 * 60 * 60 * 1000 } } });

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
