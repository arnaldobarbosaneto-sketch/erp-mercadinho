// Termos de uso e política de privacidade (LGPD). Mudou algo importante? Troque VERSAO_TERMOS: o cadastro grava a versão aceita.
import { PRODUTO } from '../src/features/erp/marca';
import { VERSAO_TERMOS } from '../src/features/erp/termos';

type Pagina = { arquivo: string; titulo: string; descricao: string; corpo: (raiz: string) => string; semCta?: boolean };

const secoes = (itens: [string, string][]) => itens.map(([t, c]) => `<h2>${t}</h2>\n${c}`).join('\n');
const contato = `pelo WhatsApp de atendimento <span data-whats hidden><a href="#" target="_blank" rel="noopener">(abrir conversa)</a></span>, pelo botão Ajuda dentro do sistema ou pelo formulário de contato deste site`;
const dataTexto = VERSAO_TERMOS.split('-').reverse().join('/');

export const paginaTermos: Pagina = {
  arquivo: 'termos.html',
  titulo: `Termos de uso | ${PRODUTO}`,
  descricao: `Regras de uso do ${PRODUTO}: planos por loja, pagamento, nota fiscal, seus dados e cancelamento.`,
  semCta: true,
  corpo: (raiz) => `<section class="abertura abertura-curta"><div class="largura estreita">
  <h1>Termos de uso</h1>
  <p class="lead">Versão de ${dataTexto}. Ao criar a conta, você concorda com estes termos e com a <a href="${raiz}privacidade.html">Política de privacidade</a>.</p>
</div></section>
<section class="secao texto-legal"><div class="largura estreita">
${secoes([
  ['1. O que é o serviço', `<p>O ${PRODUTO} é um sistema de gestão para lojas: caixa (PDV), estoque, fiado, financeiro, relatórios e, no plano com nota fiscal, emissão de NFC-e. Funciona pelo navegador, pelo app instalado no celular e pelo programa para Windows. O serviço é mantido por Arnaldo Barbosa Neto, em Natal/RN, que neste texto chamamos de "nós".</p>`],
  ['2. Sua conta', `<p>Quem cria a conta é o responsável pela loja e por tudo o que é feito nela, inclusive pelos funcionários que ele convida. Guarde sua senha e o PIN do aparelho; não os compartilhe. Para usar, você precisa ter 18 anos ou mais e informar dados verdadeiros.</p>`],
  ['3. Planos e pagamento', `<p>Criar a conta e cadastrar a loja não custa nada. Para vender, a loja escolhe um plano, e o caixa é liberado quando o pagamento é confirmado. Os planos e preços em vigor estão na página <a href="${raiz}planos.html">Planos</a>; o valor é cobrado por loja ativa na conta.</p>
<p>A mensalidade é paga antes, por Pix ou cartão, na página da InfinitePay, e o sistema libera quando o pagamento é confirmado. Se essa página não estiver disponível, pague por Pix, avise no sistema e nós confirmamos. Perto do vencimento o sistema avisa; depois do vencimento há um prazo de tolerância e, passado esse prazo, a conta fica só para consulta (dá para ver e exportar tudo, mas não vender) até o pagamento. Preços podem mudar com aviso de pelo menos 30 dias, e o período já pago não muda de preço.</p>`],
  ['4. Cancelamento', `<p>Não há fidelidade. Você pode parar de pagar ou pedir o cancelamento quando quiser; o período já pago continua liberado até o vencimento. Antes de sair, baixe o backup completo em Exportar. Podemos suspender a conta que descumprir estes termos ou usar o sistema para fraude, com aviso sempre que for possível.</p>`],
  ['5. Nota fiscal', `<p>A NFC-e é emitida pelo programa para Windows, com o certificado digital da própria loja, que fica guardado só no computador da loja. A loja é responsável pelo credenciamento na SEFAZ, pelo certificado, pelo CSC e pelos dados fiscais dos produtos (NCM, CEST, CSOSN, CFOP). O sistema sugere e confere formatos, mas quem responde pelos dados fiscais é a loja, com a orientação do seu contador. Os tributos aproximados do cupom vêm da tabela do IBPT que a loja importa. A Área do contador só é ligada pela loja, com uma senha que ela pode trocar ou desligar a qualquer momento.</p>`],
  ['6. Seus dados e os dos seus clientes', `<p>Os dados da loja (produtos, vendas, clientes, fiado, financeiro) são da loja. Nós os guardamos e processamos só para prestar o serviço, como explica a <a href="${raiz}privacidade.html">Política de privacidade</a>. Sobre os clientes que você cadastra, quem decide o que fazer com os dados é a loja: use-os só para a relação com o cliente e cadastre apenas o necessário.</p>`],
  ['7. Uso correto', `<p>Não é permitido usar o sistema para atividade ilegal, tentar acessar dados de outras lojas, sobrecarregar ou atacar o serviço, nem copiar ou revender o sistema.</p>`],
  ['8. Disponibilidade e limites', `<p>Trabalhamos para o sistema ficar no ar o tempo todo, e o caixa continua vendendo sem internet, mas pode haver interrupções por manutenção, falhas de internet ou dos serviços que usamos. Recomendamos baixar o backup em Exportar com frequência. Não respondemos por lucros cessantes ou danos indiretos, nem por problemas causados por dados informados errados, por equipamentos da loja ou por serviços de terceiros (SEFAZ, bancos, operadoras, WhatsApp). Isso não afasta os direitos que a lei garante a você.</p>`],
  ['9. Mudanças nestes termos', `<p>Se mudarmos algo importante, avisaremos no sistema antes de valer. A versão atual fica sempre nesta página.</p>`],
  ['10. Contato e foro', `<p>Fale com a gente ${contato}. Fica eleito o foro de Natal/RN, sem prejuízo do foro que a lei garanta a você.</p>`],
])}
</div></section>`,
};

