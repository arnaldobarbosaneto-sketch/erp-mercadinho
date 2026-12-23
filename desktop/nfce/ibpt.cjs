// Tabela "De Olho no Imposto" do IBPT (Lei 12.741/2012): carga aproximada de tributos por NCM, por estado.
// O arquivo vem do site do IBPT em CSV (;) com as colunas:
// codigo;ex;tipo;descricao;nacionalfederal;importadosfederal;estadual;municipal;vigenciainicio;vigenciafim;chave;versao;fonte
'use strict';

const num = (s) => {
  const t = String(s ?? '').trim();
  const v = Number(t.includes(',') && !t.includes('.') ? t.replace(',', '.') : t);
  return Number.isFinite(v) && v >= 0 && v < 100 ? v : null;
};

function lerIbpt(texto) {
  const linhas = String(texto).replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  const cab = (linhas.shift() ?? '').toLowerCase().split(';').map((c) => c.trim());
  const col = (nome) => cab.indexOf(nome);
  const c = { codigo: col('codigo'), ex: col('ex'), tipo: col('tipo'), nac: col('nacionalfederal'), imp: col('importadosfederal'), est: col('estadual'), mun: col('municipal'), fim: col('vigenciafim'), chave: col('chave'), versao: col('versao'), fonte: col('fonte') };
  if ([c.codigo, c.tipo, c.nac, c.imp, c.est, c.mun].some((i) => i < 0)) throw new Error('Este arquivo não é a tabela do IBPT (faltam colunas como codigo, nacionalfederal, estadual)');
  const itens = {};
  let info = null;
  for (const l of linhas) {
    const v = l.split(';');
    if (String(v[c.tipo]).trim() !== '0') continue; // 0 = produto (NCM); 1 e 2 são serviços
    const ncm = String(v[c.codigo]).replace(/\D/g, '');
    const p = [num(v[c.nac]), num(v[c.imp]), num(v[c.est]), num(v[c.mun])];
    if (ncm.length !== 8 || p.includes(null)) continue;
    const ex = c.ex >= 0 ? String(v[c.ex] ?? '').trim() : '';
    itens[ex ? `${ncm}-${ex}` : ncm] = p;
    info ??= { versao: String(v[c.versao] ?? '').trim(), chave: String(v[c.chave] ?? '').trim(), fonte: String(v[c.fonte] ?? '').trim() || 'IBPT', vigenciaFim: String(v[c.fim] ?? '').trim() };
  }
  const total = Object.keys(itens).length;
  if (total < 100) throw new Error('A tabela tem poucos produtos: confira se baixou o arquivo do seu estado no site do IBPT');
  return { ...info, total, itens };
}

// "31/12/2026" → "2026-12-31"
const dataIso = (d) => (/^\d{2}\/\d{2}\/\d{4}$/.test(d) ? `${d.slice(6)}-${d.slice(3, 5)}-${d.slice(0, 2)}` : d);
const vencida = (tabela, hoje) => !!tabela?.vigenciaFim && dataIso(tabela.vigenciaFim) < hoje;

// percentuais [federal, estadual, municipal] do item; origem 1, 2, 3 e 8 são importados
function percentuais(tabela, ncm, origem) {
  const p = tabela?.itens?.[String(ncm ?? '').replace(/\D/g, '')];
  if (!p) return null;
  return [[1, 2, 3, 8].includes(Number(origem)) ? p[1] : p[0], p[2], p[3]];
}

module.exports = { lerIbpt, percentuais, vencida, dataIso };
