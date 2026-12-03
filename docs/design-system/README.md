# Flowy Design System

Nguồn sự thật cho giao diện của dự án. Mọi màn hình mới (do người hoặc do agent AI làm) phải dựng từ tài liệu này, theme trong `client/src/index.css` và các component trong `client/src/components/flowy/`.

- Xem trực tiếp: chạy `npm run dev` rồi mở `/design-system`.
- Agent AI: đọc [AGENTS.md](./AGENTS.md) trước.
- Cách dùng từng component: [COMPONENTS.md](./COMPONENTS.md).

Flowy là tên sản phẩm và cũng là tên trợ lý AI: trợ lý dòng tiền cho hộ kinh doanh online. AI làm việc như một thư ký: nhận việc qua chat, tự chạy từng việc trong một luồng riêng, chủ động báo khi có chuyện, và chỉ thay đổi dữ liệu sau khi chủ shop duyệt. Giao diện trắng đen, vuông góc, ít chi tiết, để người bán hàng nhỏ dùng được ngay mà không cần học.

Mọi giao diện mới của dự án phải dựa trên tài liệu này. Khi cần thứ chưa có ở đây, ghép từ token và component sẵn có trước, rồi đề xuất bổ sung vào hệ thống.

## Nguyên tắc

1. **Chat là màn hình chính.** Mở app luôn vào một phiên mới của Chat trung tâm. Trang chức năng chỉ là nơi xem và chỉnh tay, không phải điểm bắt đầu.
2. **AI làm, bạn duyệt.** Mọi thay đổi dữ liệu do AI đề xuất đi qua khối AgentStep có nút Duyệt, và luôn hoàn tác được. Ngoại lệ liên quan đơn từ Messenger nằm trong [AGENTS.md](./AGENTS.md).
3. **Một luồng, một việc.** Mỗi việc cụ thể chạy trong một luồng riêng. Chat trung tâm chỉ nhận tóm tắt kết quả (ThreadSummary) và tin chủ động (ProactiveNotice).
4. **Số có nguồn.** Mọi con số kèm dòng nguồn và link "Cách tính". AI không tự tính tiền, không tự xác nhận thanh toán.
5. **Màu là tín hiệu.** Giao diện trắng đen; màu chỉ dùng cho mức rủi ro, trạng thái đơn và tiền tăng giảm. Thấy màu là có điều cần chú ý. Ngoại lệ: trang công khai (`/`, `/login`, `/register`, `/terms`) và khung ứng dụng (`AppShell`), trang chức năng, Cài đặt và hộp thoại của chúng dùng thêm màu xanh của logo; tin nhắn và khối AI trong chat giữ trắng đen.

## Bố cục

- Sidebar trái 232px (AppShell): Chat trung tâm ở trên cùng (mở phiên mới), rồi Lịch sử chat (ChatHistoryList), rồi các trang Chức năng (Sổ thu chi, Đơn hàng, Báo cáo, Cảnh báo lừa đảo, Bot Messenger, Nguồn dữ liệu), chân là Cài đặt cửa hàng.
- Mục chức năng có việc đang chờ hiện số cạnh tên: Đơn hàng (đơn đã thanh toán chờ giao, đơn cần kiểm tra chuyển khoản), Cảnh báo lừa đảo (cảnh báo chưa xử lý), Bot Messenger (bản nháp chờ duyệt, đơn chờ xác nhận). Số được đếm lại khi có sự kiện, khi đổi trang và mỗi 30 giây.
- Vùng chính: thanh trên 44px, feed chat cột tối đa 680px căn giữa, Composer ở đáy.
- Trong một luồng, thanh trên ghi đường dẫn "Chat trung tâm / <tên luồng>" và nhãn trạng thái; dưới thanh trên là dòng phạm vi viền nét đứt nói luồng này làm đúng việc gì.
- Bấm một trang chức năng thì trang đó thay chỗ khung chat.
- Màn hình dưới 860px: sidebar thành dải ngang. Điện thoại chưa phải ưu tiên của bản dự thi.

## Màu