export const paginaPrivacidade: Pagina = {
  arquivo: 'privacidade.html',
  titulo: `Política de privacidade | ${PRODUTO}`,
  descricao: `Como o ${PRODUTO} trata os dados da sua conta, da sua loja e dos seus clientes, conforme a LGPD.`,
  semCta: true,
  corpo: (raiz) => `<section class="abertura abertura-curta"><div class="largura estreita">
  <h1>Política de privacidade</h1>
  <p class="lead">Versão de ${dataTexto}. Como tratamos dados pessoais conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018). Leia também os <a href="${raiz}termos.html">Termos de uso</a>.</p>
</div></section>
<section class="secao texto-legal"><div class="largura estreita">
${secoes([
  ['1. Quem somos e qual o nosso papel', `<p>O ${PRODUTO} é mantido por Arnaldo Barbosa Neto, em Natal/RN, que também é o encarregado de dados (fale com ele ${contato}).</p>
<p>Para os dados da sua conta (seu nome, e-mail, WhatsApp e pagamentos), nós somos o <strong>controlador</strong>. Para os dados que a sua loja cadastra sobre os clientes dela, a <strong>loja é a controladora</strong> e nós somos o <strong>operador</strong>: tratamos esses dados só para fazer o sistema funcionar, conforme as instruções da loja.</p>`],
  ['2. Que dados tratamos', `<ul>
<li><strong>Conta:</strong> nome, usuário, e-mail, WhatsApp (opcional), ramo e nome da loja, data de aceite destes termos. A senha é guardada pelo serviço de login apenas de forma cifrada.</li>
<li><strong>Operação da loja:</strong> produtos, estoque, vendas, caixa, compras, fornecedores, contas, equipe (nome e, se a loja informar, salário, ponto e escala) e o registro de quem fez cada ação.</li>
<li><strong>Clientes da loja:</strong> o que a loja cadastrar: nome, telefone, aniversário, limite e anotações do fiado, pessoas autorizadas a comprar na conta e se o cliente aceita mensagens da loja; CPF na nota, só quando o cliente pede; avaliações que o cliente manda pelo link da loja.</li>
<li><strong>Notas fiscais:</strong> cópia dos XMLs (que podem ter o CPF do consumidor) para a loja ver em outro aparelho e o contador baixar.</li>
<li><strong>Site:</strong> nome, WhatsApp, loja, cidade e mensagem de quem preenche o formulário de contato.</li>
<li><strong>Tentativas de entrar:</strong> horário de cada senha errada, guardado por 2 dias, para bloquear quem tenta adivinhar.</li>
<li><strong>Área do contador:</strong> CNPJ digitado e horário de cada tentativa, para bloquear quem tenta adivinhar a senha.</li>
<li><strong>Erros do sistema:</strong> quando algo falha, a mensagem do erro, a tela, o aparelho e a conta, para corrigirmos o defeito; apagados depois de 60 dias.</li>
<li><strong>Aparelho:</strong> o sistema guarda no próprio aparelho o necessário para vender sem internet (produtos, carrinho e vendas ainda não enviadas) e, se você permitir, a inscrição para receber avisos. Não usamos cookies de propaganda nem de rastreamento.</li>
</ul>
<p>O certificado digital, a senha dele e o CSC da nota fiscal ficam só no computador da loja, cifrados, e não chegam até nós.</p>`],
  ['3. Para que usamos e com qual base legal', `<ul>
<li>Prestar o serviço que você contratou, inclusive suporte e cobrança da mensalidade (execução de contrato).</li>
<li>Guardar e enviar notas fiscais e registros que a lei exige da loja (cumprimento de obrigação legal ou regulatória).</li>
<li>Proteger contas e o sistema: registro de ações, limite de tentativas, cópias de segurança (legítimo interesse).</li>
<li>Responder quem pede contato pelo site (consentimento, que pode ser retirado a qualquer momento).</li>
</ul>
<p>Não vendemos dados e não usamos os dados dos clientes da sua loja para nada além do sistema. Nós nunca mandamos mensagens a eles; as mensagens de cobrança, aniversário e ofertas saem do WhatsApp da própria loja, quando ela decide mandar.</p>`],
  ['4. Com quem compartilhamos', `<ul>
<li><strong>Supabase:</strong> banco de dados e login. Os servidores podem ficar fora do Brasil; a transferência segue as garantias contratuais do fornecedor, como permite a LGPD.</li>
<li><strong>GitHub:</strong> hospeda as páginas do sistema e as atualizações do programa para Windows; não recebe os dados da loja.</li>
<li><strong>SEFAZ:</strong> recebe as notas fiscais que a loja emite, direto do computador da loja.</li>
<li><strong>InfinitePay:</strong> quando você paga a mensalidade, a página de pagamento é dela e recebe os dados que você digitar lá. Nós recebemos só a confirmação e o valor; não vemos os dados do cartão.</li>
<li><strong>CNPJá:</strong> quando você toca em Buscar no cadastro, recebe só o CNPJ ou o CEP digitado e devolve os dados públicos da empresa ou do endereço.</li>
<li><strong>Acesso remoto do suporte:</strong> só acontece quando você pede e toca em Permitir, e termina quando você toca em Encerrar. No celular, o suporte vê e usa só o Ecila, sem as senhas; no computador, pode ver e usar a tela, se você deixar. A imagem vai cifrada do seu aparelho para o do suporte e não é gravada. Quando a internet bloqueia a ligação direta, ela passa, ainda cifrada, por um servidor da Cloudflare. Fica registrado apenas o pedido, com a data e a hora. Para um computador achar o outro, usamos servidores do Google e da Cloudflare, que recebem o endereço de internet (IP).</li>
<li><strong>Google Fonts:</strong> fornece a letra das páginas e recebe o endereço de internet de quem as abre.</li>
<li><strong>WhatsApp:</strong> quando você toca para mandar uma mensagem (cobrança, comprovante, senha do contador), ela sai pelo seu próprio WhatsApp.</li>
<li>Autoridades, só quando a lei ou uma ordem judicial obrigar.</li>
</ul>`],
  ['5. Por quanto tempo guardamos', `<p>Enquanto a conta existir. Se você pedir a exclusão, apagamos os dados da conta e da loja em até 30 dias, menos o que formos obrigados por lei a guardar. As cópias de segurança automáticas são cifradas e apagadas sozinhas em até 30 dias. Lembre-se: a loja tem o dever de guardar os XMLs das notas fiscais pelo prazo da legislação fiscal; baixe-os antes de pedir a exclusão.</p>`],
  ['6. Como protegemos', `<p>Conexões cifradas (HTTPS), separação dos dados de cada loja no próprio banco, permissões por função (dono e caixa), PIN opcional no aparelho, registro de quem fez o quê, senha do contador guardada cifrada e com limite de tentativas, e cópias de segurança cifradas. Se acontecer um incidente de segurança que possa trazer risco, avisaremos as lojas afetadas e a ANPD, como manda a lei.</p>`],
  ['7. Seus direitos', `<p>Você pode pedir: confirmação de que tratamos seus dados, acesso, correção, anonimização ou exclusão de dados desnecessários, portabilidade (o backup completo em Exportar já entrega tudo em planilhas), informação sobre com quem compartilhamos, e retirar um consentimento. Peça ${contato}; respondemos em até 15 dias. Clientes de uma loja devem falar primeiro com a loja, que é a controladora desses dados; nós ajudamos a loja a atender. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</p>`],
  ['8. Mudanças', `<p>Se mudarmos esta política de forma importante, avisaremos no sistema. A versão atual fica sempre nesta página.</p>`],
])}
</div></section>`,
};
