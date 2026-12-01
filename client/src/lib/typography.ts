/**
 * Kiểu chữ và nút của trang giới thiệu, dùng chung cho trang công khai và trang chức năng trong app.
 * Một nơi duy nhất: đổi ở đây là cả hai đổi theo. Chỉ là chuỗi lớp Tailwind, màu lấy từ token.
 */

/** Nhãn viết hoa nhỏ màu thương hiệu, đứng trên tiêu đề. */
export const eyebrow = 'text-xs font-semibold tracking-[0.14em] text-brand uppercase'
/** Cùng dáng với `eyebrow` nhưng màu phụ: nhãn nhóm, nhãn ô dữ liệu. */
export const eyebrowMuted = 'text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase'
/** Tiêu đề trang công khai. */
export const sectionTitle = 'text-[28px] leading-tight font-light tracking-tight text-balance'
/** Tiêu đề khối trong trang chức năng và thanh tiêu đề trang. */
export const subTitle = 'text-lg leading-snug font-light tracking-tight'
/** Đoạn giải thích. */
export const lead = 'text-base leading-7 text-muted-foreground'
/** Đường kẻ mảnh tách các dòng, thay cho thẻ viền và bóng. */
export const hairlineItem = 'border-t py-3 text-sm text-muted-foreground'
/** Kích cỡ nút hành động chính của một trang hoặc một form, dùng cùng `size="lg"`. */
export const cta = 'h-11 gap-2 px-5'
