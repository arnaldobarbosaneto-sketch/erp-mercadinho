import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FileKey2, Wifi } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/lib/supabase';
import { chamar } from './avancado';
import { desktop } from './desktop';
import { dataBR } from './format';
import { emitenteDaLoja, erroDoWindows, fiscal, type EstadoFiscal } from './fiscal';
import { useLoja } from './loja';
import { Field, Submit } from './shared';

const selectCls = 'h-10 w-full rounded-md border bg-background px-3 text-sm';
export const estadoFiscalQuery = { queryKey: ['fiscal', 'estado'], queryFn: () => fiscal!.estado(), enabled: !!fiscal };

// Ajustes → Nota fiscal: dados da loja para a SEFAZ, certificado A1 e ambiente (teste ou valendo)
export function AjustesNotaFiscal() {
  if (!desktop)
    return (
      <section className="metric-card mb-4 grid max-w-xl gap-2">
        <h2 className="font-semibold">Nota fiscal (NFC-e)</h2>
        <p className="text-sm text-muted-foreground">A nota fiscal sai pelo programa para Windows, que guarda o certificado digital no computador do caixa.</p>
      </section>
    );
  if (!fiscal)
    return (
      <section className="metric-card mb-4 grid max-w-xl gap-2">
        <h2 className="font-semibold">Nota fiscal (NFC-e)</h2>
        <p className="text-sm text-muted-foreground">Feche e abra o programa para ele se atualizar (versão 1.2 ou mais nova).</p>
      </section>
    );
  return <Configurar />;
}

function Configurar() {
  const estado = useQuery(estadoFiscalQuery);
  if (estado.isPending) return null;
  return <Formulario est={estado.data ?? null} />;
}

