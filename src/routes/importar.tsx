import { createRoute } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { FileCode2, FileUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { importar } from '@/features/erp/api';
import { rodar } from '@/features/erp/acoes';
import { useLoja } from '@/features/erp/loja';
import { colunas, exemplosPlanilha, lerPlanilha, type Tipo } from '@/features/erp/planilha';
import { baixar } from '@/features/erp/arquivos';
import { produtosDosXmls } from '@/features/erp/xml-produtos';
import { PageHeading } from '@/features/erp/shared';
import { appRoute } from './root';

export const importarRoute = createRoute({ getParentRoute: () => appRoute, path: 'importar', component: Importar });

const exemplos: Record<Tipo, string> = {
  produtos: 'nome | código de barras | categoria | unidade (UN ou KG) | preço | custo | estoque | ncm (opcional)',
  clientes: 'nome | telefone | limite | saldo (quanto já deve)',
  fornecedores: 'nome | CNPJ | telefone | contato',
  contas: 'tipo (pagar ou receber) | descrição | valor | vencimento | categoria | fornecedor | pago em',
  estoque: 'código de barras (ou nome) | estoque',
  custos: 'código de barras (ou nome) | custo | preço de venda (opcional)',
  fiscais: 'código de barras (ou nome) | ncm | cest (opcional) | csosn (opcional)',
  vendas_antigas: 'data | total | vendas (quantas)',
};
const nomesTipos: Record<Tipo, string> = {
  produtos: 'Produtos',
  clientes: 'Clientes',
  fornecedores: 'Fornecedores',
  contas: 'Contas a pagar/receber',
  estoque: 'Estoque (contagem)',
  custos: 'Custos do fornecedor',
  fiscais: 'Dados fiscais (NCM)',
  vendas_antigas: 'Vendas antigas',
};
const explicacao: Record<Tipo, string> = {
  produtos: 'Código de barras que já existe atualiza o produto. As colunas ncm, cest e csosn (ICMS) são opcionais e servem para a nota fiscal.',
  clientes: 'Cliente com o mesmo nome é atualizado. O saldo só entra para cliente novo, para não lançar a dívida duas vezes.',
  fornecedores: 'Fornecedor com o mesmo nome ou CNPJ é completado com o que vier.',
  contas: 'Datas como 31/12/2026. Com "pago em" preenchido, a conta já entra paga. O fornecedor precisa estar cadastrado com o mesmo nome.',
  estoque: 'A quantidade vira o estoque da loja (como um inventário) e fica registrada como ajuste.',
  fiscais: 'Completa NCM, CEST e ICMS (CSOSN: 102 normal, 500 substituição tributária) dos produtos que já existem, pelo código de barras ou nome. Coluna em branco não apaga o que já está cadastrado. Se o Excel tirar o zero da frente do NCM, o sistema põe de volta.',
  custos: 'Atualiza o custo (e o preço, se vier) dos produtos que já existem, pelo código de barras ou nome. Use a tabela que o fornecedor manda.',
  vendas_antigas: 'Total vendido por dia antes de usar o sistema (do Viggo ou de outro). Entra nos gráficos de 12 meses, previsões e sazonalidade. Várias linhas do mesmo dia somam.',
};

// CSV salvo pelo Excel no Windows costuma vir em Windows-1252, não em UTF-8
async function lerArquivo(arquivo: File) {
  const bytes = await arquivo.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function Importar() {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const [tipo, setTipo] = useState<Tipo>('produtos');
  const [texto, setTexto] = useState('');
  const [busy, setBusy] = useState(false);
  const [lendo, setLendo] = useState(false);
  const leitura = texto.trim() ? lerPlanilha(texto, tipo) : null;
  const campos = Object.keys(colunas[tipo]);

  // cadastro de qualquer sistema antigo, pelos XMLs das notas de venda (preço) e de compra (custo)
  async function lerXmls(arquivos: File[]) {
    if (!arquivos.length) return;
    setLendo(true);
    try {
      const textos: string[] = [];
      for (const f of arquivos) textos.push(await f.text());
      const r = produtosDosXmls(textos, loja.cnpj ?? null);
      if (!r.produtos) return void toast.error(`Nenhum produto vendido encontrado em ${arquivos.length} arquivo(s). Escolha os XMLs das notas de venda (NFC-e).`);
      setTexto(r.texto);
      toast.success(`${r.produtos} produto(s) de ${r.notas} nota(s), ${r.comCusto} com custo das notas de compra. Confira abaixo e importe.`);
    } finally {
      setLendo(false);
    }
  }

  async function enviar() {
    if (!leitura || leitura.erros.length || !leitura.linhas.length || busy) return;
    setBusy(true);
    const r = await rodar(() => importar({ data: { tipo, lojaId: loja.id, linhas: leitura.linhas } }));
    setBusy(false);
    if (!r.ok) return;
    const { criados, atualizados } = r.data as { criados: number; atualizados: number };
    toast.success(`${nomesTipos[tipo]}: ${criados} novo(s), ${atualizados} atualizado(s)`);
    setTexto('');
    await qc.invalidateQueries({ queryKey: ['erp'] });
  }

  return (
    <>
      <PageHeading title="Importar planilha" description="Traga produtos, clientes, fornecedores, contas, estoque, custos, dados fiscais (NCM) e vendas antigas de uma planilha (Excel, Google Planilhas ou o relatório exportado do sistema antigo)." />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {(Object.keys(nomesTipos) as Tipo[]).map((t) => (
          <Button key={t} className="shrink-0" variant={tipo === t ? 'default' : 'outline'} onClick={() => setTipo(t)}>
            {nomesTipos[t]}
          </Button>
        ))}
      </div>
      <div className="metric-card mb-4 grid gap-2 text-sm">
        <p>
          A primeira linha precisa ter o nome das colunas, nesta ordem ou em outra: <strong>{exemplos[tipo]}</strong>.
        </p>
        <p className="text-muted-foreground">
          {tipo === 'produtos' ? `Produto com código de barras que já existe é atualizado. O estoque informado vira o estoque de ${loja.nome}.` : explicacao[tipo]}
        </p>
        <button type="button" className="justify-self-start text-primary underline" onClick={() => baixar(`modelo-${tipo}.csv`, `\ufeff${exemplosPlanilha[tipo]}\r\n`)}>
          Baixar planilha modelo
        </button>
        <p className="text-muted-foreground">Selecione as células no Excel, copie e cole abaixo. Ou salve como CSV e escolha o arquivo.</p>
      </div>
      <Textarea
        aria-label="Planilha colada"
        className="min-h-40 font-mono text-xs"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder={tipo === 'produtos' ? 'nome\tpreço\testoque\nArroz 1kg\t6,49\t24' : 'nome\ttelefone\tsaldo\nDona Maria\t84 99999-0000\t127,40'}
      />
      <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-primary">
        <FileUp className="size-4" />
        Escolher arquivo CSV
        <input
          type="file"
          accept=".csv,.txt,text/csv"
          className="sr-only"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            if (/\.xlsx?$/i.test(f.name)) return void toast.error('No Excel, use "Salvar como" CSV, ou copie as células e cole aqui');
            setTexto(await lerArquivo(f));
          }}
        />
      </label>
      {tipo === 'produtos' && (
        <div className="mt-3 grid gap-1">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-primary">
            <FileCode2 className="size-4" />
            {lendo ? 'Lendo as notas…' : 'Ler os XMLs das notas fiscais (sistema antigo)'}
            <input
              type="file"
              accept=".xml,text/xml,application/xml"
              multiple
              className="sr-only"
              disabled={lendo}
              onChange={async (e) => {
                const fs = [...(e.target.files ?? [])];
                e.target.value = '';
                await lerXmls(fs);
              }}
            />
          </label>
          <p className="text-xs text-muted-foreground">
            Selecione vários XMLs de uma vez (Ctrl+A na pasta). Das notas de venda vêm nome, código de barras, preço, NCM e CEST; das notas de compra dos fornecedores, o custo. Arquivo .zip: abra antes e escolha os XMLs de dentro.
          </p>
        </div>
      )}

      {leitura && (
        <section className="section-band">
          <p className="text-sm">
            {leitura.linhas.length} linha(s). Colunas reconhecidas: {leitura.reconhecidas.length ? leitura.reconhecidas.join(', ') : 'nenhuma'}.
          </p>
          {leitura.erros.map((e) => (
            <p key={e} className="text-sm text-destructive">
              {e}
            </p>
          ))}
          {leitura.linhas.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    {campos.map((c) => (
                      <th key={c} className="border-b p-1 font-medium">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {leitura.linhas.slice(0, 5).map((l) => (
                    <tr key={l.linha}>
                      {campos.map((c) => (
                        <td key={c} className="border-b p-1">
                          {String(l[c] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {leitura.linhas.length > 5 && <p className="mt-1 text-xs text-muted-foreground">… e mais {leitura.linhas.length - 5}</p>}
            </div>
          )}
          <Button className="mt-4 h-12" disabled={busy || leitura.erros.length > 0 || leitura.linhas.length === 0} onClick={enviar}>
            Importar {leitura.linhas.length} linha(s)
          </Button>
        </section>
      )}
    </>
  );
}
