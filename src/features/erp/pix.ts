// "Pix copia e cola" (BR Code do Banco Central) com o valor da venda, montado no próprio app, sem banco no meio.
// Quem confere se o dinheiro caiu é você, no app do banco.
const campo = (id: string, valor: string) => `${id}${String(valor.length).padStart(2, '0')}${valor}`;
const limpo = (t: string, max: number) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ]/g, '').trim().slice(0, max);

function crc16(texto: string) {
  let crc = 0xffff;
  for (const c of texto) {
    crc ^= c.charCodeAt(0) << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function pixCopiaECola({ chave, nome, cidade, valor }: { chave: string; nome: string; cidade: string; valor?: number }) {
  const corpo =
    campo('00', '01') +
    campo('26', campo('00', 'br.gov.bcb.pix') + campo('01', chave.trim())) +
    campo('52', '0000') +
    campo('53', '986') +
    (valor && valor > 0 ? campo('54', valor.toFixed(2)) : '') +
    campo('58', 'BR') +
    campo('59', limpo(nome, 25) || 'LOJA') +
    campo('60', limpo(cidade, 15) || 'BRASIL') +
    campo('62', campo('05', '***')) +
    '6304';
  return corpo + crc16(corpo);
}
