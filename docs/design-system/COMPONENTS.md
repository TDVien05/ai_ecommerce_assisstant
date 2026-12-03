# Component Flowy

Import từ `@/components/flowy`. Ví dụ đầy đủ nằm ở `client/src/pages/DesignSystemPage.tsx` (route `/design-system`).

## Bố cục

```tsx
<AppShell
  shopName="Lan Closet"
  hubPending={2}
  features={features}        // { id, label, icon }[]
  sessions={sessions}        // ChatHistoryItem[]: { id, title, updatedAt }, mới nhất trước
  onDeleteSession={remove}   // trả Promise; ném lỗi thì hộp thoại hiện lý do
  activeId={active}          // "hub" (phiên mới) | id phiên | id luồng | id trang chức năng
  onNavigate={setActive}
  topbar={<b className="font-semibold">Chat trung tâm</b>}
>
  <ChatFeed>{/* tin nhắn */}</ChatFeed>
  <ChatFooter><Composer onSubmit={...} /></ChatFooter>
</AppShell>
```

- `AppShell`: sidebar 232px (Chat trung tâm, Lịch sử chat, Chức năng) và vùng chính. Mở app luôn vào `activeId="hub"`, một phiên mới chưa lưu. `hideHub` bỏ Chat trung tâm và lịch sử chat, `settingsLabel` đổi tên mục cuối; dùng cho khung của tài khoản nhân viên.
- Mỗi mục `features` có thể kèm `notice: { count, detail, tone? }`: số việc đang chờ cạnh tên trang (sidebar và thanh điều hướng hẹp), `detail` nói rõ việc gì và là `title` của nút. `tone: 'alert'` dùng màu `risk-high` cho cảnh báo rủi ro; còn lại dùng `brand`. `count` bằng 0 thì không hiện. Ví dụ ở `/design-system`.
- `ChatHistoryList`: lịch sử phiên chat trong sidebar, hiện 8 phiên đầu và nút "Xem thêm". Nút xóa mở hộp thoại nói rõ đề xuất chưa duyệt sẽ bị bỏ. `AppShell` đã dùng sẵn.
- `SkipLink`: liên kết "Bỏ qua đến nội dung chính", chỉ hiện khi được focus; trang cần có `<main id="main" tabIndex={-1}>`. `AppShell` và đầu trang công khai đã có sẵn; xem `/design-system` (bấm Tab khi vừa mở trang).
- `ChatFeed`, `ChatFooter`: vùng cuộn và đáy khung chat. Cột chat tối đa 680px.
- `ThreadBreadcrumb`, `ThreadScope`: đường dẫn "Chat trung tâm / tên luồng" ở thanh trên và dòng phạm vi đầu luồng.

## Logo

`<FlowyMark />`: ký hiệu logo 24px, đổi cỡ qua `className`. Ảnh trang trí (`alt=""`), luôn đặt cạnh chữ "Flowy". Dùng ở sidebar, thanh điều hướng hẹp của `AppShell` và đầu trang công khai; ví dụ xem trên `/design-system`.

## Chat

| Component | Dùng khi |
|---|---|
| `AssistantMessage` | Tin của AI. Con là chữ ngắn rồi các khối. `live` khi AI đang trả lời. |
| `AssistantText` | Văn bản AI với đoạn, xuống dòng, danh sách đầu dòng và chữ đậm; HTML được hiển thị như văn bản. |
| `UserMessage` | Tin của người dùng, có thể kèm `files`. |
| `Composer` | Ô chat. `onSubmit(text, files)`, tối đa 3 `suggestions`; chọn một tệp sao kê CSV hoặc XLSX. |
| `DayDivider` | Dải ngày giữa feed. |

## Luồng việc

| Component | Dùng khi |
|---|---|
| `ThreadList` | Danh sách luồng trong sidebar. Trạng thái `alert`, `waiting`, `running`, `done`; tự sắp theo mức cần chú ý. |
| `ThreadSummary` | AI báo vào chat trung tâm khi luồng chờ duyệt hoặc xong. Một luồng một thẻ. Không có nút Duyệt ở đây. |
| `ProactiveNotice` | Tin ở đầu chat trung tâm khi có việc cần chú ý. Có nút mở trang hoặc luồng, và nút bỏ qua. Có thể ghép `ResultCard` trong phần nội dung để hiện số liệu và nguồn. |
| `ThreadStatusIcon`, `StateLabel` | Ký hiệu 10px và nhãn trạng thái viết hoa. |

