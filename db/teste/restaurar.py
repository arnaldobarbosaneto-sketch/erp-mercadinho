"""Restaura a cópia num Supabase vazio com os comandos de db/BACKUP.md e confere se voltou igual.
Uso: restaurar.py banco.dump local.env   (local.env = `supabase status -o env`)
O registro do GitHub é público: aqui só saem nomes de tabelas e "igual"/"diferente", nunca dados."""
import collections, hashlib, json, re, subprocess, sys, urllib.error, urllib.request

DUMP = sys.argv[1]
ENV = dict(l.strip().split('=', 1) for l in open(sys.argv[2]) if '=' in l)
DB, API, ANON = ENV['DB_URL'], ENV['API_URL'], ENV['ANON_KEY']
falhas = []


def confere(ok, nome):
    print('OK    ' if ok else 'FALHOU', nome)
    if not ok:
        falhas.append(nome)


def limpo(texto):  # só as linhas de erro, sem e-mail nem número comprido; DETAIL e CONTEXT podem ter dados
    linhas = [l for l in texto.splitlines() if 'error:' in l.lower()]
    return [re.sub(r'\d{5,}', '#', re.sub(r'\S+@\S+', '@', l))[:300] for l in linhas]


def sql(cmd):
    r = subprocess.run(['psql', DB, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-c', cmd], capture_output=True, text=True)
    if r.returncode:
        print('\n'.join(limpo(r.stderr)))
        raise SystemExit('psql falhou')
    return r.stdout.strip()


# os comandos saem do próprio manual: se ele estiver errado, o teste falha
manual = open('db/BACKUP.md').read()
blocos = re.findall(r'^```\n(.*?)^```', manual[manual.index('## Restaurar'):], re.S | re.M)
antes, restaurar, depois = blocos[0], blocos[1], blocos[2]
sql(antes)
for linha in restaurar.strip().splitlines():
    r = subprocess.run(linha.replace('NOVO_BANCO', DB).replace('banco.dump', DUMP), shell=True, capture_output=True, text=True)
    erros = [e for e in limpo(r.stderr) if not re.search(r'schema "(public|bi)" already exists|permission denied to change default privileges', e)]
    print(f'--- {linha.split(" -d ")[0]}: {len(erros)} erro(s)')
    print('\n'.join(erros[:40]))
    if erros:
        falhas.append(linha.split(' -d ')[0])
sql(depois)


def texto(dump, *args):
    return subprocess.run(['pg_restore', *args, '-f', '-', dump], capture_output=True, text=True, check=True).stdout


def dados(dump):  # tabela -> (colunas, linhas), e sequências -> valor
    tabelas, seq, atual = {}, {}, None
    for l in texto(dump, '--data-only').split('\n'):
        if atual:
            if l == '\\.':
                atual = None
            else:
                tabelas[atual][1].append(l.split('\t'))
        elif m := re.match(r'COPY (\S+) \((.*)\) FROM stdin;', l):
            atual = m[1]
            tabelas[atual] = (m[2].split(', '), [])
        elif m := re.match(r"SELECT pg_catalog\.setval\('(\S+)', (.*)\);", l):
            seq[m[1]] = m[2]
    return tabelas, seq


subprocess.run(['pg_dump', DB, '--format=custom', '--no-owner', '--schema=public', '--schema=auth', '--schema=bi', '--file=volta.dump'], check=True)
(a, sa), (b, sb) = dados(DUMP), dados('volta.dump')
CONTAS = ('auth.users', 'auth.identities')  # o resto do auth é sessão aberta e controle interno: não vale no banco novo


def resumo(colunas, linhas, so):  # nas contas (auth) a ordem das colunas pode mudar com a versão do Supabase
    pos = [colunas.index(c) for c in so]
    return collections.Counter(hashlib.md5('\t'.join(l[p] for p in pos).encode()).hexdigest() for l in linhas)


iguais = 0
for t, (colunas, linhas) in sorted(a.items()):
    if t.startswith('auth.') and t not in CONTAS:
        continue
    cb, lb = b.get(t, ([], []))
    faltam = [c for c in colunas if c not in cb]
    if faltam and linhas:
        confere(False, f'{t}: faltam as colunas {", ".join(faltam)}')
    elif faltam:
        print('aviso ', t, 'não existe neste Supabase, e está vazia na cópia')
    elif resumo(colunas, linhas, colunas) == resumo(cb, lb, colunas):
        iguais += 1
    else:
        confere(False, f'{t}: conteúdo diferente ({"voltou vazia" if not lb else "faltam linhas" if len(lb) < len(linhas) else "linhas diferentes"})')
com_foto = sum(l[a['public.produtos'][0].index('foto_url')] != '\\N' for l in a['public.produtos'][1])
print(f'aviso  {com_foto} produto(s) com foto, que a cópia do banco não traz')
confere(iguais > 50, f'{iguais} tabelas voltaram idênticas, linha por linha')
for t in ('public.lojas', 'public.produtos', 'public.vendas', 'public.venda_itens', 'public.clientes', 'public.notas_fiscais', 'auth.users'):
    confere(bool(a.get(t, (0, []))[1]), f'{t} tem dados na cópia')
difseq = [s for s in sa if s.startswith(('public.', 'bi.')) and sa[s] != sb.get(s)]
confere(not difseq, 'numeração automática continua de onde parou' + (f' ({", ".join(difseq)})' if difseq else ''))


def estrutura(dump):
    s = texto(dump, '--schema-only', '--no-owner', '--schema=public', '--schema=bi')
    return collections.Counter(l for l in s.splitlines() if l.strip() and not l.startswith(('--', '\\')))


ea, eb = estrutura(DUMP), estrutura('volta.dump')
faltou, sobrou = list((ea - eb).elements()), list((eb - ea).elements())
confere(not faltou and not sobrou, 'tabelas, funções, regras de acesso e permissões iguais')
for l in faltou[:25]:
    print('   faltou:', l[:200])
for l in sobrou[:25]:
    print('   sobrou:', l[:200])


def http(caminho, corpo=None, token=None):
    req = urllib.request.Request(API + caminho, data=json.dumps(corpo).encode() if corpo is not None else None,
                                 headers={'apikey': ANON, 'Authorization': f'Bearer {token or ANON}', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read() or 'null')
    except urllib.error.HTTPError as e:
        return e.code, None


# usar de verdade: entra como a loja que mais vende (a senha é trocada só nesta cópia, que some no fim) e lê as vendas pela internet
sql("notify pgrst, 'reload schema'")
dono = sql('select user_id from vendas group by 1 order by count(*) desc limit 1')
sql(f"select _gravar_acesso('{dono}', 'teste.do.backup', '482915')")
subprocess.run(['sleep', '5'])
st, r = http('/rest/v1/rpc/entrar_acesso', {'p_login': 'teste.do.backup', 'p_senha': '482915'})
confere(st == 200 and 'chave' in (r or {}), 'o login com usuário e senha confere')
st, s = http('/auth/v1/token?grant_type=password', {'email': (r or {}).get('email'), 'password': (r or {}).get('chave')})
confere(st == 200 and bool((s or {}).get('access_token')), 'a sessão abre')
token = (s or {}).get('access_token')
st, v = http('/rest/v1/vendas?select=id,user_id&limit=1000', token=token)
confere(st == 200 and len(v or []) > 0 and all(x['user_id'] == dono for x in v), 'a loja vê as vendas dela, e só as dela')
st, l = http('/rest/v1/rpc/minha_assinatura', {}, token)
confere(st == 200 and bool(l), 'as funções do sistema respondem')
st, x = http('/rest/v1/vendas?select=id&limit=1')
confere(st >= 400 or x == [], 'sem login ninguém vê nada')

print('\nRESULTADO:', 'a cópia volta inteira' if not falhas else f'{len(falhas)} problema(s)')
sys.exit(bool(falhas))