- Nền `background`, chữ `foreground`, chữ phụ `muted-foreground`, viền `border`. Nút chính và mục đang chọn dùng `primary` (đen ở theme sáng, trắng ở theme tối) với chữ `primary-foreground`.
- Vùng phụ (khung AI hỏi lại, khung Cách tính, tin nhắn người dùng) dùng `muted` hoặc `secondary`.
- Rủi ro: `risk-low`, `risk-mid`, `risk-high` làm chữ, kèm nền `-soft` tương ứng cho huy hiệu. `success` và `warning` là bí danh của `risk-low` và `risk-mid`. `destructive` là bí danh của `risk-high`.
- Biểu đồ chỉ dùng thang xám `chart-1` đến `chart-5`. Muốn nhấn một điểm thì dùng `chart-1`, không thêm màu.
- Không thêm màu thương hiệu ngoài các token `brand-*`, không dùng gradient. Không dùng màu hồng của MoMo.
- Token `brand-*` (lấy từ logo) dùng cho trang công khai và khung ứng dụng (`AppShell`), trang chức năng, Cài đặt và hộp thoại của chúng. Không dùng cho tin nhắn, khối AI, trạng thái hay rủi ro. Khung chat minh họa giữ màu của ứng dụng. Người phụ trách giao diện đã chấp thuận (29/11/2026).
- Mọi cặp chữ và nền đạt tối thiểu 4.5:1 ở cả hai theme; viền ô nhập `input` đạt 3:1.

## Logo

- Logo gốc: `client/public/flowy-logo.png` (xấp tiền, chữ "FLOWY SINCE 2026"). Trong giao diện chỉ dùng ký hiệu xấp tiền qua `FlowyMark`, đặt cạnh chữ "Flowy", vì chữ trong ảnh không đọc được ở cỡ nhỏ.
- Favicon: `favicon.ico`, `flowy-mark.png`, `apple-touch-icon.png` (nền trắng) trong `client/public/`. Các tệp này được tạo từ logo gốc; đổi logo thì tạo lại.
- Màu xanh của logo chỉ dùng cho logo và, qua token `brand-*`, cho trang công khai và giao diện ứng dụng. Không mang nghĩa trạng thái.

## Chữ

- Một họ chữ: Geist (có đủ dấu tiếng Việt), qua `@fontsource-variable/geist` đã cài trong repo.
- Thang chữ: `display` 28 (lời chào), `h1` 22 (tiêu đề trang), tiêu đề đầu trang giới thiệu 40 từ 860px trở lên và 28 ở màn hẹp (chỉ dùng cho `/`), `h2` 16, `h3` 14 đậm (tiêu đề khối), `body` 14 (mặc định), `body-lg` 16 (ô chat), `caption` 12 (nguồn, giờ), `overline` 11 viết hoa (nhãn nhóm, nhãn trạng thái).
- Số tiền: `money-lg` 22 đậm trong thẻ kết quả, `money` 14 trong bảng; luôn `tabular-nums`, không xuống dòng, căn phải trong bảng.
- Tiền định dạng bằng `Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })`: "8.420.000 ₫". Số âm dùng ký tự "−". Ngày "26/11", giờ "21:42" (24 giờ).

## Giao diện ứng dụng

Theo ảnh mẫu người dùng đưa ngày 29/11/2026. Lấy kiểu trình bày, không lấy nội dung, mascot hay tính năng của ảnh. Phần này thay các quy tắc bố cục, màu và hình khối cũ trong phạm vi của nó; tin nhắn và khối AI giữ quy tắc cũ. Đây là thay đổi kiểu trình bày: không thêm hay bớt tính năng.