## Khối AI

| Component | Dùng khi |
|---|---|
| `AgentStep` | Một lần AI làm việc trong luồng: các bước, câu hỏi lại (`questions`), Duyệt, Hoàn tác. `state`: `working`, `waiting`, `done`, `undone`, `failed`. |
| `ResultCard` | Số liệu từ máy chủ, tối đa 3 ô chính, có nguồn và `how` (Cách tính). `details` hiển thị các dòng số tiền bổ sung trong cùng thẻ. `unit: 'count'` dùng cho số lượng. |
| `DataTable` | Bảng dữ liệu do máy chủ trả về, hiển thị số tiền với `Money`, số lượng riêng, nguồn và cách tính. |
| `RiskAlert` | Cảnh báo lừa đảo mức `mid` hoặc `high`, danh sách lý do, một hành động an toàn (bỏ `onSafeAction` khi người xem không được xử lý). |
| `Block*` | Khung chung để tự dựng khối AI mới. |

## Nhỏ

- `Money`: `<Money value={8420000} />`, `size="lg"` cho số chính. Số âm hiện "−".
- `CustomerAvatar`: đặt cạnh tên khách. Dùng ảnh từ máy chủ với `referrerPolicy="no-referrer"`, tự hiện chữ cái đầu khi thiếu ảnh hoặc ảnh tải lỗi. Có thể truyền `version` và `onImageError` để báo ảnh hết hạn.
- `BarChart`: `<BarChart points={[{ label: '26/11', value: 250000 }]} />` cho chuỗi tiền do nguồn dữ liệu cung cấp (vẽ bằng Recharts, màu `brand`, không hiệu ứng); `horizontal` cho nhãn dài như tên sản phẩm, `label` là mô tả cho trình đọc màn hình. Luôn kèm bảng số liệu và nguồn ở màn hình sử dụng.
- Bảng của trang Báo cáo dùng Ignite UI Grid Lite (`features/reports/ReportGrid.tsx`, bấm tiêu đề cột để sắp xếp), theo yêu cầu của người dùng ngày 03/12/2026. Trang khác vẫn dùng `Table` shadcn.
- `RiskBadge level="low|mid|high"` và `OrderStatusBadge status="pending|approved|cancelled|new"`.
- `toastDone('Đã ghi 14 giao dịch vào sổ.', onUndo)`: thông báo sau khi ghi dữ liệu, có Hoàn tác 10 giây. Đặt `<Toaster />` (đã có trong `App.tsx`).
- `Button` shadcn: `default` cho hành động chính (một nút mỗi khối), `outline` cho phụ, `ghost` cho thanh công cụ, `destructive` cho xóa. Nút trong khối AI dùng `size="lg"`.
- `AgentStep` có thể nhận `onSkip` và `skipLabel` để bỏ qua đề xuất, `actionsDisabled` để khóa thao tác khi đang gửi yêu cầu, `extra` để ghép ô nhập chuyên biệt và `canUndo={false}` cho tin nhắn đã gửi không thể hoàn tác.
- `Badge` shadcn có thêm biến thể `risk-low`, `risk-mid`, `risk-high`.

## Giao diện ứng dụng

- `AppShell`: thêm prop `userActions` (đổi giao diện, đăng xuất) hiện ở đầu ứng dụng. `topbar` là thanh tiêu đề trang.
- `<PageTitle icon={BookOpen} title="Sổ thu chi" subtitle="..." />`: ô biểu tượng, tên trang và mô tả trong `topbar`. Không phải thẻ tiêu đề; trang vẫn cần một `h1` (có thể `sr-only`).
- `<EmptyState icon title description note actions headingLevel />`: màn chưa có dữ liệu; `note` hiện trong khung nét đứt, `actions` chỉ gồm lối đi màn hình vốn có. Không có icon thì dùng `FlowyMark`. Ví dụ ở trang `/design-system`.

## Chuyển động (chỉ trang công khai)

`<RevealText text="..." className="..." />`: đoạn văn hiện dần từng dòng một lần khi mở trang. Chỉ truyền chữ tĩnh, không truyền nội dung người dùng nhập, lỗi hay cảnh báo. Không dùng trong chat và trang chức năng. Khi bật giảm chuyển động, component là đoạn văn thường.

