import { useState } from 'react'

/** Ảnh trong hội thoại. Khung cỡ cố định nên ảnh tải xong không đẩy vị trí đang đọc. */
export function MessageImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState<string>()
  if (failed === src) {
    return <p className="m-0 rounded-card border border-border px-3.5 py-2 text-sm text-muted-foreground">Không tải được ảnh. Đường dẫn ảnh có thể đã hết hạn.</p>
  }
  return (
    <a href={src} target="_blank" rel="noreferrer" aria-label={`${alt}, mở cỡ đầy đủ`} className="block max-w-full overflow-hidden rounded-card border border-border bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
      <img className="block h-64 w-64 max-w-full object-contain" src={src} alt={alt} referrerPolicy="no-referrer" onError={() => setFailed(src)} />
    </a>
  )
}