- Ô chat (chỉ ở màn chat: Chat trung tâm và luồng việc): `Composer` bo `rounded-card`, nút gửi tròn nền `brand` (ngoại lệ của quy tắc không dùng `rounded-full`), gợi ý là thẻ, một dòng nhắc kiểm tra thông tin ở dưới. Trang chức năng không có ô chat.
- Bố cục: đầu ứng dụng cao 64px (logo, "Flowy", dòng mô tả, tên cửa hàng, đổi giao diện, Đăng xuất); sidebar 264px; thanh tiêu đề trang (`PageTitle`: ô biểu tượng, tên trang, mô tả).
- Sidebar: nút lớn "Chat trung tâm" nền `brand`; nhóm Lịch sử chat (có dòng "Chưa có phiên chat nào." khi trống; theo yêu cầu của người dùng ngày 02/12/2026) (luồng việc không còn nhóm riêng: mở từ thẻ tóm tắt và thông báo trong chat); Chức năng và Cài đặt ở dưới. Mục đang chọn là thẻ `app-surface` có viền, bóng và chữ `brand`.
- Trang chức năng: bọc bằng lớp `app-surface` trên nền `app-canvas`; khối có viền tự thành thẻ; nút chính màu xanh. Hộp thoại của trang thêm `app-surface rounded-card`.
- Hình khối: `rounded-card` 16px, `rounded-control` 10px; `shadow-card` ở giao diện sáng, giao diện tối tách bằng viền và sắc nền. Nền phẳng, không gradient.
- Màn chưa có dữ liệu dùng `EmptyState`, giữ đúng chữ và nút mà màn hình vốn có.
- Form cấu hình (từ 02/12/2026, theo yêu cầu của người dùng; áp dụng cho Cấu hình Facebook và Cấu hình ngân hàng, gồm phần secret SePay): mỗi khối là một thẻ `p-5` với nhãn viết hoa nhỏ (`eyebrow`), tiêu đề `subTitle` và một dòng giải thích; các phần trong khối tách bằng đường kẻ `border-t`. Ô nhập dùng `FormField`: nhãn luôn hiện, gợi ý và lỗi nằm ngay dưới ô và gắn với ô bằng `aria-describedby`; ô mật khẩu, mã truy cập và secret có nút hiện/ẩn. Trạng thái dùng `StatusItem`: ô vuông 8px màu `risk-*` kèm chữ, không chỉ dựa vào màu. Lựa chọn bật/tắt dùng `OptionRow` kèm dòng giải thích. Hành động khó hoàn lại (Gỡ kết nối, Xoá secret) dùng nút `destructive`, tách khỏi nút lưu và có câu nói rõ hậu quả. Chữ trên nút, nhãn ô và chữ trạng thái giữ nguyên.
- Kiểu chữ của trang giới thiệu (từ 02/12/2026, theo yêu cầu của người dùng), dùng chung qua `client/src/lib/typography.ts`: tiêu đề thanh trang (`PageTitle`) và tiêu đề khối trong trang (`subTitle`, 18px nét mảnh) thay cho đậm; tiêu đề `EmptyState` nét mảnh; nhãn nhóm và nhãn ô dữ liệu viết hoa nhỏ giãn chữ rộng (`eyebrowMuted`); nút hành động chính của một trang hoặc form (các nút Lưu ở Cài đặt, nút ghi ở form thu chi) dùng `size="lg"` kèm `cta`. Thẻ `rounded-card`, bóng và tin nhắn, khối AI trong chat giữ nguyên.
- Huy hiệu trạng thái và rủi ro vẫn dùng token `risk-*` kèm chữ.
- Trang Bot Messenger (từ 01/12/2026, theo yêu cầu của người dùng): trình bày kiểu Messenger. Danh sách hội thoại và khung chat nằm chung một thẻ; avatar tròn; tin của khách ở bên trái, nền `muted`; tin của AI và cửa hàng ở bên phải, nền `brand` qua `bg-primary` (ngoại lệ của quy tắc không dùng `brand-*` cho tin nhắn); bong bóng bo `rounded-card`; ô nhập và nút gửi dùng `rounded-full`, nút gửi chỉ có icon kèm `aria-label`. Bản nháp chờ duyệt vẫn là `AgentStep`. Chỉ dùng token sẵn có, không gradient. Không áp dụng cho chat với AI.

| Token | Sáng | Tối | Dùng cho |
|---|---|---|---|
| `app-canvas` | `#f7faf8` | `#0a0d0a` | Nền vùng nội dung trang chức năng. |
| `app-sidebar` | `#f1f8f3` | `#0d120d` | Nền sidebar và thanh điều hướng hẹp. |
| `app-surface` | `#ffffff` | `#121712` | Nền thẻ và mục đang chọn. |

## Trang công khai

