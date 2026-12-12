// Lê o extrato OFX que o app/site do banco exporta (SGML antigo ou XML).
export type Lancamento = { fitid: string; data: string; valor: number; descricao: string };

const campo = (bloco: string, nome: string) => bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i'))?.[1]?.trim() ?? '';

export function lerOfx(texto: string): Lancamento[] {
  const blocos = texto.split(/<STMTTRN>/i).slice(1);
  if (!blocos.length) throw new Error('Nenhum lançamento encontrado: o arquivo é um extrato .ofx?');
  return blocos.map((b) => {
    const data = campo(b, 'DTPOSTED');
    const valor = Number(campo(b, 'TRNAMT').replace(',', '.'));
    const descricao = [campo(b, 'NAME'), campo(b, 'MEMO')].filter(Boolean).join(' · ');
    if (!/^\d{8}/.test(data) || !Number.isFinite(valor)) throw new Error('Lançamento com data ou valor ilegível no extrato');
    const dia = `${data.slice(0, 4)}-${data.slice(4, 6)}-${data.slice(6, 8)}`;
    // sem FITID (alguns bancos), a chave é data+valor+descrição
    return { fitid: campo(b, 'FITID') || `${dia}|${valor}|${descricao}`, data: dia, valor, descricao };
  });
}
