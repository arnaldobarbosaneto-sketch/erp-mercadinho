// Páginas públicas do site (Recursos, Planos, Perguntas e uma por ramo), geradas em HTML puro no build:
// o Google lê sem rodar o sistema, e o sistema continua no mesmo endereço (index.html).
import type { Plugin } from 'vite';
import { segmentos, type Segmento } from '../src/features/erp/segmentos';
import { PRODUTO, SITE_URL } from '../src/features/erp/marca';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../src/config';

type Pagina = { arquivo: string; titulo: string; descricao: string; corpo: (raiz: string) => string };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const real = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// o que cada ramo ganha, em palavras do dono da loja (só o que o sistema já faz)
const destaques: Record<Segmento, string[]> = {
  mercadinho: [
    'Bipou, entrou no carrinho: leitor de código de barras e mais de 40 mil produtos já cadastrados com nome e código de barras.',
    'Fiado com limite por cliente e cobrança pronta para mandar no WhatsApp.',
    'Sugestão de compra pelo que mais sai e aviso de produto perto da validade.',
  ],
  padaria: [
    'Pão francês por quilo direto da balança, sem digitar peso.',
    'Venda rápida na tela de botões, com os produtos do balcão sempre à mão.',
    'Lucro de cada item, para saber se o bolo e o salgado estão pagando a conta.',
  ],
  acougue: [
    'Balança ligada no computador (Toledo, Filizola, Urano) ou etiqueta com código de barras da balança.',
    'Preço por quilo e por peça, com promoção do dia e preço de atacado.',
    'Perda e quebra registradas no estoque, para a conta fechar no fim do mês.',
  ],
  bebidas: [
    'Tabela de preço de atacado para bares e revendedores: na venda para esses clientes o preço muda sozinho.',
    'Estoque baixo avisado antes do fim de semana, com sugestão do que comprar.',
    'Vários caixas e celulares vendendo ao mesmo tempo, mesmo com a internet caindo.',
  ],
  roupas: [
    'Venda no crédito, débito, Pix ou dinheiro, com devolução registrada no histórico do cliente.',
    'Cadastro de clientes com aniversário e mensagem pronta no WhatsApp.',
    'Promoções por período, como liquidação de fim de estação.',
  ],
  lanchonete: [
    'Tela de botões grandes para vender lanche e bebida em poucos toques.',
    'Pix com QR code na tela do caixa e troco calculado.',
    'Custo de cada item para acompanhar o lucro do cardápio.',
  ],
  petshop: [
    'Ração a granel vendida por quilo direto da balança.',
    'Cadastro de clientes com histórico de compras e fiado com limite.',
    'Aviso de validade e estoque baixo de ração e medicamentos.',
  ],
};

const recursos: [string, string][] = [
  ['Caixa rápido', 'Leitor de código de barras, balança, Pix com QR code, cartão e troco calculado. Funciona no computador e no celular.'],
  ['Continua vendendo sem internet', 'Se a internet cair, o caixa segue vendendo e manda tudo sozinho quando ela voltar.'],
  ['Nota fiscal (NFC-e)', 'Emitida direto na SEFAZ pelo programa do Windows, sem custo por nota. Sem internet, sai em contingência e vai depois.'],
  ['Fiado sob controle', 'Limite por cliente, extrato do que cada um deve e cobrança pronta para o WhatsApp.'],
  ['Estoque e compras', 'Entrada de mercadoria, inventário, validade, estoque baixo e sugestão do que comprar.'],
  ['Painel e financeiro', 'Faturamento, lucro, ticket médio, contas a pagar e a receber, e resumo da semana no WhatsApp.'],
  ['Preços e promoções', 'Promoção por período, leve 3 pague 2, tabela de atacado por cliente e etiquetas de gôndola para imprimir.'],
  ['Equipe', 'Cada funcionário com seu acesso: o caixa vende, só o dono vê lucro e mexe em preço.'],
  ['Mais de uma loja', 'Estoque e vendas de cada loja separados, com o resultado de todas juntas no painel.'],
  ['Área do contador', 'O contador entra com o CNPJ da loja e uma senha e baixa sozinho os XMLs das notas do mês. Vendas, compras e contas também saem prontas para mandar.'],
];

