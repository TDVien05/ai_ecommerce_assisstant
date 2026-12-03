import { createElement, useEffect, useRef } from 'react'
import { IgcGridLite, type ColumnConfiguration } from 'igniteui-grid-lite'
import { html } from 'lit'

IgcGridLite.register()

export type GridColumn<T> = { field: keyof T & string; header: string; kind?: 'text' | 'number' | 'money'; width?: string; format?: (value: string) => string }

const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })
const count = new Intl.NumberFormat('vi-VN')

// Chỉ ánh xạ biến của Ignite UI sang token sẵn có của theme, nên theo cả giao diện sáng và tối.
const mix = (percent: number) => `color-mix(in srgb, var(--foreground) ${percent}%, var(--app-surface))`
const theme: Record<string, string> = {
  '--ig-font-family': 'inherit',
  '--ig-surface-base': 'var(--app-surface)',
  '--ig-surface-base-contrast': 'var(--foreground)',
  '--ig-primary-500': 'var(--brand)',
  '--ig-grid-header-background': 'var(--muted)',
  '--ig-grid-header-text-color': 'var(--foreground)',
  '--ig-grid-header-border-color': 'var(--border)',
  '--ig-grid-content-background': 'var(--app-surface)',
  '--ig-grid-content-text-color': 'var(--foreground)',
  '--ig-grid-row-odd-background': 'var(--app-surface)',
  '--ig-grid-row-even-background': 'var(--app-surface)',
  '--ig-grid-row-odd-text-color': 'var(--foreground)',
  '--ig-grid-row-even-text-color': 'var(--foreground)',
  '--ig-grid-row-hover-background': 'var(--muted)',
  '--ig-grid-row-hover-text-color': 'var(--foreground)',
  '--ig-grid-row-border-color': 'var(--border)',
  ...Object.fromEntries([[50, 4], [100, 8], [200, 14], [300, 22], [400, 38], [500, 52], [600, 66], [700, 76], [800, 86], [900, 96]].map(([step, percent]) => [`--ig-gray-${step}`, mix(percent)])),
}

/** Bảng Ignite UI Grid Lite: bấm tiêu đề cột để sắp xếp. Tiền giữ là số nguyên để sắp xếp đúng. */
export function ReportGrid<T extends object>({ label, rows, columns }: { label: string; rows: T[]; columns: GridColumn<T>[] }) {
  const grid = useRef<IgcGridLite<T>>(null)
  useEffect(() => {
    const element = grid.current
    if (!element) return
    element.columns = columns.map((column) => ({
      field: column.field,
      header: column.header,
      width: column.width,
      dataType: column.kind === 'money' || column.kind === 'number' ? 'number' : 'string',
      sortable: true,
      resizable: true,
      cellTemplate: ({ value }: { value: unknown }) => {
        if (column.kind === 'money') return html`<span style="display:block;text-align:right;font-variant-numeric:tabular-nums">${vnd.format(Number(value))}</span>`
        if (column.kind === 'number') return html`<span style="font-variant-numeric:tabular-nums">${count.format(Number(value))}</span>`
        // Bọc trong thẻ để chữ không nằm trực tiếp trong shadow root.
        return html`<span>${column.format ? column.format(String(value)) : String(value)}</span>`
      },
    })) as unknown as ColumnConfiguration<T>[]
    element.data = rows
  }, [rows, columns])
  // Grid Lite dựng hàng ảo nên cần chiều cao xác định; quá 10 hàng thì cuộn trong bảng.
  const height = 36 + Math.min(Math.max(rows.length, 1), 10) * 32
  return <div className="overflow-x-auto rounded-card border border-border bg-card">
    {createElement('igc-grid-lite', { ref: grid, 'aria-label': label, style: { ...theme, display: 'grid', height, minWidth: 360 } })}
  </div>
}