`<RevealBlock delay={0.1} className="grid sm:grid-cols-3">...</RevealBlock>`: các ô con trực tiếp hiện lần lượt và trượt lên một lần khi mở trang. Đặt lớp lưới ở `className`. Không bọc nút hành động, form, lỗi, cảnh báo, vùng live hay nội dung người dùng nhập. Khi bật giảm chuyển động, component là div thường. Bên trong dùng `AnimatedContent` của React Bits (`client/src/components/AnimatedContent.tsx`, mã bên thứ ba); không import trực tiếp ở màn hình.

`RevealText` bên trong dùng `SplitText` của React Bits (`client/src/components/SplitText.tsx`, mã bên thứ ba, giấy phép trong `THIRD_PARTY_LICENSES/`). Không import trực tiếp `SplitText` ở màn hình.

Cuộn mượt: `useSmoothScroll()` (`@/hooks/useSmoothScroll`) đã gọi trong `PublicShell`. Không gọi thêm ở nơi khác.

## Kiểu chữ dùng chung

`@/lib/typography`: `eyebrow` (nhãn viết hoa nhỏ màu thương hiệu), `eyebrowMuted` (cùng dáng, màu phụ), `sectionTitle` (tiêu đề trang công khai 28px), `subTitle` (tiêu đề khối 18px), `lead` (đoạn giải thích), `hairlineItem` (dòng liệt kê có đường kẻ trên), `cta` (kích cỡ nút hành động chính, dùng cùng `size="lg"`). Trang công khai và trang chức năng cùng lấy từ đây; không viết lại các chuỗi này ở nơi khác.

## Form

`FormField`, `StatusItem`, `OptionRow` (`@/components/flowy`, file `FormField.tsx`). Dùng cho đăng nhập, đăng ký, Cấu hình Facebook, Cấu hình ngân hàng và phần secret SePay:

| Component | Dùng khi |
|---|---|
| `FormField` | Một ô nhập có nhãn; truyền `id` khi nơi khác cần tìm ô theo mã (khung báo lỗi của đăng nhập, đăng ký). `hint` là gợi ý, `error` là lỗi, `status` là kết quả kiểm tra ("Đang kiểm tra…", "Mật khẩu đúng."). `secret="mật khẩu"` thêm nút hiện/ẩn có tên "Hiện mật khẩu"; danh từ không được chứa chữ của `label` để tên nút không lẫn với tên ô. |
| `StatusItem` | Một dòng trạng thái trong `<ul>`: `tone` là `good`, `bad`, `warn` hoặc `idle`, kèm chữ. |
| `OptionRow` | Một ô tích bật/tắt với dòng giải thích gắn bằng `aria-describedby` (`helpId` khi cần id cố định). |

## Cảnh 3D (chỉ trang giới thiệu và đăng nhập, đăng ký)

`SlideStage` (`features/auth/landing3d/`): trang một màn hình; mỗi con là một mục, `labels` là tên mục cho trình đọc màn hình và danh sách nhảy mục (chỉ hiện khi focus bàn phím). Cuộn chuột, vuốt hoặc phím mũi tên chuyển mục; khối three.js tan thành hạt rồi xếp thành hình ứng với mục. Số mục phải bằng số hình trong `shapes.ts`. Dùng cùng `<PublicShell fixed>`. Mục không đang xem bị `inert`.

`BlockFigure` (`landing3d/BlockFigure.tsx`): một hình khối đứng yên, `stage` là số thứ tự hình trong `shapes.ts`, mở thẳng ở hình đó. `AuthLayout` dùng nó ở bên phải form và không nạp three.js khi màn hẹp hơn 860px. Chỉ để trang trí (`aria-hidden`); không có WebGL thì không hiện gì. Không dùng ở màn hình khác; không export qua `@/components/flowy` để three.js không vào gói của ứng dụng.

## Quy tắc ghép màn hình mới

- Màn hình AI (chat, luồng): dùng `AppShell` + `ChatFeed` + `Composer`.
- Trang chức năng (Sổ thu chi, Đơn hàng...): thay chỗ khung chat, tiêu đề `h1` 22px, bảng bằng `Table` shadcn (viền `border`, số tiền căn phải dùng `Money`).
- Mọi dữ liệu thật đi qua `src/lib/api.ts`. Trang `/design-system` dùng dữ liệu mẫu và có thể xóa trước khi triển khai.
