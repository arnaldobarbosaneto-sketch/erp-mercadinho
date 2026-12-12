"""Gera catalogo/br.tsv.gz: produtos vendidos no Brasil, das bases abertas do Open Food Facts (licença ODbL).

Roda no GitHub Actions (.github/workflows/catalogo.yml), que tem acesso aos arquivos do Open Food Facts.
Uso: python3 scripts/catalogo.py saida.tsv.gz base1.csv.gz [base2.csv.gz ...]
     python3 scripts/catalogo.py --teste
Cada linha da saída: código<TAB>nome<TAB>marca<TAB>quantidade. Código repetido fica com a primeira base.
"""
import gzip
import io
import sys

CAMPOS = ('code', 'product_name', 'brands', 'quantity', 'countries_tags')


def limpo(t):
    return ' '.join(t.replace('\t', ' ').split())


def filtrar(linhas, vistos):
    cab = [x.strip().strip('"').lstrip('\ufeff') for x in next(linhas).rstrip('\n').split('\t')]
    i = {n: cab.index(n) for n in CAMPOS if n in cab}
    if 'code' not in i or 'product_name' not in i:
        print(f'base pulada: sem code/product_name; colunas: {cab[:40]}')
        return
    campo = lambda c, n: c[i[n]] if n in i else ''
    for linha in linhas:
        c = linha.rstrip('\n').split('\t')
        if len(c) < len(cab):
            continue
        code, nome = c[i['code']].strip(), limpo(c[i['product_name']])
        if not code.isdigit() or len(code) < 8 or not nome or code in vistos:
            continue
        # 789/790 = código registrado na GS1 Brasil; o resto só entra se a base disser que é vendido no Brasil
        if not (code.startswith(('789', '790')) or 'en:brazil' in campo(c, 'countries_tags')):
            continue
        vistos.add(code)
        yield code, nome, limpo(campo(c, 'brands').split(',')[0]), limpo(campo(c, 'quantity'))


def gerar(saida, bases):
    vistos, itens = set(), []
    for base in bases:
        antes = len(itens)
        with gzip.open(base, 'rt', encoding='utf-8', errors='replace') as f:
            itens.extend(filtrar(f, vistos))
        print(f'{base}: {len(itens) - antes} produtos')
    itens.sort()
    # mtime=0: o arquivo só muda (e só vira commit) quando os dados mudam
    with open(saida, 'wb') as bruto, gzip.GzipFile(fileobj=bruto, mode='wb', mtime=0) as gz:
        gz.write(''.join('\t'.join(x) + '\n' for x in itens).encode('utf-8'))
    print(f'{len(itens)} produtos em {saida}')


def teste():
    amostra = '\t'.join(CAMPOS + ('extra',)) + '\n' + '\n'.join([
        '7891000100103\tLeite Ninho\tNestlé,Ninho\t400 g\ten:france\tx',   # código brasileiro
        '3017620422003\tNutella\tFerrero\t350 g\ten:brazil,en:france\tx',     # vendido no Brasil
        '3017620425035\tNutella FR\tFerrero\t1 kg\ten:france\tx',             # fora
        '7891000100103\tDuplicado\tX\t1\ten:brazil\tx',                       # repetido
        '7896\tCurto\tX\t1\ten:brazil\tx',                                    # código curto
        '7891234567895\t\tSem nome\t1\ten:brazil\tx',                         # sem nome
    ]) + '\n'
    r = list(filtrar(io.StringIO(amostra), set()))
    assert r == [('7891000100103', 'Leite Ninho', 'Nestlé', '400 g'), ('3017620422003', 'Nutella', 'Ferrero', '350 g')], r
    sem_pais = 'code\tproduct_name\n7891000100103\tLeite\n3017620422003\tNutella\n'   # base sem as colunas opcionais
    assert list(filtrar(io.StringIO(sem_pais), set())) == [('7891000100103', 'Leite', '', '')]
    assert list(filtrar(io.StringIO('x\ty\n1\t2\n'), set())) == []                        # base sem código: pulada
    print('ok')


if __name__ == '__main__':
    teste() if sys.argv[1:] == ['--teste'] else gerar(sys.argv[1], sys.argv[2:])
