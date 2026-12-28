import { Modal } from './shared';

// F5 (recarregar), F11 (tela cheia) e F12 ficam de fora: o navegador e o Windows já usam
export const TECLAS = [
  { tecla: 'F2', to: '/vender' },
  { tecla: 'F3', to: '/produtos' },
  { tecla: 'F4', to: '/caixa' },
  { tecla: 'F6', to: '/vendas' },
  { tecla: 'F7', to: '/fiado' },
  { tecla: 'F8', to: '/notas' },
  { tecla: 'F9', to: '/painel' },
] as const;

const DO_PDV = [
  ['2*', 'Antes do código ou do nome: põe 2 de uma vez (ex.: 2*arroz)'],
  ['↑ ↓', 'Escolher o produto na busca ou o item da venda'],
  ['Enter', 'Adicionar o produto buscado ou bipado'],
  ['F2', 'Pôr o cursor na busca; depois da venda, começar outra'],
  ['F3', 'Consultar preço e estoque; o dono também altera o produto'],
  ['F4', 'Finalizar a venda'],
  ['F5', 'Cancelar a venda'],
  ['F6', 'Cancelar o item marcado'],
  ['F8', 'Cadastrar produto (só o dono)'],
  ['F11', 'Ler a balança, na janela do peso'],
  ['Esc', 'Fechar a janela aberta'],
] as const;

const DO_PAGAMENTO = [
  ['F1', 'Dinheiro'],
  ['F3', 'Cartão (débito ou crédito)'],
  ['F4', 'Fiado'],
  ['F8', 'Pix'],
  ['F10', 'Confirmar a venda'],
  ['F11', 'Voltar para a venda'],
] as const;

type Tecla = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey'>;

/** Rota que a tecla abre, ou null (com Ctrl/Alt é atalho do navegador; tela que a pessoa não pode ver não abre). */
export function rotaDaTecla(e: Tecla, permitidas: readonly string[]): string | null {
  if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return null;
  const t = TECLAS.find((x) => x.tecla === e.key);
  return t && permitidas.includes(t.to) ? t.to : null;
}

export function AjudaAtalhos({ open, onClose, nomes }: { open: boolean; onClose: () => void; nomes: Record<string, string> }) {
  return (
    <Modal open={open} onClose={onClose} title="Atalhos do teclado" description="No Vender, valem primeiro os comandos da venda.">
      <div className="grid gap-4 text-sm">
        <Lista linhas={[['F1', 'Abrir esta lista'], ...TECLAS.filter((t) => nomes[t.to]).map((t) => [t.tecla, `Ir para ${nomes[t.to]}`] as const)]} />
        <div className="grid gap-2">
          <p className="font-medium">Na tela Vender</p>
          <Lista linhas={DO_PDV} />
        </div>
        <div className="grid gap-2">
          <p className="font-medium">No pagamento</p>
          <Lista linhas={DO_PAGAMENTO} />
        </div>
      </div>
    </Modal>
  );
}

function Lista({ linhas }: { linhas: readonly (readonly [string, string])[] }) {
  return (
    <dl className="grid grid-cols-[4.5rem_1fr] gap-x-3 gap-y-2">
      {linhas.map(([k, v]) => (
        <div key={k + v} className="contents">
          <dt>
            <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">{k}</kbd>
          </dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