const perguntas: [string, string][] = [
  ['Preciso de internet para vender?', 'Não. Se a internet cair, o caixa continua vendendo e guarda as vendas no aparelho. Quando a conexão volta, tudo é enviado sozinho. A nota fiscal sai em contingência e é transmitida depois.'],
  ['O sistema emite nota fiscal?', 'Sim, a NFC-e (cupom fiscal eletrônico), direto na SEFAZ pelo programa do Windows, sem cobrança por nota. Está no plano PDV + Nota fiscal. A loja precisa do certificado digital A1 e de estar credenciada para NFC-e na SEFAZ do estado. Hoje a emissão está em uso no Rio Grande do Norte; para outros estados, fale com a gente.'],
  ['Funciona no celular?', 'Sim. O dono acompanha vendas, estoque e fiado pelo celular, e dá para vender por ele também, usando a câmera como leitor de código de barras. Pode ser instalado como aplicativo na tela inicial.'],
  ['Que equipamentos eu preciso?', 'Um computador com Windows ou um celular. Leitor de código de barras USB, impressora térmica de cupom e balança (Toledo, Filizola, Urano ou com etiqueta de código de barras) são opcionais.'],
  ['Como funciona o teste grátis?', 'Você cria a conta, escolhe o ramo da loja e usa tudo por {dias} dias, sem cartão de crédito. Depois escolhe um plano.'],
  ['Como eu pago a mensalidade?', 'Por Pix, dentro do próprio sistema, em Ajustes → Assinatura. Dá para pagar 1, 3, 6 ou 12 meses de uma vez.'],
  ['E se eu atrasar?', 'O sistema avisa alguns dias antes de vencer. Depois do vencimento ainda há um prazo com aviso; passado esse prazo, fica só para consulta até o pagamento ser confirmado. Uma venda em andamento nunca é interrompida.'],
  ['Posso levar meus dados se sair?', 'Sim. Em Exportar e backup você baixa produtos, clientes, vendas e financeiro em planilha a qualquer momento.'],
  ['Já tenho produtos cadastrados em outro sistema. Perco tudo?', 'Não. Dá para importar produtos, clientes, fornecedores e o fiado de uma planilha, e o sistema já vem com mais de 40 mil produtos com nome e código de barras.'],
  ['Tenho mais de uma loja. Serve?', 'Serve. Todas as lojas ficam na mesma conta, cada uma com seu estoque e caixa, e o painel mostra o resultado de todas. A mensalidade é por loja.'],
];

const nav = (raiz: string, ativo: string) => {
  const link = (href: string, nome: string) => `<a href="${raiz}${href}"${ativo === href ? ' aria-current="page"' : ''}>${nome}</a>`;
  return `<header class="topo"><div class="largura topo-linha">
  <a class="logo" href="${raiz}recursos.html" aria-label="${PRODUTO}: início"><img src="${raiz}marca/ecila-sistemas.png" alt="${PRODUTO}" width="150" height="45"></a>
  <nav aria-label="Site">${link('recursos.html', 'Recursos')}${link('ramos/mercadinho.html', 'Ramos')}${link('planos.html', 'Planos')}${link('perguntas.html', 'Perguntas')}</nav>
  <div class="topo-acoes"><a class="entrar" href="${raiz}#/auth">Entrar</a><a class="botao" href="${raiz}#/auth?criar=1">Testar grátis</a></div>
</div></header>`;
};

