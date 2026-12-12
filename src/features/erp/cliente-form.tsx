import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { tabelasPrecoQuery } from './queries';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { saveCliente } from './api';
import { rodar, lerValor } from './acoes';
import { Field, Submit } from './shared';
import type { Cliente } from './model';

// Cadastro/edição de cliente. `rapido` mostra só nome e telefone (usado no PDV).
export function ClienteForm({
  cliente,
  rapido = false,
  onSalvo,
}: {
  cliente?: Cliente;
  rapido?: boolean;
  onSalvo: (id: string) => void;
}) {
  const qc = useQueryClient();
  const [nome, setNome] = useState(cliente?.nome ?? '');
  const [telefone, setTelefone] = useState(cliente?.telefone ?? '');
  const [limite, setLimite] = useState(cliente?.limite_fiado != null ? String(cliente.limite_fiado).replace('.', ',') : '');
  const [observacao, setObservacao] = useState(cliente?.observacao ?? '');
  const [ativo, setAtivo] = useState(cliente?.ativo ?? true);
  const [convenio, setConvenio] = useState(cliente?.convenio ?? false);
  const [tabelaId, setTabelaId] = useState(cliente?.tabela_id ?? '');
  const extra = cliente as (Cliente & { nascimento?: string | null; aceita_mensagens?: boolean }) | undefined;
  const [nascimento, setNascimento] = useState(extra?.nascimento ?? '');
  const [aceita, setAceita] = useState(extra?.aceita_mensagens ?? true);
  const tabelas = useQuery(tabelasPrecoQuery());
  const [busy, setBusy] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const limiteFiado = limite.trim() ? lerValor(limite, 'Limite') : null;
    if (limite.trim() && limiteFiado === null) return;
    setBusy(true);
    const r = await rodar(() =>
      saveCliente({
        data: {
          id: cliente?.id,
          nome: nome.trim(),
          telefone: telefone.trim() || null,
          limite_fiado: limiteFiado,
          observacao: observacao.trim() || null,
          ativo,
          convenio,
          tabela_id: tabelaId || null,
          ...(rapido ? {} : { nascimento: nascimento || null, aceita_mensagens: aceita }),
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
      <Field label="Nome *">
        <Input required value={nome} onChange={(e) => setNome(e.target.value)} autoFocus />
      </Field>
      <Field label="Telefone">
        <Input type="tel" inputMode="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="(84) 99999-0000" />
      </Field>
      {!rapido && (
        <>
          <Field label="Limite de fiado (vazio = sem limite)">
            <Input inputMode="decimal" value={limite} onChange={(e) => setLimite(e.target.value)} placeholder="Ex.: 200,00" />
          </Field>
          <Field label="Aniversário">
            <Input type="date" value={nascimento} onChange={(e) => setNascimento(e.target.value)} />
          </Field>
          <label className="flex items-center justify-between gap-3 text-sm font-medium">
            Aceita receber mensagens (aniversário, ofertas, cobrança)
            <Switch checked={aceita} onCheckedChange={setAceita} />
          </label>
          <Field label="Observação">
            <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} />
          </Field>
          {(tabelas.data?.tabelas.length ?? 0) > 0 && (
            <Field label="Preço de atacado">
              <select value={tabelaId} onChange={(e) => setTabelaId(e.target.value)}>
                <option value="">Preço normal</option>
                {tabelas.data!.tabelas.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <label className="flex items-center justify-between gap-3 text-sm font-medium">
            Convênio: empresa que paga as compras dos funcionários
            <Switch checked={convenio} onCheckedChange={setConvenio} />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm font-medium">
            Cliente ativo
            <Switch checked={ativo} onCheckedChange={setAtivo} />
          </label>
        </>
      )}
      <Submit busy={busy}>Salvar cliente</Submit>
    </form>
  );
}
