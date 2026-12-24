import { createRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Archive, Briefcase, Copy, Download, KeyRound, MessageCircle, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { contadorDesligar, contadorSenhaNova, contadorSituacao, getDre, getTabela, tabelasBackup } from '@/features/erp/api';
import { rodar } from '@/features/erp/acoes';
import { useLoja } from '@/features/erp/loja';
import { SITE_URL } from '@/features/erp/marca';
import { linkWhatsApp } from '@/features/erp/whatsapp';
import { baixar, csv, zip } from '@/features/erp/arquivos';
import { dataHora, hoje, mesAnterior } from '@/features/erp/format';
import { notasParaContador, xmlsDasInutilizacoes } from '@/features/erp/fiscal';
import { Field, PageHeading } from '@/features/erp/shared';
import { appRoute } from './root';

export const exportarRoute = createRoute({ getParentRoute: () => appRoute, path: 'exportar', component: Exportar });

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
      const inutSemXml = inutilizacoes.filter((i) => !i.xml).length;
      const noWindows = nf.cancelamentosSemXml + inutSemXml > 0
        ? `\r\nCancelamentos (${nf.cancelamentosSemXml}) e inutilizações (${inutSemXml}) feitos antes da atualização: o XML do evento fica no programa do Windows, em Notas fiscais > Exportar XMLs do mês.\r\n`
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
          { nome: 'inutilizacoes.csv', conteudo: tabela(inutilizacoes.map(({ xml, ...i }) => i)) }, // eslint-disable-line @typescript-eslint/no-unused-vars
          ...nf.arquivos,
          ...xmlsDasInutilizacoes(inutilizacoes),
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
      <AcessoContador />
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

const cnpjBonito = (c: string) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');

// o contador baixa sozinho os XMLs do mês na Área do contador, com o CNPJ da loja e esta senha
function AcessoContador() {
  const { loja } = useLoja();
  const qc = useQueryClient();
  const chave = ['erp', 'contador', loja.id];
  const situacao = useQuery({ queryKey: chave, queryFn: () => contadorSituacao(loja.id), retry: false });
  const [senha, setSenha] = useState<string | null>(null);
  const endereco = `${SITE_URL}#/contador`;
  const s = situacao.data;
  if (situacao.isError) return null; // banco ainda sem a migração 022
  const texto = s?.cnpj && senha ? `Área do contador da ${loja.nome}: ${endereco}\nCNPJ: ${cnpjBonito(s.cnpj)}\nSenha: ${senha}` : '';

  async function gerar() {
    if (s?.ligado && !confirm('A senha atual para de funcionar. Gerar outra?')) return;
    try {
      setSenha(await contadorSenhaNova(loja.id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não deu para gerar a senha');
    }
    await qc.invalidateQueries({ queryKey: chave });
  }
  async function desligar() {
    if (!confirm('O contador não vai mais conseguir baixar os XMLs. Desligar?')) return;
    await rodar(() => contadorDesligar(loja.id));
    setSenha(null);
    await qc.invalidateQueries({ queryKey: chave });
  }

  return (
    <section className="metric-card mb-6 grid max-w-xl gap-4">
      <h2 className="flex items-center gap-2 font-semibold">
        <KeyRound className="size-5" /> Acesso do contador
      </h2>
      <p className="text-sm text-muted-foreground">
        O contador entra na Área do contador com o CNPJ desta loja e uma senha, escolhe o mês e baixa os XMLs das notas fiscais sozinho, sem você precisar mandar.
      </p>
      {!s ? null : !s.cnpj ? (
        <p className="text-sm">Primeiro cadastre o CNPJ da loja no programa do Windows, em Ajustes → Nota fiscal.</p>
      ) : (
        <>
          <p className="text-sm">
            {s.ligado ? (
              <>
                Ligado para o CNPJ <b>{cnpjBonito(s.cnpj)}</b>. {s.ultimo_uso ? `O contador baixou pela última vez em ${dataHora(s.ultimo_uso)}.` : 'O contador ainda não entrou.'}
              </>
            ) : (
              <>Desligado. Gere a senha e mande para o contador.</>
            )}
          </p>
          {senha && (
            <div className="grid gap-3 rounded-lg border p-3">
              <p className="text-sm">Anote ou mande agora: a senha aparece só desta vez.</p>
              <p className="font-mono text-xl tracking-wider">{senha}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Button asChild className="h-11">
                  <a href={linkWhatsApp(null, texto)} target="_blank" rel="noreferrer">
                    <MessageCircle />
                    Mandar pelo WhatsApp
                  </a>
                </Button>
                <Button className="h-11" variant="outline" onClick={() => navigator.clipboard.writeText(texto).then(() => toast.success('Copiado'), () => toast.error('Não deu para copiar'))}>
                  <Copy />
                  Copiar
                </Button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button className="h-11" variant={senha ? 'outline' : 'default'} onClick={gerar}>
              {s.ligado ? 'Trocar a senha' : 'Gerar senha do contador'}
            </Button>
            {s.ligado && (
              <Button className="h-11" variant="ghost" onClick={desligar}>
                Desligar
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