// o cupom é a cara do balcão: cada ramo mostra os próprios produtos
function cupom(s: Segmento) {
  const itens = segmentos[s].exemplos.slice(0, 5).map(([nome, , un, preco]) => ({ nome, un, qtd: un === 'KG' ? 0.5 : 1, preco }));
  const total = itens.reduce((t, i) => t + Math.round(i.qtd * i.preco * 100) / 100, 0);
  return `<div class="cupom-palco"><figure class="cupom" aria-label="Exemplo de cupom de venda">
  <p class="cupom-loja">${esc(segmentos[s].nome.toUpperCase())} DO BAIRRO</p>
  <p class="cupom-sub">Documento Auxiliar da NFC-e</p>
  <ol>${itens
    .map((i) => `<li><span>${esc(i.nome)}</span><span>${i.un === 'KG' ? '0,500 kg' : '1 UN'} x ${real(i.preco)}</span><b>${real(Math.round(i.qtd * i.preco * 100) / 100)}</b></li>`)
    .join('')}</ol>
  <p class="cupom-total"><span>TOTAL R$</span><b>${real(total)}</b></p>
  <p class="cupom-pag"><span>Pix</span><span>${real(total)}</span></p>
  <p class="cupom-ok">NFC-e autorizada</p>
</figure></div>`;
}

const ctaFinal = (raiz: string) => `<section class="faixa-cta"><div class="largura cta-grade">
  <div>
    <h2>Teste na sua loja por <span data-dias>14</span> dias</h2>
    <p>Sem cartão de crédito. Você cria a conta, escolhe o ramo e já sai vendendo.</p>
    <p><a class="botao botao-claro" href="${raiz}#/auth?criar=1">Criar minha conta</a></p>
    <p class="whats" data-whats hidden><a href="#" target="_blank" rel="noopener">Prefere conversar? Chame no WhatsApp</a></p>
  </div>
  <form class="contato" data-contato>
    <h3>Quero que me liguem</h3>
    <label>Seu nome<input name="nome" required minlength="2" maxlength="80" autocomplete="name"></label>
    <label>WhatsApp com DDD<input name="telefone" required inputmode="tel" autocomplete="tel" placeholder="(84) 99999-0000"></label>
    <div class="dupla"><label>Nome da loja<input name="loja" maxlength="80"></label><label>Cidade<input name="cidade" maxlength="60" autocomplete="address-level2"></label></div>
    <label>Ramo<select name="ramo"><option value="">Escolha</option>${(Object.keys(segmentos) as Segmento[]).map((s) => `<option value="${s}">${esc(segmentos[s].nome)}</option>`).join('')}</select></label>
    <button class="botao" type="submit">Enviar</button>
    <p class="aviso" role="status" aria-live="polite"></p>
  </form>
</div></section>`;

const rodape = (raiz: string) => `<footer class="rodape"><div class="largura rodape-linha">
  <p>© ${new Date().getFullYear()} ${PRODUTO}. Sistema de gestão para o comércio do bairro. <a href="${raiz}#/contador">Área do contador</a></p>
  <nav aria-label="Ramos">${(Object.keys(segmentos) as Segmento[]).map((s) => `<a href="${raiz}ramos/${s}.html">${esc(segmentos[s].nome)}</a>`).join('')}</nav>
</div></footer>
<a class="whats-flutuante" data-whats-flutuante hidden href="#" target="_blank" rel="noopener" aria-label="Conversar no WhatsApp">
  <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.6 0-3.1-.4-4.4-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 2s.8 2.3 1 2.5c.1.2 1.7 2.6 4.1 3.6 1.5.7 2.1.7 2.9.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>
</a>`;

