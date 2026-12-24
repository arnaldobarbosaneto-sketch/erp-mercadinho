import { createRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import { Archive, Briefcase, Download, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getDre, getTabela, tabelasBackup } from '@/features/erp/api';
import { baixar, csv, zip } from '@/features/erp/arquivos';
import { hoje } from '@/features/erp/format';
import { notasParaContador } from '@/features/erp/fiscal';
import { Field, PageHeading } from '@/features/erp/shared';
import { appRoute } from './root';

export const exportarRoute = createRoute({ getParentRoute: () => appRoute, path: 'exportar', component: Exportar });

function mesAnterior() {
  const d = new Date(`${hoje().slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
}
const ultimoDia = (mes: string) => `${mes}-${String(new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`;
const tabela = (linhas: Record<string, unknown>[]) => (linhas.length ? csv(linhas as Record<string, string>[]) : '﻿(sem registros)');

function Exportar() {
  const [mes, setMes] = useState(mesAnterior);
  const [busy, setBusy] = useState<'contador' | 'backup' | null>(null);
  // primeiro junta, depois envia: o celular só deixa compartilhar logo depois de um toque
  const [pacote, setPacote] = useState<{ arquivo: File; resumo: string } | null>(null);
  const podeEnviar = pacote && navigator.canShare?.({ files: [pacote.arquivo] });

  async function enviar() {
    if (!pacote) return;
    try {
      await navigator.share({ files: [pacote.arquivo], title: pacote.arquivo.name, text: `Movimento de ${mes} da loja (planilhas e XMLs das notas).` });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast.error('Não deu para abrir o envio. Use Baixar e anexe o arquivo.');
    }
  }

  async function contador() {
    setBusy('contador');
    try {
      const inicio = `${mes}-01`;
      const fim = ultimoDia(mes);
      const noMes = { coluna: 'criado_em', de: `${inicio}T00:00:00-03:00`, ate: `${fim}T23:59:59.999-03:00` };
      const [vendas, devolucoes, contas, entradas, dre, notas, inutilizacoes] = await Promise.all([
        getTabela('vendas', noMes),
        getTabela('devolucoes', noMes),
        getTabela('contas', { coluna: 'vencimento', de: inicio, ate: fim }),
        getTabela('entradas', { coluna: 'data', de: inicio, ate: fim }),
        getDre({ data: { inicio, fim, lojaId: null } }),
        getTabela('notas_fiscais', { ...noMes, coluna: 'emitida_em' }),
        getTabela('inutilizacoes', noMes).then((l) => l.filter((i) => Number(i.ambiente) === 1)),
      ]);
      const nf = notasParaContador(notas);
      const noWindows = nf.canceladas + inutilizacoes.length > 0
        ? `\r\nCancelamentos (${nf.canceladas}) e inutilizações (${inutilizacoes.length}): o XML do evento fica no programa do Windows, em Notas fiscais > Exportar XMLs do mês.\r\n`
        : '';
      const esperando = nf.esperando ? `\r\n${nf.esperando} nota(s) emitida(s) sem internet ainda esperando a SEFAZ: não estão neste pacote.\r\n` : '';
      const idsVenda = new Set(vendas.map((v) => v.id));
      const idsEntrada = new Set(entradas.map((e) => e.id));
      const [itens, pagamentos, itensCompra] = await Promise.all([
        getTabela('venda_itens').then((l) => l.filter((i) => idsVenda.has(i.venda_id))),
        getTabela('venda_pagamentos').then((l) => l.filter((p) => idsVenda.has(p.venda_id))),
        getTabela('entrada_itens').then((l) => l.filter((i) => idsEntrada.has(i.entrada_id))),
      ]);
      const { despesas_por_categoria, ...linhasDre } = dre;
      const resultado = [
        ...Object.entries(linhasDre).map(([item, valor]) => ({ item, valor })),
        ...despesas_por_categoria.map((d) => ({ item: `despesa: ${d.categoria}`, valor: d.total })),
      ];
      const blob = zip([
          { nome: 'LEIA-ME.txt', conteudo: `Movimento de ${mes} do mercadinho.\r\nArquivos CSV separados por ponto e vírgula (abrem no Excel).\r\nValores em reais; datas em horário de Brasília.\r\nPasta notas: XML de cada NFC-e autorizada ou cancelada no mês (produção).\r\n${noWindows}${esperando}` },
          { nome: 'notas_fiscais.csv', conteudo: tabela(nf.resumo) },
          { nome: 'inutilizacoes.csv', conteudo: tabela(inutilizacoes) },
          ...nf.arquivos,
          { nome: 'resultado.csv', conteudo: tabela(resultado) },
          { nome: 'vendas.csv', conteudo: tabela(vendas) },
          { nome: 'vendas_itens.csv', conteudo: tabela(itens) },
          { nome: 'vendas_pagamentos.csv', conteudo: tabela(pagamentos) },
          { nome: 'devolucoes.csv', conteudo: tabela(devolucoes) },
          { nome: 'contas.csv', conteudo: tabela(contas) },
          { nome: 'compras.csv', conteudo: tabela(entradas) },
          { nome: 'compras_itens.csv', conteudo: tabela(itensCompra) },
        ]);
      setPacote({
        arquivo: new File([blob], `contador-${mes}.zip`, { type: 'application/zip' }),
        resumo: `${vendas.length} venda(s), ${nf.arquivos.length} nota(s) fiscal(is), ${entradas.length} compra(s) e ${contas.length} conta(s).`,
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não deu para gerar');
    } finally {
      setBusy(null);
    }
  }

  async function backup() {
    setBusy('backup');
    try {
      const tudo = await Promise.all(tabelasBackup.map(async (t) => [t, await getTabela(t)] as const));
      baixar(
        `backup-mercadinho-${hoje()}.zip`,
        zip([
          { nome: 'backup.json', conteudo: JSON.stringify({ gerado_em: new Date().toISOString(), tabelas: Object.fromEntries(tudo) }) },
          ...tudo.map(([t, linhas]) => ({ nome: `planilhas/${t}.csv`, conteudo: tabela(linhas) })),
        ]),
      );
      toast.success(`Backup baixado: ${tudo.reduce((n, [, l]) => n + l.length, 0)} registros`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não deu para gerar o backup');
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeading title="Exportar" description="Notas fiscais e planilhas para o contador, e cópia de segurança de tudo." />
      <section className="metric-card mb-6 grid max-w-xl gap-4">
        <h2 className="flex items-center gap-2 font-semibold">
          <Briefcase className="size-5" /> Pacote do contador
        </h2>
        <p className="text-sm text-muted-foreground">
          Um .zip com os XMLs das notas fiscais e as planilhas do mês (vendas, formas de pagamento, devoluções, contas, compras e resultado), que abrem no Excel.
        </p>
        <Field label="Mês">
          <Input type="month" value={mes} max={hoje().slice(0, 7)} onChange={(e) => (setMes(e.target.value), setPacote(null))} />
        </Field>
        {!pacote ? (
          <Button className="h-12" disabled={busy !== null} onClick={contador}>
            {busy === 'contador' ? 'Juntando…' : 'Preparar pacote do contador'}
          </Button>
        ) : (
          <>
            <p className="text-sm">
              Pronto: {pacote.resumo}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {podeEnviar && (
                <Button className="h-12" onClick={enviar}>
                  <Send />
                  Enviar (WhatsApp, e-mail…)
                </Button>
              )}
              <Button className="h-12" variant={podeEnviar ? 'outline' : 'default'} onClick={() => (baixar(pacote.arquivo.name, pacote.arquivo), toast.success('Baixado. Anexe o arquivo na conversa ou no e-mail do contador.'))}>
                <Download />
                Baixar
              </Button>
            </div>
          </>
        )}
      </section>
      <section className="metric-card grid max-w-xl gap-4">
        <h2 className="flex items-center gap-2 font-semibold">
          <Archive className="size-5" /> Backup completo
        </h2>
        <p className="text-sm text-muted-foreground">
          Todos os seus dados (produtos, estoque, clientes, fiado, vendas, caixa, compras, contas) em JSON e em planilhas. Guarde no Google Drive ou num pendrive uma vez por semana.
        </p>
        <Button className="h-12" variant="outline" disabled={busy !== null} onClick={backup}>
          {busy === 'backup' ? 'Juntando tudo…' : 'Baixar backup'}
        </Button>
      </section>
    </>
  );
}
