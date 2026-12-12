import { describe, expect, it } from 'vitest';
import { lerAparencia, oklch, padrao, variaveis } from './aparencia';

const rotas = ['/painel', '/vender', '/produtos', '/caixa', '/fiado', '/inicio'];

describe('aparência', () => {
  it('converte para OKLCH', () => {
    const [L, C, h] = oklch('#ff0000');
    expect(L).toBeCloseTo(0.628, 2);
    expect(C).toBeCloseTo(0.2577, 3);
    expect(h).toBeCloseTo(29.23, 1);
    expect(oklch('#ffffff')[0]).toBeCloseTo(1, 3);
  });
  it('cor clara escurece no modo claro e cor escura clareia no escuro', () => {
    const amarelo = variaveis({ cor: '#facc15', cantos: 'suaves' });
    expect(amarelo['--marca']).toMatch(/^oklch\(0\.550 /);
    const marinho = variaveis({ cor: '#0b1f4d', cantos: 'retos' });
    expect(marinho['--marca-escuro']).toMatch(/^oklch\(0\.740 /);
    expect(marinho['--radius']).toBe('0.125rem');
  });
  it('ignora dados estranhos do login', () => {
    expect(lerAparencia(null, rotas)).toEqual(padrao);
    const a = lerAparencia(
      { cor: 'red', logo: 'javascript:alert(1)', cantos: 'x', barra: ['/inicio', '/vender', '/x', '/caixa', '/fiado'], inicio: [{ to: '/x', cor: '#000000' }, { to: '/fiado', cor: 'marca' }] },
      rotas,
    );
    expect(a).toMatchObject({ cor: padrao.cor, logo: null, cantos: 'suaves', barra: ['/inicio', '/vender', '/caixa', '/fiado'], inicio: [{ to: '/fiado', cor: 'marca' }] });
  });
});
