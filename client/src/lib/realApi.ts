/**
 * Mọi mô-đun mặc định dùng API thật, nên bản production không cần cấu hình gì thêm.
 * Chỉ mô-đun được liệt kê trong VITE_MOCK_API (phân cách bằng dấu phẩy) mới dùng dữ liệu mẫu.
 */
export function isReal(name: string): boolean {
  return !(import.meta.env.VITE_MOCK_API ?? '').split(',').some((item: string) => item.trim() === name)
}
