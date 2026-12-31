import { useState, type FormEvent } from 'react';
import { useAssinatura } from './assinatura';
import { confirmar } from './confirmar';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FileKey2, Wifi } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/lib/supabase';
import { chamar } from './avancado';
import { buscarCep, buscarCnpj, CampoBusca, ehCep, ehCnpj, type Endereco } from './consulta-cnpj';
import { desktop } from './desktop';
import { dataBR } from './format';
import { emitenteDaLoja, erroDoWindows, fiscal, type EstadoFiscal } from './fiscal';
import { useLoja } from './loja';
import { Field, Submit } from './shared';

const selectCls = 'h-10 w-full rounded-md border bg-background px-3 text-sm';
export const estadoFiscalQuery = { queryKey: ['fiscal', 'estado'], queryFn: () => fiscal!.estado(), enabled: !!fiscal };

// Ajustes → Nota fiscal: dados da loja para a SEFAZ, certificado A1 e ambiente (teste ou valendo)
export function AjustesNotaFiscal() {
  const { a } = useAssinatura();
  if (a?.nfce === false)
    return (
      <section className="metric-card mb-4 grid max-w-xl gap-2">
        <h2 className="font-semibold">Nota fiscal (NFC-e)</h2>
        <p className="text-sm text-muted-foreground">
          Seu plano é só o PDV. Para emitir nota fiscal, mude para o plano PDV + Nota fiscal em Ajustes → Assinatura, ao pagar a próxima mensalidade.
        </p>
      </section>
    );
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

  // troca o endereço pelo que veio; campo que veio vazio (CEP único de cidade pequena, por exemplo) fica como estava
  const trocar = ({ numero, ...e }: Endereco, mais: Partial<typeof f> = {}) =>
    setF((x) => ({ ...x, ...Object.fromEntries(Object.entries({ ...e, numero_endereco: numero, ...mais }).filter(([, v]) => v)) }));

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (ambiente === 1 && !(await confirmar('Valendo (produção): as notas passam a ter valor fiscal. A loja já está credenciada na SEFAZ-RN para NFC-e?', 'Ligar produção'))) return;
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

      {est?.config && <TributosEQrCode est={est} />}

      <form className="grid gap-3" onSubmit={salvar}>
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoBusca
            label="CNPJ"
            valor={f.cnpj}
            onChange={(cnpj) => setF((x) => ({ ...x, cnpj }))}
            pronto={ehCnpj}
            buscar={buscarCnpj}
            onAchou={({ razao, fantasia: _, fone, situacao, ...e }) => {
              trocar(e, { razao_social: razao, fone });
              if (situacao) toast.warning(`CNPJ com situação "${situacao}" na Receita`);
              else toast.success('Dados preenchidos. Confira, complete a inscrição estadual e salve.');
            }}
          />
          {campo('ie', 'Inscrição estadual', { inputMode: 'numeric' })}
        </div>
        {campo('razao_social', 'Razão social (como no CNPJ)')}
        <div className="grid gap-3 sm:grid-cols-[1fr_6rem]">
          {campo('logradouro', 'Rua')}
          {campo('numero_endereco', 'Número')}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {campo('bairro', 'Bairro')}
          <CampoBusca label="CEP" valor={f.cep} onChange={(cep) => setF((x) => ({ ...x, cep }))} pronto={ehCep} buscar={buscarCep} onAchou={(e) => trocar(e)} />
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

// Lei 12.741 (tabela do IBPT) e CSC do QR Code: ficam só neste computador
function TributosEQrCode({ est }: { est: EstadoFiscal }) {
  const qc = useQueryClient();
  const [cscId, setCscId] = useState(String(est.config?.csc?.id ?? 1));
  const [csc, setCsc] = useState('');
  const [contador, setContador] = useState(est.config?.autXml?.[0] ?? '');
  const antigo = !fiscal?.importarIbpt; // programa do Windows anterior à 1.2.4
  const recarregar = () => qc.invalidateQueries({ queryKey: estadoFiscalQuery.queryKey });

  async function importar(arquivo: File | undefined) {
    if (!arquivo) return;
    try {
      const r = await fiscal!.importarIbpt!(await arquivo.text());
      await recarregar();
      toast.success(`Tabela do IBPT ${r.ibpt?.versao ?? ''} importada: ${r.ibpt?.total ?? 0} produtos`);
    } catch (e) {
      toast.error(erroDoWindows(e));
    }
  }
  async function salvarCsc(apagar = false) {
    try {
      await fiscal!.configurar({ ...est.config!, csc: { id: Number(cscId) || 1, token: apagar ? '-' : csc.trim() } });
      setCsc('');
      await recarregar();
      toast.success(apagar ? 'CSC apagado: o QR Code volta para a versão 3' : 'CSC guardado: o QR Code das próximas notas sai na versão 2');
    } catch (e) {
      toast.error(erroDoWindows(e));
    }
  }

  async function salvarContador() {
    const d = contador.replace(/\D/g, '');
    if (d && d.length !== 14 && d.length !== 11) return void toast.error('Digite o CNPJ (14 números) ou CPF (11 números) do contador');
    try {
      await fiscal!.configurar({ ...est.config!, autXml: d ? [d] : [] });
      await recarregar();
      toast.success(d ? 'Pronto: o contador pode baixar as próximas notas na SEFAZ' : 'Contador removido das próximas notas');
    } catch (e) {
      toast.error(erroDoWindows(e));
    }
  }

  if (antigo)
    return <p className="rounded-lg border p-3 text-sm text-muted-foreground">Feche e abra o programa para atualizar e liberar os tributos no cupom e o QR Code com CSC.</p>;
  const t = est.ibpt;
  return (
    <>
      <div className="grid gap-2 rounded-lg border p-3">
        <p className="text-sm font-medium">Tributos no cupom (Lei 12.741, tabela do IBPT)</p>
        {t ? (
          <p className={`text-sm ${t.vencida ? 'text-destructive' : 'text-muted-foreground'}`}>
            Tabela {t.versao} com {t.total} produtos{t.vigenciaFim ? `, vale até ${t.vigenciaFim}` : ''}.
            {t.vencida ? ' Venceu: baixe a nova no site do IBPT.' : ''} Produto sem NCM ou fora da tabela sai sem o valor.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Baixe a tabela do seu estado (arquivo .csv) em deolhonoimposto.ibpt.org.br com o CNPJ da loja e escolha aqui. As notas passam a mostrar o valor aproximado dos impostos.
          </p>
        )}
        <label className="w-fit">
          <span className="sr-only">Arquivo da tabela do IBPT</span>
          <input type="file" accept=".csv,text/csv" className="text-sm" onChange={(e) => void importar(e.target.files?.[0])} />
        </label>
      </div>

      {Array.isArray(est.config?.autXml) && (
        <div className="grid gap-2 rounded-lg border p-3">
          <p className="text-sm font-medium">Contador</p>
          <p className="text-sm text-muted-foreground">
            O CNPJ do contador vai em cada nota, e ele pode baixar os XMLs direto na SEFAZ, sem você mandar o pacote todo mês.
          </p>
          <div className="flex flex-wrap gap-2">
            <Input className="max-w-64" inputMode="numeric" value={contador} onChange={(e) => setContador(e.target.value)} aria-label="CNPJ do contador" placeholder="CNPJ do contador" />
            <Button type="button" variant="outline" onClick={() => void salvarContador()}>
              Salvar contador
            </Button>
          </div>
        </div>
      )}

      <div className="grid gap-2 rounded-lg border p-3">
        <p className="text-sm font-medium">QR Code com CSC</p>
        <p className="text-sm text-muted-foreground">
          {est.csc
            ? 'CSC guardado neste computador: o QR Code sai na versão 2, a que o site da SEFAZ-RN abre.'
            : 'O CSC é o código de segurança da NFC-e da loja, gerado no portal da SEFAZ (o contador tem). Com ele, o QR Code sai na versão que o site da SEFAZ-RN abre.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <Input className="w-24" inputMode="numeric" value={cscId} onChange={(e) => setCscId(e.target.value)} aria-label="ID do CSC" placeholder="ID" />
          <Input className="max-w-64" type="password" autoComplete="off" value={csc} onChange={(e) => setCsc(e.target.value)} aria-label="Código CSC" placeholder={est.csc ? 'Trocar o código CSC' : 'Código CSC'} />
          <Button type="button" variant="outline" disabled={csc.trim().length < 16} onClick={() => void salvarCsc()}>
            Guardar CSC
          </Button>
          {est.csc && (
            <Button type="button" variant="ghost" onClick={() => void salvarCsc(true)}>
              Apagar
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
