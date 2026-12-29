// Páginas públicas: preços e WhatsApp vindos do Painel do sistema, e o formulário de interesse.
(function () {
  const raiz = document.querySelector('script[src*="site.js"]').getAttribute('src').replace(/site\.js.*/, '');
  const carregar = new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = `${raiz}site-config.js`;
    s.onload = ok;
    s.onerror = falha;
    document.head.appendChild(s);
  });
  const rpc = (nome, corpo) =>
    carregar.then(() =>
      fetch(`${window.ECILA.url}/rest/v1/rpc/${nome}`, {
        method: 'POST',
        headers: { apikey: window.ECILA.chave, 'Content-Type': 'application/json' },
        body: JSON.stringify(corpo || {}),
      }).then(async (r) => {
        const dados = await r.json().catch(() => null);
        if (!r.ok) throw new Error((dados && dados.message) || 'Não foi possível enviar agora');
        return dados;
      }),
    );
  const real = (n) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  rpc('site_publico')
    .then((d) => {
      if (!d) return;
      document.querySelectorAll('[data-dias]').forEach((e) => (e.textContent = d.dias_teste));
      const caixa = document.querySelector('[data-planos]');
      if (caixa) {
        caixa.innerHTML = d.planos.length
          ? d.planos
              .map(
                (p) => `<article class="plano"><h3>${esc(p.nome)}</h3>
                <p class="preco">${real(p.preco)} <small>por mês, por loja</small></p>
                <p class="lojas">${p.nfce ? 'Caixa, estoque, fiado e nota fiscal (NFC-e)' : 'Caixa, estoque e fiado, sem nota fiscal'}</p>
                <a class="botao" href="${raiz}#/auth?criar=1">Testar grátis</a></article>`,
              )
              .join('')
          : '<p class="carregando">Fale com a gente para saber os valores.</p>';
      }
      if (d.whatsapp) {
        const link = `https://wa.me/55${d.whatsapp}?text=${encodeURIComponent('Olá! Vi o site da Ecila Sistemas e quero saber mais.')}`;
        document.querySelectorAll('[data-whats] a, [data-whats-flutuante]').forEach((a) => (a.href = link));
        document.querySelectorAll('[data-whats], [data-whats-flutuante]').forEach((e) => (e.hidden = false));
      }
    })
    .catch(() => {
      const caixa = document.querySelector('[data-planos]');
      if (caixa) caixa.innerHTML = '<p class="carregando">Não deu para carregar os preços agora. Tente de novo em instantes.</p>';
    });

  document.querySelectorAll('[data-contato]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const aviso = form.querySelector('.aviso');
      const botao = form.querySelector('button');
      const dados = Object.fromEntries(new FormData(form));
      if (String(dados.telefone).replace(/\D/g, '').length < 10) {
        aviso.className = 'aviso erro';
        aviso.textContent = 'Informe o WhatsApp com DDD.';
        return;
      }
      botao.disabled = true;
      aviso.className = 'aviso';
      aviso.textContent = 'Enviando…';
      rpc('registrar_interesse', { p: dados })
        .then(() => {
          form.reset();
          aviso.className = 'aviso ok';
          aviso.textContent = 'Recebido! Vamos chamar você no WhatsApp.';
        })
        .catch((erro) => {
          aviso.className = 'aviso erro';
          aviso.textContent = erro.message;
        })
        .finally(() => (botao.disabled = false));
    });
  });

  // a venda de mentira da página inicial
  const balcao = document.querySelector('[data-balcao]');
  if (balcao) {
    const lista = balcao.querySelector('[data-itens]');
    const total = balcao.querySelector('[data-total]');
    const produtos = [...balcao.querySelectorAll('[data-preco]')];
    const qtd = new Map(produtos.map((b) => [b, Number(b.dataset.qtd || 0)]));
    const num = (n) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const soma = () => produtos.reduce((t, b) => t + Math.round(b.dataset.preco * 100) * qtd.get(b), 0) / 100;
    const recado = (classe, texto) => (lista.innerHTML = `<li class="${classe}">${texto}</li>`);
    const mostrar = () => {
      total.textContent = `R$ ${num(soma())}`;
      const linhas = produtos.filter((b) => qtd.get(b));
      if (!linhas.length) return recado('vazio', 'Caixa livre. Toque num produto para começar.');
      lista.innerHTML = linhas
        .map((b) => `<li><span>${esc(b.textContent)}</span><span>${qtd.get(b)} x ${num(Number(b.dataset.preco))}</span><b>${num((Math.round(b.dataset.preco * 100) * qtd.get(b)) / 100)}</b></li>`)
        .join('');
    };
    const limpar = () => produtos.forEach((b) => qtd.set(b, 0));
    produtos.forEach((b) =>
      b.addEventListener('click', () => {
        qtd.set(b, qtd.get(b) + 1);
        mostrar();
      }),
    );
    balcao.querySelector('[data-limpar]').addEventListener('click', () => (limpar(), mostrar()));
    balcao.querySelector('[data-finalizar]').addEventListener('click', () => {
      const valor = soma();
      if (!valor) return mostrar();
      limpar();
      recado('pronto', `Venda de R$ ${num(valor)} concluída. No sistema de verdade, a nota sairia agora na impressora.`);
    });
  }
})();
