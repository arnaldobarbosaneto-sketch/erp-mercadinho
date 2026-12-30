import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dinheiro } from './format';

// arquivo próprio: a biblioteca de gráficos só baixa quando o Painel mostra o gráfico
type Props = { dados: { rotulo: string; total: number }[]; cor: string; nome?: string; formato?: (v: number) => string };

export default function GraficoDia({ dados, cor, nome = 'Faturamento', formato = dinheiro }: Props) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={dados}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="rotulo" tickLine={false} axisLine={false} fontSize={12} />
        <YAxis tickLine={false} axisLine={false} fontSize={12} width={70} tickFormatter={formato} allowDecimals={formato === dinheiro} />
        <Tooltip formatter={formato} labelFormatter={(l) => `Dia ${l}`} />
        <Bar dataKey="total" name={nome} fill={cor} radius={[2, 2, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
