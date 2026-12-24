import { createRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { contadorXmls, type NotaContador, type PaginaContador } from '@/features/erp/api';
import { baixar, csv, zip } from '@/features/erp/arquivos';
import { xmlsDasInutilizacoes, xmlsDasNotas } from '@/features/erp/fiscal';
import { dinheiro, hoje, mesAnterior } from '@/features/erp/format';
import { PRODUTO, SIMBOLO } from '@/features/erp/marca';
import { Field } from '@/features/erp/shared';
import { rootRoute } from './root';

// página sem login: o contador digita o CNPJ da loja, a senha que a loja gerou e o mês
export const contadorRoute = createRoute({ getParentRoute: () => rootRoute, path: 'contador', component: AreaContador });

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

function AreaContador() {
  const [cnpj, setCnpj] = useState('');
  const [senha, setSenha] = useState('');
  const [mes, setMes] = useState(mesAnterior);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [feito, setFeito] = useState('');

  async function baixarXmls(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErro('');
    setFeito('');
    try {
      const r = await buscarTudo(cnpj, senha, mes);
      if (r.erro) return setErro(r.erro);
      const digitos = cnpj.replace(/\D/g, '');
      baixar(`xml-${digitos}-${mes}.zip`, zip(pacoteDoContador(r)));
      const total = r.notas.filter((n) => n.status !== 'cancelada').reduce((s, n) => s + Number(n.total), 0);
      setFeito(`${r.loja}: ${r.notas.length} nota(s) no mês, ${dinheiro(total)} em notas válidas. O arquivo foi baixado.`);
    } catch {
      setErro('Não deu para buscar agora. Confira a internet e tente de novo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-6 px-5 py-10">
      <div className="flex items-center gap-3">
        <img src={SIMBOLO} alt="" className="h-9 w-auto" />
        <div>
          <h1 className="text-xl font-semibold">Área do contador</h1>
          <p className="text-sm text-muted-foreground">{PRODUTO}: XMLs das notas fiscais dos seus clientes</p>
        </div>
      </div>
      <form className="metric-card grid gap-4" onSubmit={baixarXmls}>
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
        {feito && (
          <p role="status" className="text-sm">
            {feito}
          </p>
        )}
        <Button className="h-12" type="submit" disabled={busy}>
          {busy ? <LoaderCircle className="animate-spin" /> : <Download />}
          {busy ? 'Buscando as notas…' : 'Baixar XMLs do mês'}
        </Button>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        A senha é gerada pela loja no sistema, em Exportar → Acesso do contador. Cada loja (CNPJ) tem a sua. O navegador pode guardar CNPJ e senha de cada cliente.
      </p>
    </main>
  );
}
