import { createRoute } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Check, Plus, Store } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { saveLoja } from '@/features/erp/api';
import { rodar } from '@/features/erp/acoes';
import { lerEtiqueta } from '@/features/erp/balanca';
import { dinheiro, numero, quantidade } from '@/features/erp/format';
import { texto } from '@/features/erp/produto-form';
import { useLoja } from '@/features/erp/loja';
import type { Loja } from '@/features/erp/model';
import { Field, Modal, PageHeading, Submit } from '@/features/erp/shared';
import { appRoute } from './root';

export const lojasRoute = createRoute({ getParentRoute: () => appRoute, path: 'lojas', component: Lojas });

function Lojas() {
  const { lojas, loja, setLojaId } = useLoja();
  const [editando, setEditando] = useState<Loja | 'nova' | null>(null);

  return (
    <>
      <PageHeading title="Lojas" description="Cada loja tem seu estoque e seu caixa. Produtos, preços e clientes valem para todas.">
        <Button className="h-12" onClick={() => setEditando('nova')}>
          <Plus />
          Nova loja
        </Button>
      </PageHeading>
      {lojas.map((l) => (
        <div key={l.id} className="list-row">
          <span className="product-avatar">
            <Store className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className={`block truncate font-medium ${l.ativo ? '' : 'text-muted-foreground line-through'}`}>{l.nome}</span>
            <span className="block text-xs text-muted-foreground">{l.id === loja.id ? 'Loja deste aparelho' : l.ativo ? 'Ativa' : 'Desativada'}</span>
          </span>
          {l.ativo && l.id !== loja.id && (
            <Button variant="outline" size="sm" onClick={() => setLojaId(l.id)}>
              <Check />
              Usar aqui
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => setEditando(l)}>
            Editar
          </Button>
        </div>
      ))}
      <Modal open={editando !== null} onClose={() => setEditando(null)} title={editando === 'nova' ? 'Nova loja' : 'Editar loja'}>
        {editando !== null && <LojaForm key={editando === 'nova' ? 'nova' : editando.id} loja={editando === 'nova' ? undefined : editando} onSalvo={() => setEditando(null)} />}
      </Modal>
    </>
  );
}

function LojaForm({ loja, onSalvo }: { loja?: Loja; onSalvo: () => void }) {
  const qc = useQueryClient();
  const { ativas } = useLoja();
  const [nome, setNome] = useState(loja?.nome ?? '');
  const [ativo, setAtivo] = useState(loja?.ativo ?? true);
  const [digitos, setDigitos] = useState(loja?.balanca_digitos ?? 4);
  const [valor, setValor] = useState(loja?.balanca_valor ?? 'preco');
  const [teste, setTeste] = useState('');
  const [pixChave, setPixChave] = useState(loja?.pix_chave ?? '');
  const [pixNome, setPixNome] = useState(loja?.pix_nome ?? '');
  const [pixCidade, setPixCidade] = useState(loja?.pix_cidade ?? '');
  const [taxas, setTaxas] = useState({
    debito: texto(loja?.taxa_debito),
    credito: texto(loja?.taxa_credito),
    pix: texto(loja?.taxa_pix),
  });
  const [vitrine, setVitrine] = useState(loja?.vitrine ?? false);
  const [whatsapp, setWhatsapp] = useState(loja?.whatsapp ?? '');
  const [endereco, setEndereco] = useState(loja?.endereco ?? '');
  const [busy, setBusy] = useState(false);
  const lida = teste.trim() ? lerEtiqueta(teste, { balanca_digitos: digitos, balanca_valor: valor }) : null;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (loja && !ativo && ativas.length === 1 && ativas[0].id === loja.id) return void toast.error('Precisa haver ao menos uma loja ativa');
    const t = { debito: numero(taxas.debito || '0'), credito: numero(taxas.credito || '0'), pix: numero(taxas.pix || '0') };
    if (Object.values(t).some((x) => !Number.isFinite(x) || x < 0 || x > 30)) return void toast.error('Taxa da maquininha entre 0 e 30%');
    const zap = whatsapp.replace(/\D/g, '').replace(/^0+/, '');
    if (zap && !/^\d{10,13}$/.test(zap)) return void toast.error('WhatsApp com DDD, ex.: 84 99999-0000');
    setBusy(true);
    const r = await rodar(() =>
      saveLoja({
        data: {
          id: loja?.id, nome: nome.trim(), ativo, balanca_digitos: digitos, balanca_valor: valor,
          pix_chave: pixChave.trim() || null, pix_nome: pixNome.trim() || null, pix_cidade: pixCidade.trim() || null,
          taxa_debito: t.debito, taxa_credito: t.credito, taxa_pix: t.pix,
          vitrine, whatsapp: zap || null, endereco: endereco.trim() || null,
        },
      }),
    );
    setBusy(false);
    if (r.ok) {
      await qc.invalidateQueries({ queryKey: ['erp'] });
      onSalvo();
    }
  }

  return (
    <form className="grid gap-4" onSubmit={salvar}>
      <Field label="Nome da loja *">
        <Input required autoFocus value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Mercadinho Centro" />
      </Field>
      {loja && (
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          Loja ativa
          <Switch checked={ativo} onCheckedChange={setAtivo} />
        </label>
      )}
      <fieldset className="grid gap-3 rounded-lg border p-3">
        <legend className="px-1 text-sm font-medium">Etiqueta da balança</legend>
        <p className="text-xs text-muted-foreground">
          Para vender pela etiqueta, cadastre o produto por kg com o código da balança no campo "código de barras". Veja na
          configuração da balança quantos dígitos tem o código e se a etiqueta traz o preço ou o peso.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Código do produto">
            <select value={digitos} onChange={(e) => setDigitos(Number(e.target.value))}>
              <option value={4}>4 dígitos</option>
              <option value={5}>5 dígitos</option>
              <option value={6}>6 dígitos</option>
            </select>
          </Field>
          <Field label="A etiqueta traz">
            <select value={valor} onChange={(e) => setValor(e.target.value)}>
              <option value="preco">Preço total</option>
              <option value="peso">Peso</option>
            </select>
          </Field>
        </div>
        <Field label="Testar com uma etiqueta">
          <Input inputMode="numeric" value={teste} onChange={(e) => setTeste(e.target.value)} placeholder="Digite os 13 números" />
        </Field>
        {teste.trim() && (
          <p className={`text-sm ${lida ? '' : 'text-destructive'}`}>
            {lida
              ? `Produto de código ${lida.codigo} · ${lida.tipo === 'peso' ? `${quantidade(lida.valor)} kg` : dinheiro(lida.valor)}`
              : 'Não é uma etiqueta de balança válida (precisa ter 13 números, começar com 2 e o último dígito conferir).'}
          </p>
        )}
      </fieldset>
      <fieldset className="grid gap-3 rounded-lg border p-3">
        <legend className="px-1 text-sm font-medium">Vitrine na internet</legend>
        <p className="text-xs text-muted-foreground">
          Páginas sem login com produtos, preços e ofertas (nunca custo nem estoque): catálogo para o cliente pedir pelo WhatsApp, consulta de preço e TV de ofertas.
        </p>
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          Vitrine ligada
          <Switch checked={vitrine} onCheckedChange={setVitrine} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Field label="WhatsApp da loja">
            <Input inputMode="tel" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="84 99999-0000" />
          </Field>
          <Field label="Endereço">
            <Input value={endereco} onChange={(e) => setEndereco(e.target.value)} placeholder="Rua, número, bairro" />
          </Field>
        </div>
        {loja && loja.vitrine && <LinksVitrine lojaId={loja.id} />}
      </fieldset>
      <fieldset className="grid gap-3 rounded-lg border p-3">
        <legend className="px-1 text-sm font-medium">Taxas da maquininha (%)</legend>
        <p className="text-xs text-muted-foreground">Entram no resultado do mês e no ponto de equilíbrio. Use a taxa média do seu plano.</p>
        <div className="grid grid-cols-3 gap-3">
          {(['debito', 'credito', 'pix'] as const).map((f) => (
            <Field key={f} label={f === 'debito' ? 'Débito' : f === 'credito' ? 'Crédito' : 'Pix'}>
              <Input inputMode="decimal" value={taxas[f]} onChange={(e) => setTaxas((x) => ({ ...x, [f]: e.target.value }))} placeholder="0" />
            </Field>
          ))}
        </div>
      </fieldset>
      <fieldset className="grid gap-3 rounded-lg border p-3">
        <legend className="px-1 text-sm font-medium">Pix da loja</legend>
        <p className="text-xs text-muted-foreground">
          O PDV mostra o QR code do Pix já com o valor da venda. Telefone vai com +55 e DDD (ex.: +5584999990000).
        </p>
        <Field label="Chave Pix">
          <Input value={pixChave} onChange={(e) => setPixChave(e.target.value)} placeholder="CNPJ, e-mail, telefone ou chave aleatória" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nome no Pix">
            <Input value={pixNome} onChange={(e) => setPixNome(e.target.value)} placeholder={nome || 'Nome da loja'} />
          </Field>
          <Field label="Cidade">
            <Input value={pixCidade} onChange={(e) => setPixCidade(e.target.value)} placeholder="Natal" />
          </Field>
        </div>
      </fieldset>
      <Submit busy={busy}>Salvar loja</Submit>
    </form>
  );
}

function LinksVitrine({ lojaId }: { lojaId: string }) {
  const base = `${location.origin}${location.pathname}#`;
  const links = [
    ['Catálogo para clientes (mande no WhatsApp e no Instagram)', `${base}/v/${lojaId}`],
    ['Consulta de preço (tablet na loja com leitor)', `${base}/preco/${lojaId}`],
    ['TV de ofertas (abra na TV e deixe em tela cheia)', `${base}/tv/${lojaId}`],
  ];
  return (
    <div className="grid gap-2">
      {links.map(([rotulo, url]) => (
        <div key={url} className="flex items-center gap-2 text-sm">
          <a href={url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 text-primary underline-offset-4 hover:underline">
            {rotulo}
          </a>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => navigator.clipboard.writeText(url).then(() => toast.success('Link copiado'), () => toast.error('Não deu para copiar'))}
          >
            Copiar
          </Button>
        </div>
      ))}
    </div>
  );
}
