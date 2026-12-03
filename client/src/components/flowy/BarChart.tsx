import { Bar, CartesianGrid, BarChart as Chart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { compactVnd } from '@/lib/compactMoney'

const money = (value: number) => `${new Intl.NumberFormat('vi-VN').format(value)} đ`
const tick = { fill: 'var(--muted-foreground)', fontSize: 12 }
const short = (label: string) => (label.length > 18 ? `${label.slice(0, 17)}…` : label)

/**
 * Các giá trị do nguồn dữ liệu cung cấp; biểu đồ chỉ vẽ. `horizontal` xếp thanh nằm ngang cho nhãn dài.
 * Không có hiệu ứng chuyển động.
 */
export function BarChart({ points, horizontal = false, label = 'Biểu đồ doanh thu theo ngày; bảng số liệu ở bên dưới' }: { points: Array<{ label: string; value: number }>; horizontal?: boolean; label?: string }) {
  if (!points.length) return <p className="text-muted-foreground">Chưa có dữ liệu cho kỳ này.</p>
  const category = { dataKey: 'label', type: 'category' as const, tick, tickLine: false }
  const amount = { type: 'number' as const, tick, tickLine: false, axisLine: false, tickFormatter: compactVnd }
  return <div className="w-full min-w-0" role="img" aria-label={label}>
    <ResponsiveContainer width="100%" height={horizontal ? points.length * 40 + 40 : 260}>
      <Chart data={points} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={!horizontal} vertical={horizontal} />
        {horizontal ? <XAxis {...amount} /> : <XAxis {...category} stroke="var(--border)" minTickGap={8} />}
        {horizontal ? <YAxis {...category} stroke="var(--border)" width={132} tickFormatter={short} interval={0} /> : <YAxis {...amount} width={64} />}
        <Tooltip
          isAnimationActive={false}
          cursor={{ fill: 'var(--muted)' }}
          formatter={(value) => [money(Number(value)), 'Doanh thu']}
          contentStyle={{ background: 'var(--popover)', color: 'var(--popover-foreground)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', boxShadow: 'var(--elevation-overlay)' }}
          itemStyle={{ color: 'var(--popover-foreground)' }}
        />
        <Bar dataKey="value" fill="var(--brand)" maxBarSize={horizontal ? 24 : 44} isAnimationActive={false} />
      </Chart>
    </ResponsiveContainer>
  </div>
}