function documento(p: Pagina, raiz: string, ativo: string) {
  const url = `${SITE_URL}${p.arquivo}`;
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.titulo)}</title>
<meta name="description" content="${esc(p.descricao)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(p.titulo)}"><meta property="og:description" content="${esc(p.descricao)}">
<meta property="og:url" content="${url}"><meta property="og:image" content="${SITE_URL}vitrine/painel.jpg"><meta property="og:locale" content="pt_BR">
<meta name="theme-color" content="#0B1F44">
<link rel="icon" href="${raiz}icons/icon-192.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${raiz}site.css">
</head>
<body>
<a class="pular" href="#conteudo">Pular para o conteúdo</a>
${nav(raiz, ativo)}
<main id="conteudo">
${p.corpo(raiz)}
${ctaFinal(raiz)}
</main>
${rodape(raiz)}
<script src="${raiz}site.js" defer></script>
</body>
</html>
`;
}

const paginaRecursos: Pagina = {
  arquivo: 'recursos.html',
  titulo: `${PRODUTO}: caixa, estoque, fiado e nota fiscal para o comércio do bairro`,
  descricao: 'Sistema de gestão para mercadinho, padaria, açougue, depósito de bebidas e outros comércios: caixa que funciona sem internet, fiado, estoque e NFC-e.',
  corpo: (raiz) => `<section class="abertura"><div class="largura abertura-grade">
  <div>
    <h1>O caixa, o estoque e o fiado da sua loja num lugar só</h1>
    <p class="lead">Feito para o comércio do bairro. Funciona no computador do caixa e no celular do dono, emite nota fiscal e continua vendendo quando a internet cai.</p>
    <p class="acoes"><a class="botao" href="${raiz}#/auth?criar=1">Testar grátis</a><a class="secundario" href="${raiz}planos.html">Ver planos</a></p>
  </div>
  ${cupom('mercadinho')}
</div></section>
<section class="secao"><div class="largura">
  <h2>Tudo o que a loja usa no dia a dia</h2>
  <dl class="lista-recursos">${recursos.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl>
</div></section>
<section class="secao secao-cinza"><div class="largura">
  <h2>Do jeito do seu ramo</h2>
  <p class="lead">No cadastro você escolhe o ramo e o sistema já vem com o menu, a tela de venda e produtos de exemplo certos para ele.</p>
  <ul class="ramos">${(Object.keys(segmentos) as Segmento[])
    .map((s) => `<li><a href="${raiz}ramos/${s}.html"><b>${esc(segmentos[s].nome)}</b><span>${esc(segmentos[s].descricao)}</span></a></li>`)
    .join('')}</ul>
</div></section>
<section class="secao"><div class="largura telas">
  <img src="${raiz}vitrine/caixa.jpg" alt="Tela de venda do sistema com o carrinho e o total a pagar" width="1600" height="960" loading="lazy">
  <img src="${raiz}vitrine/celular.jpg" alt="Sistema aberto no celular" width="390" height="844" loading="lazy">
</div></section>`,
};

const paginaPlanos: Pagina = {
  arquivo: 'planos.html',
  titulo: `Planos e preços | ${PRODUTO}`,
  descricao: 'Dois planos por loja: só o PDV, ou PDV com nota fiscal. Mensalidade paga por Pix, com teste grátis sem cartão.',
  corpo: (raiz) => `<section class="abertura abertura-curta"><div class="largura">
  <h1>Dois planos, preço por loja</h1>
  <p class="lead">Os dois planos têm caixa, estoque, fiado, relatórios e o app no celular. O que muda é a nota fiscal. O preço é por loja, pago por Pix, sem fidelidade. No teste grátis vale tudo, inclusive a nota.</p>
</div></section>
<section class="secao"><div class="largura">
  <div class="planos" data-planos><p class="carregando">Carregando os planos…</p></div>
  <ul class="incluso">
    <li>Teste grátis de <span data-dias>14</span> dias, sem cartão</li><li>Caixa no computador e no celular</li><li>Funciona sem internet</li>
    <li>Nota fiscal sem custo por nota</li><li>Fiado, estoque e financeiro</li><li>Funcionários sem custo extra</li>
  </ul>
  <p class="nota-pe">Nota fiscal: a loja precisa do próprio certificado digital A1. <a href="${raiz}perguntas.html">Veja as perguntas frequentes</a>.</p>
</div></section>`,
};

const paginaPerguntas: Pagina = {
  arquivo: 'perguntas.html',
  titulo: `Perguntas frequentes | ${PRODUTO}`,
  descricao: 'Internet, nota fiscal, equipamentos, teste grátis, pagamento e seus dados: as dúvidas mais comuns sobre o sistema.',
  corpo: () => `<section class="abertura abertura-curta"><div class="largura">
  <h1>Perguntas frequentes</h1>
  <p class="lead">Não achou sua dúvida? Mande pelo formulário no fim da página.</p>
</div></section>
<section class="secao"><div class="largura estreita">
  ${perguntas.map(([q, r]) => `<details><summary>${q}</summary><p>${r.replace('{dias}', '<span data-dias>14</span>')}</p></details>`).join('\n  ')}
</div></section>
<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: perguntas.map(([q, r]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: r.replace('{dias}', '14') } })),
  })}</script>`,
};

const paginasRamo: Pagina[] = (Object.keys(segmentos) as Segmento[]).map((s) => {
  const g = segmentos[s];
  return {
    arquivo: `ramos/${s}.html`,
    titulo: `Sistema para ${g.nome.toLowerCase()} | ${PRODUTO}`,
    descricao: `Caixa, estoque, fiado e nota fiscal para ${g.descricao.toLowerCase()}. Funciona no computador e no celular, mesmo sem internet.`,
    corpo: (raiz) => `<section class="abertura"><div class="largura abertura-grade">
  <div>
    <p class="ramo-nome">${esc(g.nome)}</p>
    <h1>Sistema para ${esc(g.nome.toLowerCase())}</h1>
    <p class="lead">${esc(g.descricao)}. O sistema já vem com o menu, a tela de venda e produtos de exemplo do seu ramo.</p>
    <p class="acoes"><a class="botao" href="${raiz}#/auth?criar=${s}">Testar grátis para ${esc(g.nome.toLowerCase())}</a><a class="secundario" href="${raiz}planos.html">Ver planos</a></p>
  </div>
  ${cupom(s)}
