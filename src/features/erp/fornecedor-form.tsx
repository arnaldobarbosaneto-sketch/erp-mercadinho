import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { saveFornecedor } from './api';
import { rodar } from './acoes';
import { buscarCnpj, CampoBusca, ehCnpj, type Empresa } from './consulta-cnpj';
import { Field, Submit } from './shared';
import type { Fornecedor } from './model';

export function FornecedorForm({ fornecedor, onSalvo }: { fornecedor?: Fornecedor; onSalvo: (id: string) => void }) {
  const qc = useQueryClient();
  const [nome, setNome] = useState(fornecedor?.nome ?? '');
  const [documento, setDocumento] = useState(fornecedor?.documento ?? '');
  const [telefone, setTelefone] = useState(fornecedor?.telefone ?? '');
  const [contato, setContato] = useState(fornecedor?.contato ?? '');
  const [observacao, setObservacao] = useState(fornecedor?.observacao ?? '');
  const [ativo, setAtivo] = useState(fornecedor?.ativo ?? true);
  const [busy, setBusy] = useState(false);

  // só completa o que está vazio: o apelido e o telefone que a loja já usa ficam
  function preencher(e: Empresa) {
    setNome((n) => n.trim() || e.fantasia || e.razao);
    setTelefone((t) => t.trim() || e.fone);
    if (e.situacao) toast.warning(`${e.razao}: CNPJ com situação "${e.situacao}" na Receita`);
    else toast.success(`Encontrado: ${e.razao}`);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const r = await rodar(() =>
      saveFornecedor({
        data: {
          id: fornecedor?.id,
          nome: nome.trim(),
          documento: documento.trim() || null,
          telefone: telefone.trim() || null,
          contato: contato.trim() || null,
          observacao: observacao.trim() || null,
          ativo,
        },
      }),
    );
    setBusy(false);
    if (r.ok && r.data) {
      await qc.invalidateQueries({ queryKey: ['erp'] });
      onSalvo(r.data.id);
    }
  }

  return (
    <form className="grid gap-4" onSubmit={salvar}>
      <CampoBusca label="CNPJ ou CPF" valor={documento} onChange={setDocumento} pronto={ehCnpj} buscar={buscarCnpj} onAchou={preencher} />
      <Field label="Nome *">
        <Input required autoFocus value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Atacadão, distribuidora" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Telefone">
          <Input type="tel" inputMode="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
        </Field>
        <Field label="Vendedor / contato">
          <Input value={contato} onChange={(e) => setContato(e.target.value)} />
        </Field>
      </div>
      <Field label="Observação">
        <Input value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Ex.: entrega às terças" />
      </Field>
      {fornecedor && (
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          Fornecedor ativo
          <Switch checked={ativo} onCheckedChange={setAtivo} />
        </label>
      )}
      <Submit busy={busy}>Salvar fornecedor</Submit>
    </form>
  );
}
