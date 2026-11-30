import { useState } from 'react'
import { cn } from '@/lib/utils'

type CustomerAvatarProps = {
  name: string
  src?: string | null
  version?: string | null
  onImageError?: () => void
  className?: string
}

export function CustomerAvatar({ name, src, version, onImageError, className }: CustomerAvatarProps) {
  const [failed, setFailed] = useState<string>()
  const imageKey = JSON.stringify([src, version])
  const words = name.trim().split(/\s+/)
  const initials = (words.length > 1 ? [words[0], words[words.length - 1]] : words)
    .map((word) => Array.from(word)[0] ?? '').join('').toLocaleUpperCase('vi')

  return (
    <span aria-hidden="true" className={cn('inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-border bg-muted text-xs font-medium text-muted-foreground', className)}>
      {src && failed !== imageKey ? (
        <img key={imageKey} className="size-full object-cover" src={src} alt="" referrerPolicy="no-referrer" onError={() => {
          setFailed(imageKey)
          onImageError?.()
        }} />
      ) : initials || '?'}
    </span>
  )
}
