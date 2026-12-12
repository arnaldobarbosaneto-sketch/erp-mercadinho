import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Camera, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { excluirEmbalagem, operar, salvarFoto, saveEmbalagem } from './api';
import { lerValor, rodar } from './acoes';
import { dataBR, dinheiro, margem, quantidade } from './format';
import { useLoja } from './loja';
import type { ItemEstoque } from './model';
import { custosQuery, embalagensQuery, fornecedoresQuery } from './queries';
import { Field, Loading, Submit } from './shared';

const un = (item: ItemEstoque) => (item.unidade === 'KG' ? 'kg' : 'un');

// diminui a foto no próprio aparelho antes de subir (cabe folgado no plano grátis)
// png mantém o fundo transparente (logo); jpeg é menor (fotos)
export async function comprimir(arquivo: File, maximo = 600, tipo: 'image/jpeg' | 'image/png' = 'image/jpeg'): Promise<Blob> {
  const img = await createImageBitmap(arquivo);
  const escala = Math.min(1, maximo / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * escala);
  canvas.height = Math.round(img.height * escala);
  canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, falha) => canvas.toBlob((b) => (b ? ok(b) : falha(new Error('Não deu para ler a foto'))), tipo, 0.8));
}

export function FotoProduto({ item }: { item: ItemEstoque }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-3">
      {item.foto_url ? (
        <img src={item.foto_url} alt={item.nome} className="size-20 rounded-lg border object-cover" />
      ) : (
        <div className="flex size-20 items-center justify-center rounded-lg border text-xs text-muted-foreground">Sem foto</div>
      )}
      <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-primary">
        <Camera className="size-4" />
        {busy ? 'Enviando…' : item.foto_url ? 'Trocar foto' : 'Tirar foto'}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          disabled={busy}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            setBusy(true);
            const r = await rodar(async () => salvarFoto({ data: { produtoId: item.produto_id, foto: await comprimir(f) } }));
            setBusy(false);
            if (r.ok) await qc.invalidateQueries({ queryKey: ['erp'] });
          }}
        />
      </label>
    </div>
  );
}

