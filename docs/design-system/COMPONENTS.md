# Component Flowy

Import từ `@/components/flowy`. Ví dụ đầy đủ nằm ở `client/src/pages/DesignSystemPage.tsx` (route `/design-system`).

## Bố cục

```tsx
<AppShell
  shopName="Lan Closet"
  hubPending={2}
  threads={threads}          // ThreadItem[]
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

- `AppShell`: sidebar 232px (Chat trung tâm, Lịch sử chat, Luồng việc, Chức năng) và vùng chính. Mở app luôn vào `activeId="hub"`, một phiên mới chưa lưu.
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
| `RiskAlert` | Cảnh báo lừa đảo mức `mid` hoặc `high`, danh sách lý do, một hành động an toàn. |
| `Block*` | Khung chung để tự dựng khối AI mới. |

## Nhỏ

- `Money`: `<Money value={8420000} />`, `size="lg"` cho số chính. Số âm hiện "−".
- `CustomerAvatar`: đặt cạnh tên khách. Dùng ảnh từ máy chủ với `referrerPolicy="no-referrer"`, tự hiện chữ cái đầu khi thiếu ảnh hoặc ảnh tải lỗi. Có thể truyền `version` và `onImageError` để báo ảnh hết hạn.
- `BarChart`: `<BarChart points={[{ label: '26/11', value: 250000 }]} />` cho chuỗi tiền do nguồn dữ liệu cung cấp; luôn kèm bảng số liệu và nguồn ở màn hình sử dụng.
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

## Quy tắc ghép màn hình mới

- Màn hình AI (chat, luồng): dùng `AppShell` + `ChatFeed` + `Composer`.
- Trang chức năng (Sổ thu chi, Đơn hàng...): thay chỗ khung chat, tiêu đề `h1` 22px, bảng bằng `Table` shadcn (viền `border`, số tiền căn phải dùng `Money`), và nút "Hỏi AI về trang này" trên thanh trên.
- Mọi dữ liệu thật đi qua `src/lib/api.ts`. Trang `/design-system` dùng dữ liệu mẫu và có thể xóa trước khi triển khai.
