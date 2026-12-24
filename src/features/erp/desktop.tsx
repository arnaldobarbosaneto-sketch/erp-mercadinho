import { useEffect, useState } from 'react';
import { PRODUTO } from './marca';
import { toast } from 'sonner';
import { Download, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Field } from './shared';
import { avisarErro } from './erros';
import { CupomTeste } from './documentos';

// Funções do programa para Windows (desktop/preload.cjs). No navegador não existe.
type Desktop = {
  impressoras: () => Promise<{ nome: string; padrao: boolean }[]>;
  imprimir: (impressora: string) => Promise<string | null>;
  abrirAoLigar: (ligar?: boolean) => Promise<boolean>;
  versao: () => Promise<string>;
  mostrar?: () => Promise<void>; // a partir da versão 1.1
};
export const desktop = (window as Window & { erpDesktop?: Desktop }).erpDesktop;
export const LINK_WINDOWS = 'https://github.com/arnaldobarbosaneto-sketch/erp-mercadinho/releases/latest';

const CHAVE = 'erp:impressora';
const impressoraTermica = () => {
  try {
    return localStorage.getItem(CHAVE);
  } catch {
    return null;
  }
};

// papel da térmica: vazio = pelo tamanho que a impressora informa ao Windows
const CHAVE_PAPEL = 'erp:papel';
export const papelDaTermica = () => {
  try {
    return localStorage.getItem(CHAVE_PAPEL);
  } catch {
    return null;
  }
};

// comprovante: no programa do Windows com impressora escolhida, sai direto; senão, janela de imprimir
export async function imprimirComprovante() {
  const nome = impressoraTermica();
  if (!desktop || !nome) return window.print();
  const erro = await desktop.imprimir(nome).catch((e: Error) => e.message);
  if (!erro) return;
  avisarErro(erro, 'Não imprimiu');
  toast.error(`Não imprimiu: ${erro}`);
}

export function AjustesComputador() {
  if (!desktop)
    return (
      <section className="metric-card mb-4 grid max-w-xl gap-3">
        <h2 className="font-semibold">Programa para Windows</h2>
        <p className="text-sm text-muted-foreground">
          Imprime o comprovante direto na térmica, liga a balança sem perguntar e abre ao ligar o computador. Na primeira instalação o Windows avisa
          "editor desconhecido": toque em "Mais informações" e "Executar assim mesmo".
        </p>
        <Button asChild variant="outline" className="justify-self-start">
          <a href={LINK_WINDOWS} target="_blank" rel="noreferrer">
            <Download />
            Baixar para Windows
          </a>
        </Button>
      </section>
    );
  return <Computador api={desktop} />;
}

function Computador({ api }: { api: Desktop }) {
  const [lista, setLista] = useState<{ nome: string; padrao: boolean }[]>([]);
  const [impressora, setImpressora] = useState(impressoraTermica() ?? '');
  const [papel, setPapel] = useState(papelDaTermica() ?? '');
  const [aoLigar, setAoLigar] = useState(false);
  const [versao, setVersao] = useState('');
  useEffect(() => {
    void api.impressoras().then(setLista);
    void api.abrirAoLigar().then(setAoLigar);
    void api.versao().then(setVersao);
  }, [api]);

  return (
    <section className="metric-card mb-4 grid max-w-xl gap-4">
      <div>
        <h2 className="font-semibold">Este computador</h2>
        <p className="text-xs text-muted-foreground">{PRODUTO} para Windows {versao}</p>
      </div>
      <Field label="Impressora do comprovante">
        <select
          value={impressora}
          onChange={(e) => {
            setImpressora(e.target.value);
            try {
              if (e.target.value) localStorage.setItem(CHAVE, e.target.value);
              else localStorage.removeItem(CHAVE);
            } catch {
              // sem armazenamento: continua pela janela de imprimir
            }
          }}
        >
          <option value="">Perguntar sempre (janela de imprimir)</option>
          {lista.map((p) => (
            <option key={p.nome} value={p.nome}>
              {p.nome}
              {p.padrao ? ' (padrão)' : ''}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Largura do papel">
        <select
          value={papel}
          onChange={(e) => {
            setPapel(e.target.value);
            try {
              if (e.target.value) localStorage.setItem(CHAVE_PAPEL, e.target.value);
              else localStorage.removeItem(CHAVE_PAPEL);
            } catch {
              // sem armazenamento: fica no automático
            }
          }}
        >
          <option value="">Automática</option>
          <option value="80">80 mm</option>
          <option value="58">58 mm (escolha se o cupom sair cortado)</option>
        </select>
      </Field>
      {impressora && (
        <Button variant="outline" className="justify-self-start" onClick={() => void imprimirComprovante()}>
          <Printer />
          Imprimir teste
        </Button>
      )}
      <CupomTeste />
      <label className="flex items-center justify-between gap-3 text-sm font-medium">
        Abrir o sistema ao ligar o computador
        <Switch checked={aoLigar} onCheckedChange={async (v) => setAoLigar(await api.abrirAoLigar(v))} />
      </label>
    </section>
  );
}
