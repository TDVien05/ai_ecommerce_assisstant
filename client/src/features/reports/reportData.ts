/** Nội dung một báo cáo, dùng chung cho màn hình, PDF và Excel. Tiền là số nguyên VND do máy chủ tính. */
export type ReportData = {
  periodLabel: string
  updatedAt: string
  source: string
  /** Các lưu ý về dữ liệu thiếu; file xuất ra phải mang theo như trên màn hình. */
  notes: string[]
  totals: Array<{ label: string; value: number | null }>
  points: Array<{ date: string; revenue: number }>
  products: Array<{ name: string; quantity: number; revenue: number }>
}

/** "2026-12-03" → "03/12/2026". Chuỗi khác giữ nguyên. */
export function dayText(value: string, withYear = true): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  return match ? `${match[3]}/${match[2]}${withYear ? `/${match[1]}` : ''}` : value
}
