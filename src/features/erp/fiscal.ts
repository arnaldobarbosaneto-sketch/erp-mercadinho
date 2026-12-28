// Nota fiscal de consumidor (NFC-e): quem emite é o programa do Windows (desktop/nfce); aqui o sistema
// monta os dados da venda, mostra as notas, imprime o DANFE e guarda uma cópia no banco.
import { avisarErro } from './erros';
import { fazer } from './avancado';
import type { Loja, Produto } from './model';

export type StatusNota = 'autorizada' | 'contingencia' | 'rejeitada' | 'cancelada' | 'denegada';
export type NotaLocal = {
  chave: string;
  numero: number;
  serie: number;
  ambiente: 1 | 2;
  tp_emis: 1 | 9;
  status: StatusNota;
  protocolo?: string;
  motivo?: string;
  total: number;
  troco?: number;
  cpf: string | null;
  emitida_em: string;
  autorizada_em?: string;
  cancelada_em?: string;
  loja_id: string;
  venda_id: string | null;
  venda_chave: string | null;
  xml?: string;
  payload?: EntradaNota;
};
export type Emitente = {
  cnpj: string;
  ie: string;
  razao: string;
  fantasia: string;
  crt: number;
  endereco: { logradouro: string; numero: string; bairro: string; codMunicipio: string; municipio: string; uf: string; cep: string; fone?: string };
};
export type ConfigFiscal = {
  loja_id: string;
  ambiente: 1 | 2;
  serie: number;
  emitente: Emitente;
  respTec?: { cnpj: string; contato: string; email: string; fone: string };
  urls?: { qr?: string; chave?: string };
  csc?: { id: number; token: string }; // token vazio = manter o que está no computador
  autXml?: string[]; // CNPJ/CPF que podem baixar o XML na SEFAZ (o contador); a partir da 1.2.5
};
export type EstadoFiscal = {
  pronto: boolean;
  config: ConfigFiscal | null;
  certificado: { nome: string; cnpj: string; validoAte: string } | null;
  pendentes: number;
  ultimoNumero: number;
  csc?: boolean; // a partir da 1.2.4
  ibpt?: { versao: string; fonte: string; vigenciaFim: string; total: number; vencida: boolean } | null;
};
export type ItemNota = {
  produto_id?: string;
  codigo: string;
  ean: string | null;
  nome: string;
  ncm: string | null;
  cest: string | null;
  cfop: string;
  csosn: string;
  origem: number;
  unidade: string;
  quantidade: number;
  total: number;
};
export type EntradaNota = {
  loja_id: string;
  venda_id?: string | null;
  venda_chave?: string | null;
  cpf?: string;
  itens: ItemNota[];
  desconto: number;
  pagamentos: { forma: string; valor: number; bandeira?: string; autorizacao?: string }[];
};
type ApiFiscal = {
  estado: () => Promise<EstadoFiscal>;
  escolherCertificado: (senha: string) => Promise<EstadoFiscal['certificado']>;
  removerCertificado: () => Promise<void>;
  configurar: (c: ConfigFiscal & { ultimoNumero?: number }) => Promise<EstadoFiscal>;
  status: () => Promise<{ cStat: number; motivo: string }>;
  emitir: (e: EntradaNota) => Promise<NotaLocal>;
  reemitir: (chave: string, e: Partial<EntradaNota>) => Promise<NotaLocal>;
  transmitir: () => Promise<NotaLocal[]>;
  cancelar: (chave: string, justificativa: string) => Promise<NotaLocal>;
  inutilizar: (inicio: number, fim: number, justificativa: string) => Promise<{ protocolo: string; serie: number; inicio: number; fim: number; ambiente: number; xml?: string }>;
  notas: () => Promise<NotaLocal[]>;
  nota: (chave: string) => Promise<NotaLocal | null>;
  naoSincronizadas: () => Promise<NotaLocal[]>;
  sincronizadas: (chaves: string[]) => Promise<void>;
  exportar: (mes: string) => Promise<{ quantidade: number; pasta: string } | null>;
  importarIbpt?: (texto: string) => Promise<EstadoFiscal>; // a partir da 1.2.4
};
// só no programa do Windows a partir da versão 1.2
export const fiscal = typeof window === 'undefined' ? undefined : (window as Window & { erpDesktop?: { fiscal?: ApiFiscal } }).erpDesktop?.fiscal;

export const nomeStatus: Record<StatusNota, string> = {
  autorizada: 'Autorizada',
  contingencia: 'Sem internet (a transmitir)',
  rejeitada: 'Rejeitada',
  cancelada: 'Cancelada',
  denegada: 'Denegada',
};

const digitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '');

