// Emissor de NFC-e do programa do Windows: numera, monta, assina, manda para a SEFAZ e,
// sem internet, emite em contingência e transmite depois. Tudo fica guardado em uma pasta do computador.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const X = require('./xml.cjs');
const { assinar } = require('./assinar.cjs');
const { qrCode, urlsDaUF } = require('./qrcode.cjs');
const { percentuais } = require('./ibpt.cjs');
const S = require('./sefaz.cjs');

const AUTORIZADA = [100, 150];
const DENEGADA = [110, 205, 301, 302, 303];
const PARALISADA = [108, 109];
const JUST_CONTINGENCIA = 'Sem conexao com a SEFAZ no momento da venda';

class Emissor {
  /**
   * pasta: onde guardar as notas; cert: { keyPem, certPem }; config: { ambiente, serie, emitente, respTec, urls? }
   * transporte: (url, corpo, acao) => Promise<string> (o de verdade é S.transporteHttps)
   */
  constructor({ pasta, cert, config, transporte, agora = () => new Date(), aleatorio = Math.random }) {
    Object.assign(this, { pasta, cert, config, transporte, agora, aleatorio });
    fs.mkdirSync(path.join(pasta, 'notas'), { recursive: true });
  }

  get ambiente() {
    return Number(this.config.ambiente) === 1 ? 1 : 2;
  }
  get serie() {
    return Number(this.config.serie ?? 1);
  }

