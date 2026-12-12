import { createRoute } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { FileUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { importar } from '@/features/erp/api';
import { rodar } from '@/features/erp/acoes';
import { useLoja } from '@/features/erp/loja';
import { colunas, lerPlanilha, type Tipo } from '@/features/erp/planilha';
import { PageHeading } from '@/features/erp/shared';
import { appRoute } from './root';

export const importarRoute = createRoute({ getParentRoute: () => appRoute, path: 'importar', component: Importar });

const exemplos: Record<Tipo, string> = {
  produtos: 'nome | código de barras | categoria | unidade (UN ou KG) | preço | custo | estoque',
  clientes: 'nome | telefone | limite | saldo (quanto já deve)',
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
  const leitura = texto.trim() ? lerPlanilha(texto, tipo) : null;
  const campos = Object.keys(colunas[tipo]);

  async function enviar() {
    if (!leitura || leitura.erros.length || !leitura.linhas.length || busy) return;
    setBusy(true);
    const r = await rodar(() => importar({ data: { tipo, lojaId: loja.id, linhas: leitura.linhas } }));
    setBusy(false);
    if (!r.ok) return;
    const { criados, atualizados } = r.data as { criados: number; atualizados: number };
    toast.success(`${criados} ${tipo} novos, ${atualizados} atualizados`);
    setTexto('');
    await qc.invalidateQueries({ queryKey: ['erp'] });
  }

  return (
    <>
      <PageHeading title="Importar planilha" description="Traga seus produtos e clientes de uma planilha do Excel ou do Google Planilhas." />
      <div className="mb-4 flex gap-2">
        {(['produtos', 'clientes'] as const).map((t) => (
          <Button key={t} variant={tipo === t ? 'default' : 'outline'} onClick={() => setTipo(t)}>
            {t === 'produtos' ? 'Produtos' : 'Clientes'}
          </Button>
        ))}
      </div>
      <div className="metric-card mb-4 grid gap-2 text-sm">
        <p>
          A primeira linha precisa ter o nome das colunas, nesta ordem ou em outra: <strong>{exemplos[tipo]}</strong>.
        </p>
        <p className="text-muted-foreground">
          {tipo === 'produtos'
            ? `Produto com código de barras que já existe é atualizado. O estoque informado vira o estoque de ${loja.nome}.`
            : 'Cliente com o mesmo nome é atualizado. O saldo só entra para cliente novo, para não lançar a dívida duas vezes.'}
        </p>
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
            Importar {leitura.linhas.length} {tipo}
          </Button>
        </section>
      )}
    </>
  );
}
