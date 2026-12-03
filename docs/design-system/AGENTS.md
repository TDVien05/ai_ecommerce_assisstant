# Hướng dẫn cho agent AI dựng giao diện

Đọc file này trước khi tạo hoặc sửa bất kỳ giao diện nào trong `client/`. Mục tiêu: mọi màn hình trông như cùng một sản phẩm.

## Quy trình

1. Đọc [README.md](./README.md) (nguyên tắc, màu, chữ, giọng văn) và [COMPONENTS.md](./COMPONENTS.md).
2. Mở trang `/design-system` (`npm run dev`) để xem bố cục chuẩn. Màn mới nên bắt đầu bằng cách sao chép cấu trúc của `client/src/pages/DesignSystemPage.tsx`.
3. Dựng từ component trong `@/components/flowy` trước, rồi component shadcn trong `@/components/ui`. Chỉ tự viết component mới khi hai nơi đó không có, và viết bằng token của hệ thống.
4. Trước khi báo xong: chạy `npm run build` và `npm run lint` trong `client/`, rồi mở màn hình ở cả theme sáng và tối.

## Giao diện ứng dụng (từ 29/11/2026)

Theo yêu cầu và ảnh mẫu của người dùng, khung ứng dụng (`AppShell`), trang chức năng, Cài đặt và hộp thoại của chúng dùng thẻ bo góc, bóng nhẹ, nền nhuộm xanh và nút chính màu xanh. Đọc README mục "Giao diện ứng dụng" trước. Ở phạm vi đó, các quy tắc dưới đây về trắng đen, bo góc 2px và không bóng được thay bằng mục này. Từ 30/11/2026, theo yêu cầu của người dùng, trang công khai (`/`, `/login`, `/register`, `/terms`) cũng dùng kiểu thẻ này; từ 02/12/2026 chúng chuyển sang kiểu tối giản của trang giới thiệu (xem README mục "Trang công khai"). Kiểu chữ và cỡ nút của trang giới thiệu dùng chung với trang chức năng qua `client/src/lib/typography.ts`; thẻ, bóng và tin nhắn trong chat giữ nguyên. Tin nhắn và khối AI trong chat, kể cả trong khung chat minh họa, giữ quy tắc cũ; ô chat theo kiểu mới. Chỉ màn chat có ô chat. Ngoại lệ từ 01/12/2026, theo yêu cầu của người dùng: lịch sử hội thoại ở trang Bot Messenger trình bày kiểu Messenger (xem README mục "Giao diện ứng dụng"). Đổi kiểu không được thêm hay bớt tính năng của trang. Ngoại lệ từ 03/12/2026, theo yêu cầu của người dùng, cho trang Báo cáo: biểu đồ Recharts, bảng Ignite UI Grid Lite thay `Table` shadcn, xuất PDF bằng `@react-pdf/renderer` với `react-pdf-charts`. Thanh biểu đồ dùng màu `brand` cho khớp kiểu xanh của giao diện ứng dụng từ 29/11. Gradient và mascot vẫn bị cấm.

## Bắt buộc

- Màu chỉ lấy từ token Tailwind của theme (`bg-background`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`, `text-risk-low|mid|high`, `bg-risk-*-soft`, ...). Giao diện là trắng đen (ngoại lệ: trang công khai (`/`, `/login`, `/register`, `/terms`) dùng token `brand-*`, xem README mục "Màu").
- Màu chỉ được dùng cho: mức rủi ro (Thấp, Trung bình, Cao), trạng thái đơn, tiền tăng giảm, và cảnh báo. Ngoài trang công khai không có màu thương hiệu; không dùng màu hồng của MoMo.
- Bo góc: khung, thẻ, khối AI, bảng, dialog dùng `rounded-none`; nút, ô nhập, chip, huy hiệu dùng `rounded-sm` (2px). Không dùng `rounded-xl`, `rounded-full` (trừ vòng xoay đang chạy).
- Tách khối bằng viền `border`, không bằng bóng. `shadow-overlay` chỉ cho dropdown, popover, dialog, toast.
- Chữ Geist. Số tiền dùng `<Money />` (tabular-nums, `Intl.NumberFormat('vi-VN')`, số âm dùng "−"). Tiền là số nguyên VND.
- Chat trung tâm là màn hình chính. Việc cụ thể chạy trong luồng riêng; chat trung tâm chỉ nhận `ThreadSummary` và `ProactiveNotice`.
- Mọi thay đổi dữ liệu do AI đề xuất phải đi qua `AgentStep` có nút Duyệt và Hoàn tác, nút Duyệt nói rõ việc ("Duyệt và ghi sổ"). Ngoại lệ từ 01/12/2026, theo yêu cầu của người dùng: khi chủ shop bật **Tự động tạo đơn**, bot Messenger tạo đơn chờ thanh toán mà không chờ duyệt. Thẻ "Duyệt và tạo đơn" không có Hoàn tác vì tin đã gửi không thu hồi được. Ngoại lệ từ 03/12/2026, theo yêu cầu của người dùng: khi chủ shop bật **chăm sóc khách hàng** cho một hội thoại, máy chủ tự gửi câu hỏi thăm sau đơn hoàn tất và lời đáp soạn sẵn.
- Mọi con số AI đưa ra dùng `ResultCard` có nguồn và "Cách tính". AI không tự tính tiền (xem `docs/AI_AGENT.md`).
- Mức rủi ro luôn có chữ (`RiskBadge`), không chỉ là màu hay chấm.
- Icon lucide-react 16px, nét 1.75. Không emoji trang trí, không mascot.
- Văn bản giao diện tiếng Việt, AI xưng "mình", gọi người dùng "bạn", câu ngắn, không dấu chấm than, không "Thành công!". Nút là động từ cụ thể, không "OK" hay "Xác nhận" trơn.
- Hỗ trợ `prefers-reduced-motion` (đã có sẵn trong theme và component); đừng thêm animation mới ngoài trạng thái "AI đang làm". Ngoại lệ duy nhất cho trang công khai: `useSmoothScroll`, `RevealText`, `RevealBlock` và cảnh 3D theo cuộn của trang giới thiệu (xem [README.md](./README.md), mục "Trạng thái và chuyển động").
- Focus bàn phím phải thấy rõ; không bỏ outline.

## Cấm

- Mã màu hex/rgb/hsl/oklch viết tay, class màu mặc định của Tailwind (`bg-blue-500`, `text-red-600`...), gradient.
- Thẻ có vạch màu bên trái, thẻ bo tròn lớn, bóng đổ trên thẻ.
- Sửa `client/src/index.css` để thêm màu mới mà chưa cập nhật docs và hỏi người phụ trách giao diện.
- Cho nút "Duyệt" hay "Vẫn duyệt" xuất hiện trong `RiskAlert` hoặc cho AI tự chuyển đơn sang trạng thái đã thanh toán.

## Khi thiếu component

Ghép từ `Block`, `BlockHeader`, `BlockBody`, `BlockFooter` (khung chung của khối AI) và component shadcn. Nếu thứ đó sẽ dùng lại ở nhiều nơi, đặt vào `client/src/components/flowy/`, export trong `index.ts`, thêm mục vào `COMPONENTS.md` và một ví dụ vào trang `/design-system`.
