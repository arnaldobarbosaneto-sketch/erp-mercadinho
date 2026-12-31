// Dados públicos de CNPJ e CEP (CNPJá, grátis e sem chave, até 5 consultas por segundo). Só preenche o formulário: quem salva é a pessoa.
import { useState } from 'react';
import { LoaderCircle, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from './shared';

export type Endereco = { logradouro: string; numero: string; bairro: string; municipio: string; cod_municipio: string; uf: string; cep: string };
export type Empresa = Endereco & { razao: string; fantasia: string; fone: string; situacao: string | null };

// desde julho de 2026 o CNPJ pode ter letras nas 12 primeiras posições
const limpar = (s: string) => s.replace(/[^0-9a-z]/gi, '').toUpperCase();
export const ehCnpj = (s: string) => /^[0-9A-Z]{12}\d{2}$/.test(limpar(s));
export const ehCep = (s: string) => /^\d{8}$/.test(limpar(s));

/** "+558433330000" → "(84) 3333-0000" */
export const foneBR = (n: string) => n.replace(/^\+55(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');

type Local = Partial<Record<'street' | 'number' | 'district' | 'city' | 'municipality' | 'state' | 'postalCode' | 'code', string | null>>;
export const lerEndereco = (a: Local = {}): Endereco => ({
  logradouro: a.street ?? '',
  numero: a.number ?? '',
  bairro: a.district ?? '',
  municipio: a.city ?? '',
  cod_municipio: a.municipality ?? '',
  uf: a.state ?? '',
  cep: a.postalCode ?? a.code ?? '',
});

type RespostaCnpj = { tradeName?: string | null; status?: { code: string; label: string }; company?: { legalName?: string }; address?: Local; phones?: { number: string }[] };
export const lerEmpresa = (r: RespostaCnpj): Empresa => ({
  ...lerEndereco(r.address),
  razao: r.company?.legalName ?? '',
  fantasia: r.tradeName ?? '',
  fone: foneBR(r.phones?.[0]?.number ?? ''),
  situacao: r.status && r.status.code !== 'ACTIVE' ? r.status.label : null,
});

async function pedir<T>(caminho: string, naoAchou: string): Promise<T> {
  const r = await fetch(`https://api.cnpja.com/v2/${caminho}`, { signal: AbortSignal.timeout(15000) }).catch(() => null);
  // 401 aqui é CNPJ aberto há poucos dias, que a consulta grátis ainda não tem
  if (r && [400, 401, 404].includes(r.status)) throw new Error(naoAchou);
  if (!r?.ok) throw new Error('A consulta não respondeu. Tente de novo em instantes ou preencha à mão.');
  return r.json();
}
export const buscarCnpj = async (cnpj: string) => lerEmpresa(await pedir(`establishments/${limpar(cnpj)}`, 'CNPJ não encontrado. Confira os números ou preencha à mão.'));
export const buscarCep = async (cep: string) => lerEndereco(await pedir(`postal-codes/${limpar(cep)}`, 'CEP não encontrado. Confira os números ou preencha à mão.'));

/** Campo com botão que busca os dados e devolve para o formulário. */
export function CampoBusca<T>({ label, valor, onChange, pronto, buscar, onAchou }: {
  label: string;
  valor: string;
  onChange: (v: string) => void;
  pronto: (v: string) => boolean;
  buscar: (v: string) => Promise<T>;
  onAchou: (dados: T) => void;
}) {
  const [busy, setBusy] = useState(false);
  async function clicar() {
    setBusy(true);
    try {
      onAchou(await buscar(valor));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Field label={label}>
      <span className="flex gap-2">
        <Input inputMode="numeric" value={valor} onChange={(e) => onChange(e.target.value)} />
        <Button type="button" variant="outline" className="h-auto shrink-0" disabled={busy || !pronto(valor)} aria-label={`Buscar pelo ${label}`} onClick={clicar}>
          {busy ? <LoaderCircle className="animate-spin" /> : <Search />}
          Buscar
        </Button>
      </span>
    </Field>
  );
}
