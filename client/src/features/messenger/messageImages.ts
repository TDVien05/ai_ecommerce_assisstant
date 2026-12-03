// Tin ảnh của khách được lưu dạng `[image] <url>`. Chỉ hiện ảnh từ máy chủ file của Meta.
const HOSTS = ['.fbcdn.net', '.fbsbx.com']

export function customerImage(content: string): string | null {
  const value = /^\[image\] (https:\/\/\S+)$/.exec(content)?.[1]
  if (!value) return null
  try {
    const { hostname } = new URL(value)
    return HOSTS.some((host) => hostname.endsWith(host)) ? value : null
  } catch {
    return null
  }
}

/** Dòng xem trước trong danh sách hội thoại: không hiện đường dẫn ảnh. */
export const previewText = (content: string | null) => content?.startsWith('[image]') ? 'Đã gửi một ảnh' : content