// dados da loja → emitente; diz o que falta preencher
export function emitenteDaLoja(loja: Loja): { emitente: Emitente; falta: string[] } {
  const falta = [
    !/^\d{14}$/.test(digitos(loja.cnpj)) && 'CNPJ',
    !/^\d{2,14}$/.test(digitos(loja.ie)) && 'inscrição estadual',
    !loja.razao_social?.trim() && 'razão social',
    !loja.logradouro?.trim() && 'rua',
    !loja.numero_endereco?.trim() && 'número',
    !loja.bairro?.trim() && 'bairro',
    !loja.municipio?.trim() && 'cidade',
    !/^\d{7}$/.test(digitos(loja.cod_municipio)) && 'código IBGE da cidade',
    !/^\d{8}$/.test(digitos(loja.cep)) && 'CEP',
  ].filter((x): x is string => !!x);
  return {
    falta,
    emitente: {
      cnpj: digitos(loja.cnpj),
      ie: digitos(loja.ie),
      razao: loja.razao_social?.trim() ?? '',
      fantasia: loja.nome,
      crt: loja.crt ?? 1,
      endereco: {
        logradouro: loja.logradouro?.trim() ?? '',
        numero: loja.numero_endereco?.trim() ?? '',
        bairro: loja.bairro?.trim() ?? '',
        codMunicipio: digitos(loja.cod_municipio),
        municipio: loja.municipio?.trim() ?? '',
        uf: loja.uf || 'RN',
        cep: digitos(loja.cep),
        fone: digitos(loja.fone) || undefined,
      },
    },
  };
}

type Fiscais = Pick<Produto, 'id' | 'nome' | 'codigo_barras' | 'unidade' | 'ncm' | 'cest' | 'cfop' | 'csosn' | 'origem'>;
export const itemDaNota = (p: Fiscais, quantidade: number, total: number): ItemNota => ({
  produto_id: p.id,
  codigo: p.codigo_barras || p.id.slice(0, 8),
  ean: p.codigo_barras,
  nome: p.nome,
  ncm: p.ncm,
  cest: p.cest,
  cfop: p.cfop ?? '5102',
  csosn: p.csosn ?? '102',
  origem: p.origem ?? 0,
  unidade: p.unidade === 'KG' ? 'KG' : 'UN',
  quantidade,
  total,
});
// produtos que impedem a nota de sair
export const semNcm = (itens: { nome: string; ncm: string | null }[]) => itens.filter((i) => !/^\d{8}$/.test(i.ncm ?? '')).map((i) => i.nome);