function Formulario({ est }: { est: EstadoFiscal | null }) {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const [f, setF] = useState(() => ({
    cnpj: loja.cnpj ?? '',
    ie: loja.ie ?? '',
    razao_social: loja.razao_social ?? '',
    logradouro: loja.logradouro ?? '',
    numero_endereco: loja.numero_endereco ?? '',
    bairro: loja.bairro ?? '',
    municipio: loja.municipio ?? '',
    cod_municipio: loja.cod_municipio ?? '',
    uf: loja.uf ?? 'RN',
    cep: loja.cep ?? '',
    fone: loja.fone ?? '',
    crt: String(loja.crt ?? 1),
  }));
  const cfg = est?.config;
  const [ambiente, setAmbiente] = useState<1 | 2>(cfg?.ambiente ?? 2);
  const [serie, setSerie] = useState(String(cfg?.serie ?? 1));
  const [senha, setSenha] = useState('');
  const [busy, setBusy] = useState(false);
  const campo = (k: keyof typeof f, label: string, extra: Partial<React.ComponentProps<typeof Input>> = {}) => (
    <Field label={label}>
      <Input value={f[k]} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} {...extra} />
    </Field>
  );
  const atualizar = () => qc.invalidateQueries({ queryKey: ['fiscal'] });
  const so = (s: string) => s.replace(/\D/g, '') || null;

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (ambiente === 1 && !confirm('Valendo (produção): as notas passam a ter valor fiscal. A loja já está credenciada na SEFAZ-RN para NFC-e?')) return;
    setBusy(true);
    try {
      const dados = {
        cnpj: so(f.cnpj),
        ie: so(f.ie),
        razao_social: f.razao_social.trim() || null,
        logradouro: f.logradouro.trim() || null,
        numero_endereco: f.numero_endereco.trim() || null,
        bairro: f.bairro.trim() || null,
        municipio: f.municipio.trim() || null,
        cod_municipio: so(f.cod_municipio),
        uf: f.uf.trim().toUpperCase() || 'RN',
        cep: so(f.cep),
        fone: f.fone.trim() || null,
        crt: Number(f.crt),
      };
      const { data: salva, error } = await supabase.from('lojas').update(dados).eq('id', loja.id).select().single();
      if (error) throw new Error(/check constraint/.test(error.message) ? 'Confira CNPJ (14 números), IE, CEP (8) e código IBGE (7)' : error.message);
      const { emitente, falta } = emitenteDaLoja(salva);
      if (falta.length) throw new Error(`Falta preencher: ${falta.join(', ')}`);
      const s = Math.max(1, Math.min(999, Number(serie) || 1));
      const ultimoNumero = await chamar<number>('ultimo_numero_nfce', { p_loja_id: loja.id, p_serie: s, p_ambiente: ambiente });
      await fiscal!.configurar({ loja_id: loja.id, ambiente, serie: s, emitente, ultimoNumero });
      await qc.invalidateQueries({ queryKey: ['erp', 'lojas'] });
      await atualizar();
      toast.success('Nota fiscal configurada neste computador');
    } catch (e) {
      toast.error(erroDoWindows(e));
    } finally {
      setBusy(false);
    }
  }

  async function certificado() {
    try {
      const c = await fiscal!.escolherCertificado(senha);
      if (!c) return;
      setSenha('');
      await atualizar();
      toast.success(`Certificado de ${c.nome} guardado neste computador`);
    } catch (e) {
      toast.error(/senha|mac|pkcs12/i.test(erroDoWindows(e)) ? 'Senha do certificado errada (ou o arquivo não é um certificado A1)' : erroDoWindows(e));
    }
  }

  async function testar() {
    try {
      const r = await fiscal!.status();
      if (r.cStat === 107) toast.success(`SEFAZ respondeu: ${r.motivo}`);
      else toast.warning(`SEFAZ: ${r.cStat} - ${r.motivo}`);
    } catch (e) {
      toast.error(erroDoWindows(e));
    }
  }

  const cert = est?.certificado;
  const venceLogo = cert && new Date(cert.validoAte).getTime() - Date.now() < 30 * 864e5;

  return (
    <section className="metric-card mb-4 grid max-w-xl gap-4">
      <div>
        <h2 className="font-semibold">Nota fiscal (NFC-e)</h2>
        <p className="text-xs text-muted-foreground">
          {est?.pronto
            ? `Pronta: ${est.config?.ambiente === 1 ? 'valendo (produção)' : 'teste (homologação)'}, série ${est.config?.serie}, última nota nº ${est.ultimoNumero}`
            : 'Preencha os dados, escolha o certificado e salve.'}
          {!!est?.pendentes && ` · ${est.pendentes} nota(s) esperando internet`}
        </p>
      </div>

      <div className="grid gap-2 rounded-lg border p-3">
        <p className="flex items-center gap-2 text-sm font-medium">
          <FileKey2 className="size-4" />
          Certificado digital A1 (arquivo .pfx)
        </p>
        {cert ? (
          <p className={`text-sm ${venceLogo ? 'text-destructive' : 'text-muted-foreground'}`}>
            {cert.nome} · CNPJ {cert.cnpj} · vale até {dataBR(cert.validoAte.slice(0, 10))}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">Fica só neste computador, protegido pelo Windows. Não vai para a internet.</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Input type="password" className="max-w-48" placeholder="Senha do certificado" value={senha} onChange={(e) => setSenha(e.target.value)} aria-label="Senha do certificado" />
          <Button type="button" variant="outline" onClick={certificado}>
            {cert ? 'Trocar certificado' : 'Escolher certificado'}
          </Button>
        </div>
      </div>

      <form className="grid gap-3" onSubmit={salvar}>
        <div className="grid gap-3 sm:grid-cols-2">
          {campo('cnpj', 'CNPJ', { inputMode: 'numeric' })}
          {campo('ie', 'Inscrição estadual', { inputMode: 'numeric' })}
        </div>
        {campo('razao_social', 'Razão social (como no CNPJ)')}
        <div className="grid gap-3 sm:grid-cols-[1fr_6rem]">
          {campo('logradouro', 'Rua')}
          {campo('numero_endereco', 'Número')}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {campo('bairro', 'Bairro')}
          {campo('cep', 'CEP', { inputMode: 'numeric' })}
          {campo('municipio', 'Cidade')}
          {campo('cod_municipio', 'Código IBGE da cidade', { inputMode: 'numeric', placeholder: 'Natal: 2408102' })}
          {campo('uf', 'Estado (UF)', { maxLength: 2 })}
          {campo('fone', 'Telefone')}
        </div>
        <Field label="Regime">
          <select className={selectCls} value={f.crt} onChange={(e) => setF((x) => ({ ...x, crt: e.target.value }))}>
            <option value="1">Simples Nacional</option>
            <option value="4">MEI</option>
          </select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Ambiente">
            <select className={selectCls} value={ambiente} onChange={(e) => setAmbiente(Number(e.target.value) as 1 | 2)}>
              <option value={2}>Teste (homologação, sem valor)</option>
              <option value={1}>Valendo (produção)</option>
            </select>
          </Field>
          <Field label="Série">
            <Input inputMode="numeric" value={serie} onChange={(e) => setSerie(e.target.value)} />
          </Field>
        </div>
        <p className="text-xs text-muted-foreground">Cada computador que emite precisa de uma série diferente (caixa 1 = série 1, caixa 2 = série 2).</p>
        <div className="flex flex-wrap gap-2">
          <Submit busy={busy}>Salvar</Submit>
          {est?.pronto && (
            <Button type="button" variant="outline" onClick={testar}>
              <Wifi />
              Testar SEFAZ
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
