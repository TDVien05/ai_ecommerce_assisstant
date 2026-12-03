/** Nhãn trục biểu đồ: 1200000 → "1,2 tr". Số đầy đủ nằm ở bảng và chú thích khi rê chuột. */
export function compactVnd(value: number): string {
  const units: Array<[number, string]> = [[1_000_000_000, ' tỷ'], [1_000_000, ' tr'], [1_000, ' nghìn']]
  const [size, unit] = units.find(([size]) => Math.abs(value) >= size) ?? [1, '']
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value / size)}${unit}`
}
