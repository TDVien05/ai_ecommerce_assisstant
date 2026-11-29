import { z } from 'zod'
import { getPartialReports } from '../../finance/finance.service.js'
import { appError } from '../../../errors/index.js'
import { parsePeriod } from '../fallback.js'

const date = z.string().datetime({ offset: true })
const schema = z.object({
  period: z.literal('current_month').optional(),
  from: date.optional(),
  to: date.optional(),
  compareFrom: date.optional(),
  compareTo: date.optional(),
  view: z.literal('cashflow').optional(),
}).strict().refine((input) => input.period
  ? !input.from && !input.to && !input.compareFrom && !input.compareTo
  : Boolean(input.from && input.to) && Boolean(input.compareFrom) === Boolean(input.compareTo))

export const reportTool={
  name:'get_report',tier:'read',description:'Tổng quan kinh doanh, doanh thu, chi phí vận hành và lãi. Khi hỏi chung hoặc hỏi tháng này, gửi period=current_month để máy chủ chọn tháng theo giờ Việt Nam. Khi chỉ định kỳ hoặc so sánh, gửi from gồm, to không gồm. Chỉ dùng view=cashflow khi hỏi riêng tiền vào/ra.',
  schema,
  async run(input,ctx) {
    const selected = input.period === 'current_month' ? parsePeriod('') : { from: input.from, to: input.to }
    if(Date.parse(selected.from)>=Date.parse(selected.to) || (input.compareFrom && Date.parse(input.compareFrom)>=Date.parse(input.compareTo)))throw appError('BAD_REQUEST','Khoảng thời gian không hợp lệ.')
    const [current,previous=null]=await getPartialReports(ctx.shopId,[selected,...(input.compareFrom?[{from:input.compareFrom,to:input.compareTo}]:[])])
    const diff=(a,b)=>{const value=a-b;if(!Number.isSafeInteger(value))throw appError('BAD_REQUEST','Chênh lệch vượt giới hạn.');return value}
    const difference = previous ? {
      revenue: diff(current.revenue, previous.revenue),
      expenses: diff(current.expenses, previous.expenses),
      operatingExpenses: diff(current.operatingExpenses, previous.operatingExpenses),
      inventorySpend: diff(current.inventorySpend, previous.inventorySpend),
      netProfit: current.netProfit === null || previous.netProfit === null ? null : diff(current.netProfit, previous.netProfit),
    } : null
    return {current:{...current,...selected},previous:previous?{...previous,from:input.compareFrom,to:input.compareTo}:null,difference,view:input.view??'overview'}
  },
}