export const cpfValido = (cpf: string) => {
  const d = digitos(cpf);
  if (!/^\d{11}$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  const dv = (n: number) => {
    const s = [...d.slice(0, n)].reduce((t, c, i) => t + Number(c) * (n + 1 - i), 0);
    return ((s * 10) % 11) % 10;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
};

export const chaveEmGrupos = (chave: string) => chave.replace(/(\d{4})(?=\d)/g, '$1 ');

// ===== leitura do XML para o DANFE (funciona com a nota do computador ou a cópia do banco) =====
const tag = (xml: string, nome: string) => xml.match(new RegExp(`<${nome}>([^<]*)</${nome}>`))?.[1] ?? '';
const bloco = (xml: string, nome: string) => xml.match(new RegExp(`<${nome}\\b[^>]*>([\\s\\S]*?)</${nome}>`))?.[1] ?? '';
const desfazer = (t: string) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const TPAG: Record<string, string> = { '01': 'Dinheiro', '03': 'Cartão de crédito', '04': 'Cartão de débito', '05': 'Crédito loja (fiado)', '17': 'Pix' };

export function lerNFCe(xml: string) {
  const inf = bloco(xml, 'infNFe');
  if (!inf) throw new Error('XML de NFC-e inválido');
  const ide = bloco(inf, 'ide');
  const emit = bloco(inf, 'emit');
  const end = bloco(emit, 'enderEmit');
  const tot = bloco(inf, 'ICMSTot');
  const prot = bloco(xml, 'infProt');
  const supl = bloco(xml, 'infNFeSupl');
  return {
    chave: xml.match(/Id="NFe(\d{44})"/)?.[1] ?? '',
    numero: Number(tag(ide, 'nNF')),
    serie: Number(tag(ide, 'serie')),
    emissao: tag(ide, 'dhEmi'),
    homologacao: tag(ide, 'tpAmb') === '2',
    contingencia: tag(ide, 'tpEmis') === '9',
    emitente: {
      razao: desfazer(tag(emit, 'xNome')),
      cnpj: tag(emit, 'CNPJ'),
      ie: tag(emit, 'IE'),
      endereco: `${desfazer(tag(end, 'xLgr'))}, ${desfazer(tag(end, 'nro'))} - ${desfazer(tag(end, 'xBairro'))}, ${desfazer(tag(end, 'xMun'))}/${tag(end, 'UF')}`,
    },
    itens: [...inf.matchAll(/<det nItem="\d+">([\s\S]*?)<\/det>/g)].map(([, det]) => {
      const p = bloco(det, 'prod');
      return {
        codigo: desfazer(tag(p, 'cProd')),
        nome: desfazer(tag(p, 'xProd')),
        quantidade: Number(tag(p, 'qCom')),
        unidade: tag(p, 'uCom'),
        unitario: Number(tag(p, 'vUnCom')),
        total: Number(tag(p, 'vProd')),
      };
    }),
    subtotal: Number(tag(tot, 'vProd')),
    desconto: Number(tag(tot, 'vDesc')),
    total: Number(tag(tot, 'vNF')),
    tributos: Number(tag(tot, 'vTotTrib') || 0),
    pagamentos: [...inf.matchAll(/<detPag>([\s\S]*?)<\/detPag>/g)].map(([, d]) => ({
      forma: TPAG[tag(d, 'tPag')] ?? (desfazer(tag(d, 'xPag')) || 'Outros'),
      valor: Number(tag(d, 'vPag')),
    })),
    troco: Number(tag(inf, 'vTroco') || 0),
    cpf: tag(bloco(inf, 'dest'), 'CPF') || null,
    infCpl: desfazer(tag(inf, 'infCpl')),
    protocolo: tag(prot, 'nProt') || null,
    autorizada: tag(prot, 'dhRecbto') || null,
    qrCode: desfazer(tag(supl, 'qrCode')),
    urlChave: desfazer(tag(supl, 'urlChave')),
  };
}

// cópia das notas no banco (para o contador e para ver de outro aparelho)
let sincronizando: Promise<number> | null = null;
export function sincronizarNotas(): Promise<number> {
  if (!fiscal) return Promise.resolve(0);
  sincronizando ??= (async () => {
    const feitas: string[] = [];
    for (const n of await fiscal.naoSincronizadas()) {
      try {
        const { payload, troco, ...p } = n; // eslint-disable-line @typescript-eslint/no-unused-vars
        await fazer('registrar_nfce', { p });
        feitas.push(n.chave);
      } catch {
        break; // sem internet ou o banco ainda sem a 018: tenta depois
      }
    }
    if (feitas.length) await fiscal.sincronizadas(feitas);
    return feitas.length;
  })().finally(() => (sincronizando = null));
  return sincronizando;
}

// emite e guarda a cópia; nunca derruba a venda
export async function emitirNota(entrada: EntradaNota): Promise<NotaLocal | { erro: string }> {
  if (!fiscal) return { erro: 'Nota fiscal só pelo programa do Windows' };
  try {
    const nota = await fiscal.emitir(entrada);
    void sincronizarNotas();
    if (nota.status === 'rejeitada') avisarErro(nota.motivo, 'Nota rejeitada');
    return nota;
  } catch (e) {
    avisarErro(erroDoWindows(e), 'Nota não emitida');
    return { erro: erroDoWindows(e) };
  }
}
// o Electron embrulha o erro: mostra só a mensagem
export const erroDoWindows = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

type ComXml = Record<string, unknown> & { chave?: unknown; xml?: unknown; evento_xml?: unknown };
/** Arquivos XML para o contador: a nota e, se cancelada, o evento de cancelamento. */
export const xmlsDasNotas = (notas: ComXml[]) =>
  notas.flatMap((n) => [
    ...(n.xml ? [{ nome: `notas/${n.chave}-nfce.xml`, conteudo: String(n.xml) }] : []),
    ...(n.evento_xml ? [{ nome: `notas/${n.chave}-cancelamento.xml`, conteudo: String(n.evento_xml) }] : []),
  ]);
export const xmlsDasInutilizacoes = (lista: Record<string, unknown>[]) =>
  lista.filter((i) => i.xml).map((i) => ({ nome: `inutilizacoes/serie${i.serie}_${i.inicio}-${i.fim}.xml`, conteudo: String(i.xml) }));

// pacote do contador: só produção (nota de teste não conta) e só o que a SEFAZ já respondeu
export function notasParaContador(notas: ComXml[]) {
  const doMes = notas.filter((n) => Number(n.ambiente) === 1);
  const valem = doMes.filter((n) => ['autorizada', 'cancelada', 'denegada'].includes(String(n.status)));
  return {
    arquivos: xmlsDasNotas(valem),
    resumo: valem.map(({ xml, evento_xml, dono_id, emitida_por, ...n }) => n), // eslint-disable-line @typescript-eslint/no-unused-vars
    // cancelada antes da 022: o XML do cancelamento só está no programa do Windows
    cancelamentosSemXml: valem.filter((n) => n.status === 'cancelada' && !n.evento_xml).length,
    esperando: doMes.filter((n) => n.status === 'contingencia').length,
  };
}