- Trang giới thiệu `/` (từ 02/12/2026, theo yêu cầu của người dùng): kiểu tối giản trên nền sáng, màu theo token `brand-*` như cũ. Nhiều khoảng trống, tiêu đề nét mảnh (`font-light`, số bước `font-extralight` 56px), tách bằng đường kẻ `border` thay cho thẻ và bóng. Trang là một màn hình cố định, không có thanh cuộn của trình duyệt: cuộn chuột, vuốt cảm ứng hoặc phím mũi tên chuyển sang mục kế, không có thanh hay chấm điều hướng nhìn thấy (danh sách nhảy mục chỉ hiện khi tiêu điểm bàn phím vào). Cảnh 3D (three.js, `features/auth/landing3d/`) đứng cạnh chữ (màn hẹp: phía trên): các khối đặc xếp thành hình nói đúng việc của mục đang xem, và khi chuyển mục thì tan thành hạt nhỏ rồi đặc lại ở hình kế. Hình theo mục: xấp tiền (logo), tin nhắn, danh sách ba bước, dấu duyệt, bốn ô tính năng, cửa sổ chat, các số 1, 7, 3 và cửa hàng. Cảnh lấy màu từ token `--brand`, `--foreground` và `--app-canvas` nên theo cả giao diện sáng và tối. Cảnh chỉ để trang trí (`aria-hidden`), không mang số liệu hay thông tin chỉ có trong hình. Khung chat minh họa giữ nguyên.
- Từ 02/12/2026 (theo yêu cầu của người dùng) các trang công khai còn lại (`/login`, `/register`, `/terms`) đồng bộ với trang giới thiệu: nền `app-canvas`, đầu trang 64px nền `app-surface` có logo và dòng mô tả, không còn thẻ viền và bóng. Nhãn viết hoa nhỏ màu `brand` phía trên (`eyebrow`), tiêu đề 28px nét mảnh (`sectionTitle`), chữ giải thích `lead`, các dòng liệt kê tách bằng đường kẻ `border` (`hairlineItem`); các lớp này nằm trong `features/auth/publicStyles.ts` và dùng chung với trang giới thiệu. Nút và ô nhập `rounded-control`. Khung chat minh họa giữ nguyên kiểu chat của ứng dụng. Trang trong ứng dụng dùng chung kiểu chữ này, xem mục "Giao diện ứng dụng".
- Trang công khai: chữ giải thích dùng `body-lg` 16, nhãn viết hoa 12 (thay cho `overline` 11). Khung chat minh họa giữ cỡ chữ của ứng dụng.
- Nút và liên kết ở đầu trang, chân trang công khai và nút kêu gọi trên trang giới thiệu cao tối thiểu 44px.
- Đăng nhập, đăng ký: ô nhập và nút gửi cao 44px, cả hàng ô chọn bấm được. Không thêm chuyển động vào form. Bên phải form có một hình khối 3D đứng yên (đăng nhập: xấp tiền; đăng ký: cửa hàng), chỉ hiện từ 860px và chỉ để trang trí. Ô dùng `FormField`: nhãn luôn hiện, gợi ý và lỗi gắn với ô, ô mật khẩu có nút hiện/ẩn ngay trong ô (không còn ô tích "Hiện mật khẩu"). Mọi ô đều bắt buộc và được ghi rõ ở dòng giới thiệu. Form đăng ký chia hai nhóm có nhãn (`fieldset`): "Về cửa hàng" và "Tài khoản đăng nhập". Nút gửi luôn bấm được; ô được kiểm tra khi rời ô và khi bấm gửi; chỉ khóa nút trong lúc đang gửi, kèm biểu tượng đang xử lý (tắt chuyển động khi bật giảm chuyển động). Gửi không được thì tiêu điểm chuyển tới khung báo lỗi đầu form, mỗi lỗi là nút đưa tiêu điểm tới ô sai. Lỗi từ máy chủ nằm trong cùng khung. Không chặn dán mật khẩu; giữ `autocomplete`.
- Mọi trang (công khai và ứng dụng) có liên kết "Bỏ qua đến nội dung chính" (`SkipLink`).
- Ứng dụng: trên màn cảm ứng nút, ô nhập và ô chọn cao tối thiểu 44px; dùng chuột thì giữ cỡ chuẩn, không nhỏ hơn 24px. Quy tắc nằm trong `index.css`.

## Hình khối

