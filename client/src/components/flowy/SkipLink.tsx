/** Liên kết bỏ qua phần điều hướng, chỉ hiện khi được focus bằng bàn phím. */
export function SkipLink() {
  return (
    <a href="#main" className="sr-only rounded-sm bg-primary text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-3">
      Bỏ qua đến nội dung chính
    </a>
  )
}
