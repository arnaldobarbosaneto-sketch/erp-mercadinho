import { createRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import { Archive, Briefcase } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getDre, getTabela, tabelasBackup } from '@/features/erp/api';
import { baixar, csv, zip } from '@/features/erp/arquivos';
import { hoje } from '@/features/erp/format';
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

  async function contador() {
    setBusy('contador');
    try {
      const inicio = `${mes}-01`;
      const fim = ultimoDia(mes);
      const noMes = { coluna: 'criado_em', de: `${inicio}T00:00:00-03:00`, ate: `${fim}T23:59:59.999-03:00` };
      const [vendas, devolucoes, contas, entradas, dre] = await Promise.all([
        getTabela('vendas', noMes),
        getTabela('devolucoes', noMes),
        getTabela('contas', { coluna: 'vencimento', de: inicio, ate: fim }),
        getTabela('entradas', { coluna: 'data', de: inicio, ate: fim }),
        getDre({ data: { inicio, fim, lojaId: null } }),
      ]);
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
      baixar(
        `contador-${mes}.zip`,
        zip([
          { nome: 'LEIA-ME.txt', conteudo: `Movimento de ${mes} do mercadinho.\r\nArquivos CSV separados por ponto e vírgula (abrem no Excel).\r\nValores em reais; datas em horário de Brasília.\r\n` },
          { nome: 'resultado.csv', conteudo: tabela(resultado) },
          { nome: 'vendas.csv', conteudo: tabela(vendas) },
          { nome: 'vendas_itens.csv', conteudo: tabela(itens) },
          { nome: 'vendas_pagamentos.csv', conteudo: tabela(pagamentos) },
          { nome: 'devolucoes.csv', conteudo: tabela(devolucoes) },
          { nome: 'contas.csv', conteudo: tabela(contas) },
          { nome: 'compras.csv', conteudo: tabela(entradas) },
          { nome: 'compras_itens.csv', conteudo: tabela(itensCompra) },
        ]),
      );
      toast.success('Pacote do contador baixado');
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
      <PageHeading title="Exportar" description="Planilhas para o contador e cópia de segurança de tudo." />
      <section className="metric-card mb-6 grid max-w-xl gap-4">
        <h2 className="flex items-center gap-2 font-semibold">
          <Briefcase className="size-5" /> Pacote do contador
        </h2>
        <p className="text-sm text-muted-foreground">Um .zip com vendas, formas de pagamento, devoluções, contas, compras e o resultado do mês, em planilhas que abrem no Excel.</p>
        <Field label="Mês">
          <Input type="month" value={mes} max={hoje().slice(0, 7)} onChange={(e) => setMes(e.target.value)} />
        </Field>
        <Button className="h-12" disabled={busy !== null} onClick={contador}>
          {busy === 'contador' ? 'Gerando…' : 'Baixar pacote do contador'}
        </Button>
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