- Bo góc chỉ có hai mức: `radius-none` (0px) cho khung app, sidebar, thẻ, khối AI, bảng, dialog; `radius-xs` (2px) cho nút, ô nhập, ô chat, chip, huy hiệu, mục sidebar.
- Tách khối bằng viền 1px `border`, không bằng bóng. Chỉ lớp nổi (dropdown, popover, dialog, toast) có `shadow-overlay`.
- Khối cần chú ý dùng viền đậm `foreground`: AgentStep chờ duyệt, ThreadSummary chờ duyệt, ProactiveNotice. Khối cảnh báo mức Cao dùng viền `risk-high`.
- Khoảng cách theo lưới 4px: `space-2` giữa các nút, `space-3` trong khối nhỏ, `space-4` padding thẻ và giữa tin nhắn, `space-5` lề khung chat, `space-6` giữa các nhóm.
- Không dùng thẻ có vạch màu bên trái, không dùng emoji trang trí.

## Biểu tượng

- Dùng lucide-react (đã có trong repo), cỡ 16px, nét 1.75. Icon đứng trước chữ, không dùng icon thay chữ trừ nút đính kèm, gửi, đóng (có `aria-label`).
- Trạng thái luồng dùng ô vuông 10px (ThreadList); bước AI dùng ô vuông 16px (AgentStep). Hình vuông là ngôn ngữ hình chung của hệ thống.
- Nhãn AI là ô vuông 24px nền `primary` chữ "AI". Không dùng mascot, avatar robot hay biểu tượng lấp lánh.

## Giọng văn

- AI (tên Flowy) xưng "mình", gọi người dùng là "bạn". Nhãn AI trên tin nhắn vẫn là chữ "AI", không dùng logo. Câu ngắn, nói việc đã làm và việc cần bạn làm.
  - Đúng: "Mình đã đọc 14 dòng, còn 2 dòng cần bạn chọn loại."
  - Sai: "Quá trình xử lý đã hoàn tất thành công!"
- Nút là động từ cụ thể: "Duyệt và ghi sổ", "Giữ đơn, chưa giao", "Vào duyệt". Không dùng "OK", "Xác nhận" trơn.
- Thông báo ở thì quá khứ, có số: "Đã ghi 14 giao dịch vào sổ." Lỗi nói lỗi gì và cách sửa.
- Cảnh báo nêu bằng chứng, không dọa: "Số tài khoản trong ảnh không phải của cửa hàng."
- Viết hoa chữ đầu câu, không viết hoa mỗi từ. Không emoji, không dấu chấm than.
- Tài liệu chính thức (SRS, hướng dẫn nộp thi) giữ văn phong trang trọng; giọng thân mật chỉ dùng trong giao diện.

## Trạng thái và chuyển động

- Focus bàn phím: viền 2px `ring` liền, cách 2px. Không bỏ outline.
- Hover: nền `accent`. Tắt: mờ 45%.
- Chuyển động ngắn (150 ms), chỉ ở chỗ báo AI đang làm: nhãn AI nhấp nháy, vòng xoay ở luồng đang chạy, ba chấm khi AI đang trả lời. Tắt hết khi người dùng bật giảm chuyển động.
- Ngoại lệ, chỉ cho trang công khai (`/`, `/login`, `/register`, `/terms`): cuộn mượt (`useSmoothScroll`, Lenis) và đoạn văn tĩnh hiện dần một lần khi mở trang (`RevealText`, 0,5 giây mỗi dòng, trượt 12px) và các khối tĩnh hiện lần lượt một lần khi mở trang (`RevealBlock`, 0,45 giây mỗi ô, trượt 12px). Toàn bộ chuỗi xong trong khoảng 1 giây. Không lặp, không chạy nền. Không áp dụng cho form, lỗi, cảnh báo, vùng live hay nội dung người dùng nhập. Khi bật giảm chuyển động thì không chạy cả hai, chữ hiện ngay. Từ 02/12/2026, trang giới thiệu có thêm cảnh 3D (theo yêu cầu của người dùng): chỉ vẽ khi chuyển mục, đổi cỡ hoặc đổi giao diện, không tự chạy nền; khi bật giảm chuyển động thì sang thẳng hình đích, khối không tan thành hạt và mục không mờ dần; không có WebGL thì cảnh ẩn và nội dung vẫn đầy đủ. three.js chỉ được nạp ở trang này. Màn hình ứng dụng giữ cuộn mặc định.

## Quyết định mặc định (chờ xác nhận)

