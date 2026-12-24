import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dinheiro } from './format';

// arquivo próprio: a biblioteca de gráficos só baixa quando o Painel mostra o gráfico
export default function GraficoDia({ dados, cor }: { dados: { rotulo: string; total: number }[]; cor: string }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={dados}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="rotulo" tickLine={false} axisLine={false} fontSize={12} />
        <YAxis tickLine={false} axisLine={false} fontSize={12} width={70} tickFormatter={(v: number) => dinheiro(v)} />
        <Tooltip formatter={(v: number) => dinheiro(v)} labelFormatter={(l) => `Dia ${l}`} />
        <Bar dataKey="total" name="Faturamento" fill={cor} radius={[2, 2, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
