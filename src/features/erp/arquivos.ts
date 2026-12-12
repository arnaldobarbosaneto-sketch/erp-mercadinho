// Planilha (CSV que o Excel abre direto) e ZIP simples, sem bibliotecas.
type Celula = string | number | boolean | null | undefined;

const celula = (v: Celula | object) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v).replace('.', ','); // Excel em português usa vírgula
  const t = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

// ";" e BOM: o Excel brasileiro abre com acentos e colunas certas
export function csv(linhas: Record<string, Celula | object>[], colunas = Object.keys(linhas[0] ?? {})) {
  return '﻿' + [colunas.join(';'), ...linhas.map((l) => colunas.map((c) => celula(l[c])).join(';'))].join('\r\n');
}

const tabela = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(dados: Uint8Array) {
  let c = 0xffffffff;
  for (const b of dados) c = tabela[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ZIP sem compressão ("store"): abre em qualquer computador ou celular
export function zip(arquivos: { nome: string; conteudo: string }[]): Blob {
  const enc = new TextEncoder();
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let pos = 0;
  for (const a of arquivos) {
    const nome = enc.encode(a.nome);
    const dados = enc.encode(a.conteudo);
    const crc = crc32(dados);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nomes em UTF-8
    local.setUint32(14, crc, true);
    local.setUint32(18, dados.length, true);
    local.setUint32(22, dados.length, true);
    local.setUint16(26, nome.length, true);
    const cab = new DataView(new ArrayBuffer(46));
    cab.setUint32(0, 0x02014b50, true);
    cab.setUint16(4, 20, true);
    cab.setUint16(6, 20, true);
    cab.setUint16(8, 0x0800, true);
    cab.setUint32(16, crc, true);
    cab.setUint32(20, dados.length, true);
    cab.setUint32(24, dados.length, true);
    cab.setUint16(28, nome.length, true);
    cab.setUint32(42, pos, true);
    partes.push(new Uint8Array(local.buffer), nome, dados);
    central.push(new Uint8Array(cab.buffer), nome);
    pos += 30 + nome.length + dados.length;
  }
  const tamanho = central.reduce((t, p) => t + p.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, arquivos.length, true);
  fim.setUint16(10, arquivos.length, true);
  fim.setUint32(12, tamanho, true);
  fim.setUint32(16, pos, true);
  return new Blob([...partes, ...central, new Uint8Array(fim.buffer)] as BlobPart[], { type: 'application/zip' });
}

export function baixar(nome: string, conteudo: Blob | string) {
  const blob = typeof conteudo === 'string' ? new Blob([conteudo], { type: 'text/csv;charset=utf-8' }) : conteudo;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