</div></section>
<section class="secao"><div class="largura">
  <h2>O que muda na sua loja</h2>
  <ul class="destaques">${destaques[s].map((d) => `<li>${esc(d)}</li>`).join('')}</ul>
  ${g.emBreve ? `<p class="em-breve"><b>Em breve:</b> ${esc(g.emBreve)}.</p>` : ''}
</div></section>
<section class="secao secao-cinza"><div class="largura">
  <h2>E tudo o que toda loja usa</h2>
  <dl class="lista-recursos">${recursos.slice(0, 6).map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl>
  <p><a class="secundario" href="${raiz}recursos.html">Todos os recursos</a></p>
</div></section>
<nav class="outros-ramos largura" aria-label="Outros ramos"><span>Outros ramos:</span>${(Object.keys(segmentos) as Segmento[])
      .filter((o) => o !== s)
      .map((o) => `<a href="${raiz}ramos/${o}.html">${esc(segmentos[o].nome)}</a>`)
      .join('')}</nav>`,
  };
});

export const paginas = [paginaRecursos, paginaPlanos, paginaPerguntas, ...paginasRamo];

export function siteEstatico(): Plugin {
  return {
    name: 'site-estatico',
    apply: 'build',
    generateBundle() {
      for (const p of paginas) {
        const raiz = p.arquivo.includes('/') ? '../' : './';
        const ativo = p.arquivo.startsWith('ramos/') ? 'ramos/mercadinho.html' : p.arquivo;
        this.emitFile({ type: 'asset', fileName: p.arquivo, source: documento(p, raiz, ativo) });
      }
      // o script das páginas precisa do endereço do banco (a chave pública é feita para ficar no navegador)
      this.emitFile({ type: 'asset', fileName: 'site-config.js', source: `window.ECILA=${JSON.stringify({ url: SUPABASE_URL, chave: SUPABASE_PUBLISHABLE_KEY })};\n` });
      const urls = ['', ...paginas.map((p) => p.arquivo)].map((a) => `<url><loc>${SITE_URL}${a}</loc></url>`).join('');
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n` });
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}sitemap.xml\n` });
    },
  };
}