export function EmbalagensForm({ item }: { item: ItemEstoque }) {
  const qc = useQueryClient();
  const { data, isPending } = useQuery(embalagensQuery());
  const [codigo, setCodigo] = useState('');
  const [fator, setFator] = useState('');
  const [descricao, setDescricao] = useState('');
  const [busy, setBusy] = useState(false);
  const minhas = (data ?? []).filter((e) => e.produto_id === item.produto_id);
  if (isPending) return <Loading />;
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        Caixa, fardo ou pacote com código próprio. Ao bipar o código dele (na compra ou no PDV), entram as unidades de dentro.
      </p>
      {minhas.map((e) => (
        <div key={e.codigo_barras} className="list-row">
          <span className="flex-1">
            {e.descricao || 'Embalagem'} · {e.codigo_barras}
            <span className="block text-xs text-muted-foreground">
              {quantidade(e.fator)} {un(item)} dentro
            </span>
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Apagar embalagem"
            onClick={async () => {
              if ((await rodar(() => excluirEmbalagem({ data: e.codigo_barras }))).ok) await qc.invalidateQueries({ queryKey: ['erp', 'embalagens'] });
            }}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <form
        className="grid gap-3"
        onSubmit={async (ev) => {
          ev.preventDefault();
          const f = lerValor(fator, 'Unidades dentro');
          if (f === null || !codigo.trim() || busy) return;
          setBusy(true);
          const r = await rodar(() => saveEmbalagem({ data: { codigo_barras: codigo.trim(), produto_id: item.produto_id, fator: f, descricao: descricao.trim() || null } }));
          setBusy(false);
          if (!r.ok) return;
          setCodigo('');
          setFator('');
          setDescricao('');
          await qc.invalidateQueries({ queryKey: ['erp', 'embalagens'] });
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="Código da caixa/fardo">
            <Input inputMode="numeric" required value={codigo} onChange={(e) => setCodigo(e.target.value)} />
          </Field>
          <Field label={`Quantas ${un(item)} dentro`}>
            <Input inputMode="decimal" required value={fator} onChange={(e) => setFator(e.target.value)} placeholder="12" />
          </Field>
        </div>
        <Field label="Nome (opcional)">
          <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: Fardo com 12" />
        </Field>
        <Submit busy={busy}>Adicionar embalagem</Submit>
      </form>
    </div>
  );
}

export function CustosLista({ item }: { item: ItemEstoque }) {
  const { data, isPending } = useQuery(custosQuery(item.produto_id));
  if (isPending) return <Loading />;
  if (!data?.length) return <p className="text-sm text-muted-foreground">Nenhuma compra lançada deste produto ainda.</p>;
  return (
    <div className="grid gap-1">
      <p className="mb-2 text-sm text-muted-foreground">
        Margem de hoje se o custo fosse o de cada compra (preço atual {dinheiro(item.preco_venda)}):
      </p>
      {data.map((c, i) => {
        const m = margem(c.custo_unitario, item.preco_venda);
        const subiu = i < data.length - 1 && c.custo_unitario > data[i + 1].custo_unitario;
        return (
          <div key={i} className="flex justify-between border-b py-2 text-sm">
            <span>
              {dataBR(c.data)} · {c.fornecedor ?? 'sem fornecedor'}
              <span className="block text-xs text-muted-foreground">
                {quantidade(c.quantidade)} {un(item)}
              </span>
            </span>
            <span className="text-right">
              <span className={subiu ? 'font-medium text-destructive' : ''}>
                {dinheiro(c.custo_unitario)}
                {subiu && ' ↑'}
              </span>
              <span className={`block text-xs ${m < 15 ? 'text-destructive' : 'text-muted-foreground'}`}>margem {m.toFixed(1).replace('.', ',')}%</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

// perda (vencido, quebrado, consumo) ou devolução de avaria ao fornecedor
export function SaidaForm({ item, onFeito }: { item: ItemEstoque; onFeito: () => void }) {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const fornecedores = useQuery(fornecedoresQuery());
  const [tipo, setTipo] = useState<'perda' | 'fornecedor'>('perda');
  const [qtd, setQtd] = useState('');
  const [motivo, setMotivo] = useState('Vencido');
  const [fornecedorId, setFornecedorId] = useState('');
  const [credito, setCredito] = useState(true);
  const [busy, setBusy] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const q = lerValor(qtd, 'Quantidade');
    if (q === null || busy) return;
    if (tipo === 'fornecedor' && !fornecedorId) return void toast.error('Escolha o fornecedor');
    setBusy(true);
    const r = await rodar(() =>
      operar({
        data:
          tipo === 'perda'
            ? { action: 'perda', lojaId: loja.id, produtoId: item.produto_id, quantidade: q, motivo }
            : { action: 'devolverFornecedor', lojaId: loja.id, produtoId: item.produto_id, quantidade: q, fornecedorId, motivo, credito },
      }),
    );
    setBusy(false);
    if (!r.ok) return;
    toast.success(tipo === 'perda' ? 'Perda registrada' : credito ? 'Devolvido; o crédito ficou em Contas a receber' : 'Devolvido ao fornecedor');
    await qc.invalidateQueries({ queryKey: ['erp'] });
    onFeito();
  }

  return (
    <form className="grid gap-4" onSubmit={salvar}>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant={tipo === 'perda' ? 'default' : 'outline'} onClick={() => (setTipo('perda'), setMotivo('Vencido'))}>
          Perda
        </Button>
        <Button type="button" variant={tipo === 'fornecedor' ? 'default' : 'outline'} onClick={() => (setTipo('fornecedor'), setMotivo('Avaria'))}>
          Devolver ao fornecedor
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`Quantidade (${un(item)})`}>
          <Input inputMode="decimal" required value={qtd} onChange={(e) => setQtd(e.target.value)} />
        </Field>
        <Field label="Motivo">
          {tipo === 'perda' ? (
            <select value={motivo} onChange={(e) => setMotivo(e.target.value)}>
              {['Vencido', 'Quebrado ou estragado', 'Consumo da loja', 'Roubo', 'Outro'].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          ) : (
            <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          )}
        </Field>
      </div>
      {tipo === 'fornecedor' && (
        <>
          <Field label="Fornecedor">
            <select value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)}>
              <option value="">Escolha</option>
              {(fornecedores.data ?? []).filter((f) => f.ativo).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </select>
          </Field>
          <label className="flex items-center justify-between gap-3 text-sm font-medium">
            Lançar o valor ({dinheiro(item.preco_custo)} cada) como crédito com o fornecedor
            <Switch checked={credito} onCheckedChange={setCredito} />
          </label>
        </>
      )}
      <Submit busy={busy}>{tipo === 'perda' ? 'Registrar perda' : 'Registrar devolução'}</Submit>
    </form>
  );
}
