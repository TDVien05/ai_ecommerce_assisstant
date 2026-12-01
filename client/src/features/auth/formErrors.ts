import { useEffect, useRef, useState } from 'react'

/** Email đủ dạng để gửi đi; máy chủ vẫn kiểm tra lại. */
export const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())

export type FieldError = { id: string; message: string }

/**
 * Kiểm tra từng ô khi rời ô, và tất cả khi gửi. Sau mỗi lần gửi không được, tiêu điểm chuyển tới
 * khung báo lỗi (`summary`).
 */
export function useFieldErrors(errors: FieldError[]) {
  const [touched, setTouched] = useState<Set<string>>(new Set())
  const [attempts, setAttempts] = useState(0)
  const summary = useRef<HTMLDivElement>(null)
  useEffect(() => { if (attempts) summary.current?.focus() }, [attempts])
  return {
    summary,
    shown: errors.filter(({ id }) => attempts > 0 || touched.has(id)),
    message: (id: string) => (attempts > 0 || touched.has(id) ? errors.find((error) => error.id === id)?.message : undefined),
    blur: (id: string) => setTouched((current) => new Set(current).add(id)),
    failed: () => setAttempts((count) => count + 1),
  }
}