  // ===== guardar no computador (gravação atômica: nunca deixa arquivo pela metade) =====
  _gravar(arquivo, dados) {
    const tmp = `${arquivo}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(dados));
    fs.renameSync(tmp, arquivo);
  }
  _ler(arquivo, padrao) {
    try {
      return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
    } catch {
      return padrao;
    }
  }
  _arqNota(chave) {
    return path.join(this.pasta, 'notas', `${chave}.json`);
  }
  _salvar(nota) {
    this._gravar(this._arqNota(nota.chave), { ...nota, sincronizada: false });
    return this._publica(nota);
  }
  _publica(nota) {
    const { payload, xmlOriginal, ...resto } = nota; // eslint-disable-line no-unused-vars
    return resto;
  }
  obter(chave) {
    return this._ler(this._arqNota(chave), null);
  }
  listar() {
    return fs
      .readdirSync(path.join(this.pasta, 'notas'))
      .filter((f) => f.endsWith('.json'))
      .map((f) => this._ler(path.join(this.pasta, 'notas', f), null))
      .filter(Boolean)
      .sort((a, b) => b.emitida_em.localeCompare(a.emitida_em));
  }
  naoSincronizadas() {
    return this.listar()
      .filter((n) => !n.sincronizada)
      .map((n) => this._publica(n));
  }
  marcarSincronizadas(chaves) {
    for (const c of chaves) {
      const n = this.obter(c);
      if (n) this._gravar(this._arqNota(c), { ...n, sincronizada: true });
    }
  }

  // ===== numeração (por ambiente e série; o banco avisa o último usado por outros caminhos) =====
  _arqNumeros() {
    return path.join(this.pasta, 'numeracao.json');
  }
  ultimoNumero(serie = this.serie) {
    return this._ler(this._arqNumeros(), {})[`${this.ambiente}-${serie}`] ?? 0;
  }
  ajustarNumero(ultimo, serie = this.serie) {
    const nums = this._ler(this._arqNumeros(), {});
    const k = `${this.ambiente}-${serie}`;
    if ((nums[k] ?? 0) < ultimo) {
      nums[k] = ultimo;
      this._gravar(this._arqNumeros(), nums);
    }
    return nums[k] ?? 0;
  }
  _proximoNumero() {
    const nums = this._ler(this._arqNumeros(), {});
    const k = `${this.ambiente}-${this.serie}`;
    nums[k] = (nums[k] ?? 0) + 1;
    this._gravar(this._arqNumeros(), nums); // reserva antes de usar: número nunca repete
    return nums[k];
  }

  // ===== montar e assinar =====
  _dados(entrada, numero, contingencia, cNF) {
    return {
      ambiente: this.ambiente,
      serie: this.serie,
      numero,
      emissao: contingencia?.dhCont ?? this.agora(),
      contingencia,
      cNF,
      emitente: this.config.emitente,
      respTec: this.config.respTec,
      autXml: this.config.autXml,
      versaoSistema: this.config.versao,
      cpf: entrada.cpf || undefined,
      itens: this._comTributos(entrada.itens),
      fonteTributos: this._ibpt() ? [this._ibpt().fonte, this._ibpt().versao].filter(Boolean).join(' ') : undefined,
      desconto: entrada.desconto ?? 0,
      pagamentos: entrada.pagamentos,
    };
  }
  // tabela do IBPT importada em Ajustes → Nota fiscal (fica neste computador)
  _ibpt() {
    if (this._tabela === undefined) this._tabela = this._ler(path.join(this.pasta, 'ibpt.json'), null);
    return this._tabela;
  }
  _comTributos(itens) {
    const t = this._ibpt();
    return t ? itens.map((it) => ({ ...it, tributos: percentuais(t, it.ncm, it.origem) ?? undefined })) : itens;
  }
  _gerar(entrada, numero, contingencia, cNF) {
    const m = X.montarNFCe(this._dados(entrada, numero, contingencia, cNF), this.aleatorio);
    const assinado = assinar(m.xml, 'infNFe', this.cert);
    const csc = this.config.csc;
    const urls = urlsDaUF(this.config.emitente.endereco.uf, this.ambiente, this.config.urls, !!csc?.token);
    const digest = /<DigestValue>([^<]+)<\/DigestValue>/.exec(assinado)?.[1];
    const qr = qrCode({ url: urls.qr, chave: m.chave, tpAmb: this.ambiente, tpEmis: m.tpEmis, dhEmi: m.dhEmi, vNF: m.vNF, cpf: entrada.cpf, csc, digest }, this.cert);
    const nfe = X.inserirSupl(assinado, qr, urls.chave);
    return { ...m, nfe, qrCode: qr, urlChave: urls.chave };
  }
  _base(entrada, g, numero) {
    return {
      chave: g.chave,
      numero,
      serie: this.serie,
      ambiente: this.ambiente,
      tp_emis: g.tpEmis,
      total: g.vNF,
      troco: g.troco,
      cpf: entrada.cpf || null,
      emitida_em: new Date(g.dhEmi).toISOString(),
      loja_id: entrada.loja_id,
      venda_id: entrada.venda_id ?? null,
      venda_chave: entrada.venda_chave ?? null,
      qr_code: g.qrCode,
      url_chave: g.urlChave,
      payload: entrada,
    };
  }
  _nfeProc(nfe, prot) {
    return `<nfeProc xmlns="${X.NS}" versao="4.00">${nfe}${prot.xml}</nfeProc>`;
  }

  // ===== enviar =====
  async _autorizar(nfe) {
    const ret = await S.chamar(this.transporte, this.ambiente, 'autorizar', X.lote(nfe, Date.now()));
    const lote = Number(S.texto(ret, 'cStat'));
    const prot = S.protocolo(ret);
    return { lote, motivoLote: S.texto(ret, 'xMotivo'), prot };
  }
  async _consultar(chave) {
    const ret = await S.chamar(this.transporte, this.ambiente, 'consultar', X.consSituacao(this.ambiente, chave));
    return { cStat: Number(S.texto(ret, 'cStat')), motivo: S.texto(ret, 'xMotivo'), prot: S.protocolo(ret) };
  }
  _resultado(base, nfe, r) {
    const p = r.prot;
    if (p && AUTORIZADA.includes(p.cStat))
      return { ...base, status: 'autorizada', protocolo: p.nProt, motivo: p.motivo, autorizada_em: p.dhRecbto, xml: this._nfeProc(nfe, p) };
    if (p && DENEGADA.includes(p.cStat)) return { ...base, status: 'denegada', protocolo: p.nProt, motivo: `${p.cStat} - ${p.motivo}`, xml: this._nfeProc(nfe, p) };
    const c = p ? p.cStat : r.lote;
    return { ...base, status: 'rejeitada', motivo: `${c} - ${p ? p.motivo : r.motivoLote}`, xml: nfe };
  }

  // venda → nota. Nunca lança erro por falta de internet: cai na contingência.
  async emitir(entrada, numeroFixo) {
    if (numeroFixo == null) X.montarNFCe(this._dados(entrada, 1), this.aleatorio); // dado faltando: avisa antes de gastar um número
    const numero = numeroFixo ?? this._proximoNumero();
    const g = this._gerar(entrada, numero);
    const base = this._base(entrada, g, numero);
    let duvida = false;
    try {
      const r = await this._autorizar(g.nfe);
      if (!PARALISADA.includes(r.lote)) return this._salvar(this._resultado(base, g.nfe, r));
    } catch (e) {
      if (!(e instanceof S.SemConexao)) {
        // o pedido pode ter chegado: pergunta antes de emitir outra com o mesmo número
        try {
          const c = await this._consultar(g.chave);
          if (c.prot && AUTORIZADA.includes(c.prot.cStat)) return this._salvar(this._resultado(base, g.nfe, c));
          duvida = c.cStat !== 217; // 217 = a SEFAZ não tem essa nota
        } catch {
          duvida = true;
        }
      }
    }
    // contingência: mesma numeração, outra chave (tpEmis 9), QR Code assinado; transmite em até 24 h
    const gc = this._gerar(entrada, numero, { dhCont: this.agora(), xJust: JUST_CONTINGENCIA }, g.cNF);
    return this._salvar({
      ...this._base(entrada, gc, numero),
      status: 'contingencia',
      motivo: 'Emitida sem internet: será transmitida quando a conexão voltar',
      xml: gc.nfe,
      ...(duvida ? { original: g.chave, xmlOriginal: g.nfe } : {}),
    });
  }

  // nota rejeitada: tenta de novo com os dados corrigidos, mesmo número
  async reemitir(chave, entradaNova) {
    const antiga = this.obter(chave);
    if (!antiga || antiga.status !== 'rejeitada') throw new Error('Só dá para emitir de novo uma nota rejeitada');
    if (antiga.ambiente !== this.ambiente) throw new Error('O ambiente mudou desde essa nota');
    // série trocada (ex.: o número já era de outro sistema, rejeição 539): sai com o próximo número da série nova
    const nova = await this.emitir({ ...antiga.payload, ...entradaNova }, antiga.serie === this.serie ? antiga.numero : undefined);
    if (nova.chave !== chave) fs.rmSync(this._arqNota(chave), { force: true });
    return { ...nova, substitui: nova.chave !== chave ? chave : undefined };
  }

  // manda as notas de contingência; para no primeiro sinal de que continua sem internet
  async transmitirPendentes() {
    const pendentes = this.listar()
      .filter((n) => n.status === 'contingencia')
      .reverse();
    const feitas = [];
    for (const n of pendentes) {
      let r;
      try {
        r = await this._autorizar(n.xml);
      } catch (e) {
        if (e instanceof S.SemConexao) break;
        continue;
      }
      if (PARALISADA.includes(r.lote)) break;
      const base = { ...n, xmlOriginal: undefined, original: undefined };
      let final;
      const c = r.prot?.cStat;
      if (c === 204) {
        // já tinha chegado antes: pega o protocolo
        const q = await this._consultar(n.chave).catch(() => null);
        final = q?.prot ? this._resultado(base, n.xml, q) : { ...n };
      } else if (c === 539 && n.original) {
        // a tentativa online tinha sido autorizada: ela vale; esta contingência não
        const q = await this._consultar(n.original).catch(() => null);
        if (q?.prot && AUTORIZADA.includes(q.prot.cStat)) {
          const orig = this._resultado({ ...base, chave: n.original, tp_emis: 1 }, n.xmlOriginal, q);
          this._salvar({ ...orig, motivo: 'Autorizada na hora da venda (a contingência foi descartada)' });
          final = { ...base, status: 'rejeitada', motivo: `Substituída pela nota ${n.original}, já autorizada` };
        } else final = this._resultado(base, n.xml, r);
      } else final = this._resultado(base, n.xml, r);
      // a contingência valeu e a tentativa online também foi autorizada: cancela a online por substituição
      if (final.status === 'autorizada' && n.original) {
        const q = await this._consultar(n.original).catch(() => null);
        if (q?.prot && AUTORIZADA.includes(q.prot.cStat)) {
          const ev = await this._evento({ chave: n.original, protocolo: q.prot.nProt, justificativa: 'Venda emitida em contingencia por falta de resposta da SEFAZ', substituta: n.chave }).catch(
            (e) => ({ erro: e.message }),
          );
          const orig = this._resultado({ ...base, chave: n.original, tp_emis: 1, qr_code: undefined, url_chave: undefined }, n.xmlOriginal, q);
          // guarda a original (o contador precisa do XML); se o cancelamento falhou, fica o aviso para cancelar à mão
          this._salvar(
            ev.erro
              ? { ...orig, motivo: `Duplicada da nota ${n.chave}: cancele esta (${ev.erro})` }
              : { ...orig, status: 'cancelada', motivo: `Cancelada por substituição: vale a nota ${n.chave}`, cancelada_em: this.agora().toISOString(), evento_xml: ev.xml },
          );
        }
      }
      feitas.push(this._salvar(final));
    }
    return feitas;
  }

  async _evento({ chave, protocolo, justificativa, substituta }) {
    const ev = X.eventoCancelamento({ tpAmb: this.ambiente, cnpj: this.config.emitente.cnpj, chave, protocolo, justificativa, quando: this.agora(), substituta });
    const assinado = assinar(ev.xml, 'infEvento', this.cert);
    const ret = await S.chamar(this.transporte, this.ambiente, 'evento', X.loteEvento(assinado, Date.now()));
    const re = S.primeiro(ret, 'retEvento');
    const cStat = Number(re ? S.texto(re, 'cStat') : S.texto(ret, 'cStat'));
    const motivo = re ? S.texto(re, 'xMotivo') : S.texto(ret, 'xMotivo');
    if (![135, 136, 155, 573].includes(cStat)) throw new Error(`A SEFAZ não aceitou o cancelamento: ${cStat} - ${motivo}`);
    return { cStat, motivo, xml: `<procEventoNFe xmlns="${X.NS}" versao="1.00">${assinado}${re ? re.toString() : ''}</procEventoNFe>` };
  }

  async cancelar(chave, justificativa) {
    const n = this.obter(chave);
    if (!n) throw new Error('Nota não encontrada neste computador');
    if (n.status === 'contingencia') throw new Error('Transmita a nota antes de cancelar (ela ainda não chegou à SEFAZ)');
    if (n.status !== 'autorizada') throw new Error('Só dá para cancelar nota autorizada');
    const ev = await this._evento({ chave, protocolo: n.protocolo, justificativa });
    return this._salvar({ ...n, status: 'cancelada', motivo: justificativa, cancelada_em: this.agora().toISOString(), evento_xml: ev.xml });
  }

  async inutilizar(inicio, fim, justificativa, serie = this.serie) {
    const ano = Number(X.dataHoraBR(this.agora()).slice(2, 4));
    const inut = X.inutilizacao({ tpAmb: this.ambiente, cnpj: this.config.emitente.cnpj, ano, serie, inicio, fim, justificativa });
    const assinado = assinar(inut.xml, 'infInut', this.cert);
    const ret = await S.chamar(this.transporte, this.ambiente, 'inutilizar', assinado);
    const cStat = Number(S.texto(ret, 'cStat'));
    if (cStat !== 102) throw new Error(`A SEFAZ não aceitou a inutilização: ${cStat} - ${S.texto(ret, 'xMotivo')}`);
    this.ajustarNumero(fim, serie);
    // o contador precisa do XML da inutilização junto com as notas do mês
    const pasta = path.join(this.pasta, 'inutilizacoes');
    fs.mkdirSync(pasta, { recursive: true });
    const r = S.primeiro(ret, 'retInutNFe');
    const mes = X.dataHoraBR(this.agora()).slice(0, 7);
    const xml = `<ProcInutNFe xmlns="${X.NS}" versao="4.00">${assinado}${r ? r.toString() : ''}</ProcInutNFe>`;
    fs.writeFileSync(path.join(pasta, `${mes}_amb${this.ambiente}_serie${serie}_${inicio}-${fim}.xml`), xml);
    // o XML vai junto para o banco: o contador baixa na Área do contador
    return { protocolo: S.texto(ret, 'nProt'), serie, inicio, fim, ambiente: this.ambiente, xml };
  }

  async status() {
    const ret = await S.chamar(this.transporte, this.ambiente, 'status', X.consStatus(this.ambiente));
    return { cStat: Number(S.texto(ret, 'cStat')), motivo: S.texto(ret, 'xMotivo') };
  }

  // XMLs do mês para o contador (notas e cancelamentos)
  exportar(destino, mes) {
    let n = 0;
    for (const nota of this.listar()) {
      // só o ambiente atual: nota de teste não vai para o contador
      if (nota.ambiente !== this.ambiente || !nota.emitida_em.startsWith(mes) || !['autorizada', 'cancelada', 'denegada'].includes(nota.status)) continue;
      fs.writeFileSync(path.join(destino, `${nota.chave}-nfce.xml`), nota.xml);
      if (nota.evento_xml) fs.writeFileSync(path.join(destino, `${nota.chave}-cancelamento.xml`), nota.evento_xml);
      n++;
    }
    const inut = path.join(this.pasta, 'inutilizacoes');
    for (const f of fs.existsSync(inut) ? fs.readdirSync(inut) : []) {
      if (!f.startsWith(`${mes}_amb${this.ambiente}_`) || !f.endsWith('.xml')) continue;
      fs.copyFileSync(path.join(inut, f), path.join(destino, `inutilizacao-${f.slice(mes.length + 6)}`));
      n++;
    }
    return n;
  }
}

module.exports = { Emissor, JUST_CONTINGENCIA };