- Nhãn AI là ô vuông đen chữ "AI", không dùng logo.
- Điện thoại chưa phải ưu tiên; chỉ đảm bảo không vỡ bố cục dưới 860px.
- Trang chức năng thay chỗ khung chat, không hiển thị song song.

## Component

Bố cục: AppShell. Chat: ChatMessage, Composer. Luồng việc: ThreadList, ThreadSummary, ProactiveNotice. Khối AI: AgentStep, ResultCard. Rủi ro: RiskBadge, RiskAlert. Thao tác: Button, UndoToast. Mỗi component có trang hướng dẫn riêng nói khi nào dùng và cần truyền gì.

Cách cài theme vào repo nằm ở mục "Cài vào repo".


## Bảng token màu

Tên biến trùng tên shadcn nên component shadcn có sẵn tự đổi theo. Dùng qua Tailwind (`bg-background`, `text-muted-foreground`, `border-border`, `text-risk-high`...), không viết mã màu trực tiếp.

| Token | Sáng | Tối | Dùng cho |
|---|---|---|---|
| `background` | `#ffffff` | `#0a0a0a` | Nền trang, khung chat, thẻ. Toàn hệ thống dùng nền phẳng một màu. |
| `foreground` | `#0a0a0a` | `#f5f5f5` | Chữ chính. Đọc được trên background, card, popover, muted, sidebar (≥15:1). |
| `card` | `{background}` | `{background}` | Nền thẻ: khối bước AI, thẻ kết quả. Cùng màu nền trang, tách bằng viền border. |
| `card-foreground` | `{foreground}` | `{foreground}` | Chữ trên card. |
| `popover` | `#ffffff` | `#141414` | Menu, dropdown, tooltip, dialog, toast. |
| `popover-foreground` | `{foreground}` | `{foreground}` | Chữ trên popover. |
| `primary` | `#0a0a0a` | `#f5f5f5` | Nút chính (Duyệt, Gửi), mục sidebar đang chọn, nhãn AI. Ở dark mode đảo thành trắng. |
| `primary-foreground` | `#ffffff` | `#0a0a0a` | Chữ và icon trên nền primary. |
| `secondary` | `#f4f4f4` | `#171717` | Nút phụ có nền, tin nhắn của người dùng trong chat. |
| `secondary-foreground` | `{foreground}` | `{foreground}` | Chữ trên secondary. |
| `muted` | `#f4f4f4` | `#171717` | Vùng phụ: khung AI hỏi lại, khung Cách tính, tin nhắn người dùng. |
| `muted-foreground` | `#5c5c5c` | `#a3a3a3` | Chữ phụ: nguồn số liệu, giờ, nhãn KPI, placeholder. Đọc được trên background và muted (≥6:1). |
| `accent` | `#efefef` | `#1f1f1f` | Nền hover của nút ghost, mục sidebar, chip. |
| `accent-foreground` | `{foreground}` | `{foreground}` | Chữ trên accent. |
| `destructive` | `{risk-high}` | `{risk-high}` | Hành động phá hủy (xóa, hủy đơn) và lỗi nhập liệu. |
| `border` | `#e4e4e4` | `#262626` | Viền thẻ, đường kẻ bảng, đường chia vùng. Là cách chính để tách khối, thay cho đổ bóng. |
| `input` | `#8a8a8a` | `#737373` | Viền ô nhập, ô chat, checkbox. ≥3:1 trên background ở cả hai theme. |
| `ring` | `{foreground}` | `{foreground}` | Viền focus bàn phím: 2px liền, cách 2px. |
| `risk-low` | `#166534` | `#4ade80` | Rủi ro Thấp, trạng thái thành công (Đã duyệt, Đã ghi sổ), tiền tăng. Chữ trên background và risk-low-soft. |
| `risk-low-soft` | `#edf7ef` | `#0f2417` | Nền huy hiệu rủi ro Thấp. |
| `risk-mid` | `#8a4b00` | `#f5b544` | Rủi ro Trung bình, trạng thái chờ (Chờ thanh toán). Chữ trên background và risk-mid-soft. |
| `risk-mid-soft` | `#fbf3e4` | `#2a1f0a` | Nền huy hiệu rủi ro Trung bình. |
| `risk-high` | `#b42318` | `#f87171` | Rủi ro Cao, cảnh báo lừa đảo, lỗi, tiền giảm. Chữ trên background và risk-high-soft. |
| `risk-high-soft` | `#fdeeed` | `#2e1313` | Nền huy hiệu rủi ro Cao. |
| `success` | `{risk-low}` | `{risk-low}` | Bí danh của risk-low cho trạng thái thành công. |
| `warning` | `{risk-mid}` | `{risk-mid}` | Bí danh của risk-mid cho trạng thái chờ. |
| `chart-1` | `#0a0a0a` | `#f5f5f5` | Chuỗi chính trong biểu đồ. |
| `chart-2` | `#5c5c5c` | `#a3a3a3` | Chuỗi thứ hai (kỳ trước). |
| `chart-3` | `#8a8a8a` | `#737373` | Chuỗi thứ ba. |
| `chart-4` | `#b5b5b5` | `#525252` | Chuỗi thứ tư. |
| `chart-5` | `#d9d9d9` | `#333333` | Phần còn lại, nhóm Khác. |
| `brand` | `#0b6f49` | `#90c92c` | Chữ nhấn, nút chính, ô số bước, biểu tượng (trang công khai và giao diện ứng dụng). |
| `brand-foreground` | `#ffffff` | `#08301f` | Chữ trên brand (trang công khai và giao diện ứng dụng). |
| `brand-soft` | `#f1f8e4` | `#111a0e` | Nền khu đầu trang, nền ô biểu tượng (trang công khai và giao diện ứng dụng). |
| `brand-panel` | `#0b4f35` | `#0b4f35` | Nền dải số liệu và khối kêu gọi cuối trang (trang công khai và giao diện ứng dụng). |
| `brand-panel-foreground` | `#ffffff` | `#ffffff` | Chữ chính và viền focus trên brand-panel (trang công khai và giao diện ứng dụng). |
| `brand-panel-muted` | `#d6e9dc` | `#d6e9dc` | Chữ phụ và đường chia trên brand-panel (trang công khai và giao diện ứng dụng). |
| `brand-highlight` | `#90c92c` | `#90c92c` | Số lớn và nút trên brand-panel (trang công khai và giao diện ứng dụng). |
| `brand-highlight-foreground` | `#08301f` | `#08301f` | Chữ trên brand-highlight (trang công khai và giao diện ứng dụng). |
| `sidebar` | `#fafafa` | `#0f0f0f` | Nền sidebar trái. |
| `sidebar-foreground` | `{foreground}` | `{foreground}` | Chữ trong sidebar. |
| `sidebar-primary` | `{primary}` | `{primary}` | Nền mục đang chọn trong sidebar (đảo màu). |
| `sidebar-primary-foreground` | `{primary-foreground}` | `{primary-foreground}` | Chữ mục đang chọn. |
| `sidebar-accent` | `{accent}` | `{accent}` | Hover trong sidebar. |
| `sidebar-accent-foreground` | `{accent-foreground}` | `{accent-foreground}` | Chữ khi hover trong sidebar. |
| `sidebar-border` | `{border}` | `{border}` | Viền phải của sidebar. |
| `sidebar-ring` | `{ring}` | `{ring}` | Focus trong sidebar. |

## Bo góc, khoảng cách, bóng

| Token | Giá trị | Dùng cho |
|---|---|---|
| `radius-none` | 0px | Khung app, sidebar, thẻ, khối bước AI, thẻ kết quả, dialog, bảng. |
| `radius-xs` | 2px | Nút, ô nhập, ô chat, chip, huy hiệu, mục sidebar. Không có mức bo nào lớn hơn. |
| `space-1` | 4px | Icon với chữ. |
| `space-2` | 8px | Giữa các nút, chip. |
| `space-3` | 12px | Padding khối nhỏ, giữa các bước AI. |
| `space-4` | 16px | Padding thẻ, giữa các tin nhắn liền nhau. |
| `space-5` | 20px | Lề hai bên khung chat. |
| `space-6` | 24px | Giữa các nhóm tin nhắn, lề trên feed. |
| `space-8` | 32px | Giữa các vùng lớn của trang chức năng. |

Trong Tailwind: `rounded-sm`, `rounded-md`, `rounded-lg` đều ra 2px; `rounded-xl` trở lên ra 0px; `shadow-overlay` cho lớp nổi. Viết `rounded-none` cho khung và thẻ.
