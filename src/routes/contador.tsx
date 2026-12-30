import { Fragment, useState } from 'react';
import { CircleCheck, Download, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { contadorXmls, type NotaContador, type PaginaContador } from '@/features/erp/api';
import { baixar, csv, zip } from '@/features/erp/arquivos';
import { xmlsDasInutilizacoes, xmlsDasNotas } from '@/features/erp/fiscal';
import { dinheiro, hoje, mesAnterior } from '@/features/erp/format';
import { PRODUTO } from '@/features/erp/marca';
import { Field } from '@/features/erp/shared';

// página sem login: o contador digita o CNPJ da loja, a senha que a loja gerou e o mês

/** Junta todas as páginas da consulta (200 notas por vez). */
async function buscarTudo(cnpj: string, senha: string, mes: string) {
  const primeira = await contadorXmls(cnpj, senha, mes);
  if (primeira.erro) return primeira;
  const notas: NotaContador[] = [...primeira.notas];
  for (let p = primeira; p.mais; ) {
    p = await contadorXmls(cnpj, senha, mes, notas[notas.length - 1].chave);
    if (p.erro) return p;
    notas.push(...p.notas);
  }
  return { ...primeira, notas, mais: false };
}

export function pacoteDoContador(r: PaginaContador) {
  const inut = r.inutilizacoes ?? [];
  const canceladas = r.notas.filter((n) => n.status === 'cancelada').length;
  const avisos = [
    r.esperando ? `${r.esperando} nota(s) emitida(s) sem internet ainda esperando a SEFAZ: não estão aqui. Baixe de novo depois.` : '',
    r.notas.some((n) => n.status === 'cancelada' && !n.evento_xml) || inut.some((i) => !i.xml)
      ? 'Há cancelamento ou inutilização feitos antes da atualização do sistema: o XML desse evento a loja manda à parte.'
      : '',
  ].filter(Boolean);
  return [
    {
      nome: 'LEIA-ME.txt',
      conteudo: [
        `${r.loja} · CNPJ ${r.cnpj} · ${r.mes}`,
        `${r.notas.length} NFC-e de produção (${canceladas} cancelada(s)) e ${inut.length} inutilização(ões).`,
        'Pasta notas: XML de cada nota e, se cancelada, o do cancelamento. Pasta inutilizacoes: XML de cada inutilização.',
        'Planilhas separadas por ponto e vírgula (abrem no Excel). Datas em horário de Brasília.',
        ...avisos,
      ].join('\r\n'),
    },
    { nome: 'notas.csv', conteudo: r.notas.length ? csv(r.notas.map(({ xml, evento_xml, ...n }) => n)) : '﻿(sem notas no mês)' }, // eslint-disable-line @typescript-eslint/no-unused-vars
    { nome: 'inutilizacoes.csv', conteudo: inut.length ? csv(inut.map(({ xml, ...i }) => i)) : '﻿(sem inutilizações no mês)' }, // eslint-disable-line @typescript-eslint/no-unused-vars
    ...xmlsDasNotas(r.notas),
    ...xmlsDasInutilizacoes(inut),
  ];
}

// o mesmo menu das páginas do site (site/gerar.ts), que são HTML puro
const site = import.meta.env.BASE_URL;
const menu = [
  ['inicio.html', 'Início'],
  ['recursos.html', 'Recursos'],
  ['ramos/mercadinho.html', 'Ramos'],
  ['planos.html', 'Planos'],
  ['#/contador', 'Contador'],
  ['perguntas.html', 'Perguntas'],
] as const;
type Feito = { loja: string; mes: string; esperando: number | null; linhas: [string, string][] };

export function AreaContador() {
  const [cnpj, setCnpj] = useState('');
  const [senha, setSenha] = useState('');
  const [mes, setMes] = useState(mesAnterior);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [feito, setFeito] = useState<Feito | null>(null);

  async function baixarXmls(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErro('');
    setFeito(null);
    try {
      const r = await buscarTudo(cnpj, senha, mes);
      if (r.erro) return setErro(r.erro);
      const digitos = cnpj.replace(/\D/g, '');
      baixar(`xml-${digitos}-${mes}.zip`, zip(pacoteDoContador(r)));
      const validas = r.notas.filter((n) => n.status !== 'cancelada');
      setFeito({
        loja: r.loja,
        mes,
        esperando: r.esperando,
        linhas: [
          ['Notas válidas', String(validas.length)],
          ['Total das notas válidas', dinheiro(validas.reduce((s, n) => s + Number(n.total), 0))],
          ['Canceladas', String(r.notas.length - validas.length)],
          ['Inutilizações', String(r.inutilizacoes?.length ?? 0)],
        ],
      });
    } catch {
      setErro('Não deu para buscar agora. Confira a internet e tente de novo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex min-h-[68px] max-w-5xl flex-wrap items-center gap-x-7 px-5 pt-2 md:flex-nowrap md:pt-0">
          <a href={`${site}inicio.html`} aria-label={`${PRODUTO}: início`}>
            <img src={`${site}marca/ecila-sistemas.png`} alt={PRODUTO} width={150} height={45} />
          </a>
          <nav aria-label="Site" className="order-3 flex flex-1 basis-full gap-[17px] overflow-x-auto text-[15px] font-medium md:order-none md:basis-auto md:gap-[22px]">
            {menu.map(([href, nome]) => (
              <a key={href} href={`${site}${href}`} aria-current={href === '#/contador' ? 'page' : undefined} className="border-b-2 border-transparent py-2.5 whitespace-nowrap aria-[current=page]:border-primary md:py-1.5">
                {nome}
              </a>
            ))}
          </nav>
          <a href="#/auth" className="ml-auto py-2.5 text-[15px] font-semibold">
            Entrar na loja
          </a>
        </div>
      </header>
      <main className="mx-auto grid max-w-5xl items-start gap-8 px-5 py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:grid-rows-[auto_1fr] md:gap-x-12 md:py-14">
        <div>
          <h1 className="text-3xl leading-tight font-bold md:text-4xl">Área do contador</h1>
          <p className="mt-3 text-lg text-muted-foreground">Baixe os XMLs das notas fiscais do seu cliente quando precisar, sem pedir para a loja mandar.</p>
        </div>
        <form className="metric-card grid gap-4 !p-5 md:row-span-2" onSubmit={baixarXmls}>
          <h2 className="text-lg font-semibold">Baixar as notas do mês</h2>
          <Field label="CNPJ da loja">
            <Input inputMode="numeric" autoComplete="username" value={cnpj} onChange={(e) => setCnpj(e.target.value)} placeholder="00.000.000/0000-00" required />
          </Field>
          <Field label="Senha do contador">
            <Input autoComplete="current-password" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="XXXX-XXXX-XXXX" required />
          </Field>
          <Field label="Mês">
            <Input type="month" value={mes} max={hoje().slice(0, 7)} onChange={(e) => setMes(e.target.value)} required />
          </Field>
          {erro && (
            <p role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          )}
          <Button className="h-12" type="submit" disabled={busy}>
            {busy ? <LoaderCircle className="animate-spin" /> : <Download />}
            {busy ? 'Buscando as notas…' : 'Baixar XMLs do mês'}
          </Button>
          {feito && (
            <div role="status" className="grid gap-3 border-t pt-4 text-sm">
              <p className="flex items-start gap-2 font-medium">
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" />
                <span>
                  {feito.loja}, {feito.mes.slice(5)}/{feito.mes.slice(0, 4)}: arquivo baixado
                </span>
              </p>
              <dl className="grid grid-cols-[1fr_auto] gap-y-1.5">
                {feito.linhas.map(([nome, valor]) => (
                  <Fragment key={nome}>
                    <dt className="text-muted-foreground">{nome}</dt>
                    <dd className="text-right font-medium">{valor}</dd>
                  </Fragment>
                ))}
              </dl>
              {!!feito.esperando && <p className="rounded-md bg-warning-soft p-3">{feito.esperando} nota(s) emitida(s) sem internet ainda não chegaram à SEFAZ e não estão no arquivo. Baixe de novo depois.</p>}
            </div>
          )}
        </form>
        <div className="grid gap-7">
          <section>
            <h2 className="text-lg font-semibold">Como conseguir a senha</h2>
            <p className="mt-2 text-muted-foreground">
              Peça à loja. Ela gera no sistema, em <b className="font-medium text-foreground">Exportar e backup, Acesso do contador</b>, e manda para você pelo WhatsApp. Cada CNPJ tem a sua senha, e o navegador pode guardar a de cada cliente.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold">O que vem no arquivo</h2>
            <ul className="mt-2 grid list-disc gap-1.5 pl-5 text-muted-foreground">
              <li>XML de cada NFC-e do mês</li>
              <li>XML dos cancelamentos e das inutilizações</li>
              <li>Planilhas com a lista das notas e das inutilizações</li>
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
}
