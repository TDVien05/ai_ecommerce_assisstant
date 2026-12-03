<h1 align="center">Flowy</h1>

<p align="center"><b>Trợ lý vận hành dòng tiền bằng AI cho hộ kinh doanh</b></p>

<p align="center">
  <a href="https://flowy.vientruong.site">Dùng thử</a> ·
  <a href="#tài-khoản-dùng-thử">Tài khoản</a> ·
  <a href="#tính-năng-chính">Tính năng</a> ·
  <a href="#kiến-trúc">Kiến trúc</a> ·
  <a href="#chạy-bằng-docker-compose">Cài đặt</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/landing-dark.png">
  <img alt="Trang giới thiệu Flowy" src="docs/images/landing.png">
</picture>

**Flowy** là trợ lý vận hành dòng tiền bằng AI dành cho hộ kinh doanh bán hàng trực tuyến. Chủ cửa hàng trao đổi với Flowy trong một khung chat trung tâm để tra cứu số liệu, ghi sổ thu chi, nhập sao kê ngân hàng, xử lý đơn hàng và cảnh báo. Song song, Flowy hỗ trợ chăm sóc khách hàng qua Facebook Messenger: tư vấn sản phẩm, báo giá và tạo đơn chờ thanh toán, với tiền về được xác nhận tự động qua SePay.

Sản phẩm được phát triển cho **MoMo Tech Contest 2026** với chủ đề *Imagine The Future Workspace*, lấy con người làm trung tâm và AI làm động lực.

[Trang web Flowy](https://flowy.vientruong.site)

---

## Mục lục

1. [Tài khoản dùng thử](#tài-khoản-dùng-thử)
2. [Bài toán](#bài-toán)
3. [Giải pháp](#giải-pháp)
4. [Giao diện](#giao-diện)
5. [Tính năng chính](#tính-năng-chính)
6. [Nguyên tắc an toàn](#nguyên-tắc-an-toàn)
7. [Kiến trúc](#kiến-trúc)
8. [Chạy bằng Docker Compose](#chạy-bằng-docker-compose)
9. [Kiểm thử](#kiểm-thử)
10. [Biến môi trường](#biến-môi-trường)
11. [Cấu trúc thư mục](#cấu-trúc-thư-mục)
12. [Tài liệu kỹ thuật](#tài-liệu-kỹ-thuật)
13. [Tài sản có sẵn](#tài-sản-có-sẵn)
14. [Thư viện mã nguồn mở](#thư-viện-mã-nguồn-mở)
15. [Công cụ AI đã dùng](#công-cụ-ai-đã-dùng)
16. [Dữ liệu](#dữ-liệu)
17. [Giới hạn hiện tại](#giới-hạn-hiện-tại)
18. [Nhóm phát triển](#nhóm-phát-triển)
19. [Giấy phép bên thứ ba](#giấy-phép-bên-thứ-ba)

---

## Tài khoản dùng thử

Đăng nhập tại <https://flowy.vientruong.site>.

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Chủ cửa hàng | `vientruong@gmail.com` | `123456` |
| Nhân viên 1 | `staff1@gmail.com` | `12345678` |
| Nhân viên 2 | `staff2@gmail.com` | `12345678` |

Tài khoản nhân viên xem đơn hàng và đổi trạng thái đơn (không được hủy đơn), xem sản phẩm (không thấy giá vốn), xem cảnh báo, dùng hộp thư Messenger và duyệt bản nháp, yêu cầu đặt hàng. Các chức năng còn lại chỉ dành cho chủ cửa hàng.

Các tài khoản này chỉ có trên bản triển khai ở địa chỉ trên. Khi chạy trên máy, xem [Tài khoản khi chạy trên máy](#tài-khoản-khi-chạy-trên-máy).

---

## Bài toán

Hộ kinh doanh bán hàng trực tuyến thường quản lý đơn hàng, tin nhắn khách hàng, giao dịch ngân hàng và sổ thu chi trên nhiều công cụ rời rạc. Việc đối chiếu chuyển khoản với đơn hàng, ghi sổ theo mẫu của cơ quan thuế và trả lời khách liên tục tiêu tốn nhiều thời gian. Đồng thời, các hình thức lừa đảo như gửi ảnh chuyển khoản giả hoặc chuyển thiếu tiền dễ bị bỏ sót khi xử lý thủ công.

## Giải pháp

Flowy đặt AI làm lớp vận hành, còn chủ cửa hàng giữ vai trò người quyết định:

- **AI đọc và đề xuất, con người duyệt.** Trợ lý được đọc dữ liệu của cửa hàng để trả lời và phân tích. Mọi thay đổi dữ liệu do AI đề xuất đều hiển thị dưới dạng thẻ chờ duyệt và có thể hoàn tác.
- **Số liệu đến từ máy chủ, không do mô hình tự tính.** Giá, tồn kho, tổng tiền và trạng thái thanh toán luôn được truy vấn từ cơ sở dữ liệu thông qua công cụ.
- **Tiền chỉ được xác nhận bởi ngân hàng.** Chỉ webhook biến động số dư của SePay, đã xác thực chữ ký, mới chuyển đơn sang trạng thái đã thanh toán. AI không có công cụ nào để làm việc này.

## Giao diện

Trang giới thiệu dùng cảnh 3D bằng Three.js, hỗ trợ chế độ sáng, chế độ tối và màn hình điện thoại.

<table>
  <tr>
    <td width="70%"><img alt="Trang giới thiệu, chế độ tối" src="docs/images/landing-dark.png"></td>
    <td width="30%"><img alt="Trang giới thiệu trên điện thoại" src="docs/images/landing-mobile.png"></td>
  </tr>
  <tr>
    <td align="center">Máy tính, chế độ tối</td>
    <td align="center">Điện thoại</td>
  </tr>
</table>

## Tính năng chính

### Trợ lý AI cho chủ cửa hàng

- Khung chat trung tâm, tách thành nhiều phiên hội thoại có lịch sử; phản hồi được truyền theo thời gian thực qua Server-Sent Events.
- Công cụ xem số liệu: tra cứu dữ liệu tổng quát (`query_data`), báo cáo doanh thu, chi phí, lãi và dòng tiền có so sánh kỳ trước (`get_report`), danh sách và chi tiết đơn hàng, tóm tắt thu chi.
- Công cụ đề xuất thay đổi (`propose_change`): một thẻ duyệt có thể gồm tối đa 20 thay đổi, áp dụng cho sổ thu chi, đơn hàng, cảnh báo, sản phẩm, khách hàng, việc cần làm, bản nháp tin nhắn và thông tin cửa hàng.
- Nhập sao kê ngân hàng từ tệp CSV hoặc Excel: xem trước, đối chiếu với sổ, đề xuất ghi sổ, hoàn tác cả lần nhập. Dòng nghi ngờ hoặc phân loại chưa chắc chắn cần chủ cửa hàng chọn.
- Thông báo chủ động khi phát hiện tình huống cần chú ý, kèm nút mở đúng trang liên quan.
- Chế độ luật dự phòng: khi nhà cung cấp AI không khả dụng, trợ lý vẫn trả lời các câu hỏi xem số liệu cơ bản và không đề xuất thay đổi.

### Sổ sách và báo cáo

- Sổ thu chi và giao dịch ngân hàng có API máy chủ đầy đủ.
- Mẫu sổ kế toán cho hộ kinh doanh theo Thông tư 152/2025/TT-BTC (mặc định S1a-HKD), xem trước và xuất PDF hoặc Excel; theo dõi doanh thu lũy kế so với ngưỡng doanh thu chịu thuế.
- Báo cáo doanh thu, chi phí, lợi nhuận và dòng tiền theo kỳ.

### Chăm sóc khách hàng qua Messenger

- Kết nối Trang Facebook bằng mã truy cập riêng của từng cửa hàng, mã hóa khi lưu.
- Hộp thư cập nhật trực tiếp; bot AI soạn bản nháp trả lời, chủ cửa hàng sửa và duyệt trước khi gửi. Flowy kiểm tra cửa sổ trả lời 24 giờ của Meta.
- Chế độ **Tự gửi** (mặc định tắt, cần nhập lại mật khẩu): chỉ tin tư vấn vượt qua bộ kiểm tra của máy chủ mới được gửi tự động. Khiếu nại, hoàn tiền, hủy đơn, thiếu hàng và tin chưa chắc chắn luôn chờ chủ cửa hàng.
- Nhận đơn qua chat (bật bằng cờ máy chủ): máy chủ báo giá, tính phí giao hàng và tạo đơn chờ thanh toán kèm mã VietQR sau khi khách đồng ý. Chủ cửa hàng chọn tạo đơn tự động hoặc duyệt từng đơn.

### Thanh toán và chống gian lận

- Mỗi cửa hàng kết nối tài khoản SePay của chính mình; tiền về thẳng tài khoản ngân hàng của cửa hàng, nền tảng không giữ tiền hộ.
- Webhook SePay được xác thực bằng HMAC-SHA256 với khóa riêng của từng cửa hàng, chống gửi lại và chống trùng giao dịch.
- Đối soát tự động: đủ tiền thì đơn chuyển `PAID`, ghi sổ thu và trừ tồn kho trong một giao dịch cơ sở dữ liệu; chuyển thiếu, chuyển muộn, chuyển thừa hoặc không khớp đơn đều tạo việc cần làm cho chủ cửa hàng.
- Lớp kiểm tra gian lận theo luật cứng cho mọi sự kiện webhook (chữ ký không hợp lệ, người gửi trong danh sách chặn, sai tài khoản nhận, giao dịch chiều ra, mã thanh toán bị dùng lại), hiển thị trên trang cảnh báo theo ba mức rủi ro.

## Nguyên tắc an toàn

| Nguyên tắc | Cách thực hiện |
|---|---|
| Con người duyệt mọi thay đổi | Công cụ thay đổi chỉ tạo thẻ đề xuất. Dữ liệu chỉ đổi sau khi chủ cửa hàng bấm duyệt. |
| Có thể hoàn tác | Mỗi thay đổi được ghi vào nhật ký thay đổi và hoàn tác được nếu dữ liệu chưa bị sửa tiếp. |
| AI không xác nhận tiền | Không tồn tại công cụ đánh dấu đơn đã thanh toán hoặc ghép giao dịch vào đơn. Ảnh chụp chuyển khoản của khách không bao giờ được dùng làm căn cứ. |
| Thao tác nhạy cảm cần xác thực lại | Đổi tài khoản nhận tiền, bật tự gửi tin nhắn hoặc tự gửi tin thanh toán yêu cầu nhập lại mật khẩu. Đổi tài khoản nhận tiền đang tắt mặc định. |
| Cô lập dữ liệu | Mọi truy vấn gắn với cửa hàng đang đăng nhập; kiểm thử riêng cho việc cô lập giữa các cửa hàng. |
| Bảo vệ bí mật | Mã truy cập Messenger và khóa webhook được mã hóa AES-256-GCM. Ngữ cảnh gửi cho mô hình được lọc số tài khoản, số điện thoại, địa chỉ và token. |
| Giới hạn chi phí | Hạn mức lượt AI mỗi cửa hàng mỗi ngày, giới hạn số vòng gọi công cụ và thời gian chờ cho mỗi lần gọi mô hình. |

## Kiến trúc

```text
                 ┌──────────────────────────────┐
  Chủ cửa hàng ─►│ React 19 + Vite + shadcn/ui  │
                 └──────────────┬───────────────┘
                                │ REST + SSE
                 ┌──────────────▼───────────────┐      ┌──────────────────────┐
                 │          Express 5           │─────►│ Nhà cung cấp AI       │
  Khách hàng ───►│  routes → controllers →      │      │ (tương thích OpenAI) │
  (Messenger)    │  services → repositories     │      └──────────────────────┘
       ▲         │                              │
       │         │  • Agent chủ cửa hàng        │◄──── Webhook Meta Messenger
  Graph API ◄────│  • Bot Messenger             │
                 │  • Đối soát thanh toán       │◄──── Webhook SePay (HMAC)
                 └──────────────┬───────────────┘
                                │
                 ┌──────────────▼───────────────┐
                 │        PostgreSQL 17         │
                 └──────────────────────────────┘
```

| Thành phần | Công nghệ |
|---|---|
| Giao diện | React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, React Router 7, Three.js cho trang giới thiệu. Hệ thống thiết kế Flowy: đen trắng, góc vuông, màu chỉ dùng cho ba mức rủi ro. |
| Máy chủ | Node.js 22, Express 5 (ES modules), zod cho kiểm tra đầu vào, pino cho nhật ký, ExcelJS cho nhập xuất bảng tính. |
| Cơ sở dữ liệu | PostgreSQL 17, migration SQL đánh số, truy vấn qua `pg` và TypeORM dùng chung một pool. |
| AI | Lớp gọi chat completions tương thích OpenAI (đội dùng OpenRouter), cho phép chọn mô hình riêng cho agent, bot, phân loại, đọc ảnh và chấm rủi ro; có chế độ giả lập để chạy không cần khóa. |
| Tích hợp | Meta Graph API (Messenger), SePay (webhook biến động số dư), VietQR. |
| Triển khai | Giao diện trên Vercel, API và PostgreSQL trên Railway. `Dockerfile` ở thư mục gốc đóng gói cả hai thành một ảnh. |

### Agent và công cụ

Mỗi tin nhắn của chủ cửa hàng đi qua vòng lặp công cụ: mô hình chọn công cụ, máy chủ kiểm tra đầu vào bằng schema rồi thực thi, kết quả được trả lại cho mô hình đến khi có câu trả lời hoặc chạm giới hạn số vòng. Công cụ chia thành hai nhóm:

- **Công cụ xem** chạy ngay, chỉ đọc dữ liệu của cửa hàng hiện tại.
- **Công cụ thay đổi** chỉ sinh thẻ đề xuất. Khi được duyệt, máy chủ áp dụng thay đổi trong giao dịch cơ sở dữ liệu và ghi nhật ký để hoàn tác.

Danh sách đầy đủ: [docs/tools-doc.md](docs/tools-doc.md) (bản dễ đọc) và [docs/tools-context.md](docs/tools-context.md) (bản kỹ thuật).

### Bộ nhớ hội thoại

Mỗi phiên chat trung tâm lưu lịch sử trong PostgreSQL. Khi gọi mô hình, máy chủ:

1. Lấy tối đa 60 tin gần nhất của phiên.
2. Giữ các lượt gần nhất trong ngân sách lịch sử (`ASSISTANT_HISTORY_TOKENS`, mặc định 6.000 token) và rút gọn từng tin cũ (`ASSISTANT_MESSAGE_TOKENS`, mặc định 1.500 token).
3. Tóm tắt kết quả công cụ của các lượt trước thành bản tóm lược an toàn, loại bỏ trường riêng tư như số điện thoại, địa chỉ, số tài khoản và token.
4. Đính kèm bối cảnh ngắn của cửa hàng: cảnh báo đang mở, đề xuất chờ duyệt, đơn chờ thanh toán, khoản thu chi chưa phân loại và bản nháp Messenger chờ duyệt. Bối cảnh này chỉ để định hướng; muốn nêu số liệu hoặc thay đổi dữ liệu, mô hình vẫn phải gọi công cụ.
5. Nạp sở thích và quy ước đã lưu cho cửa hàng trong **Cài đặt → Trí nhớ của trợ lý** (tối đa 30 mục, `ASSISTANT_MEMORY_TOKENS` mặc định 600). Ghi nhớ từ chat cần chủ cửa hàng duyệt.
6. Với phiên dài, chạy tóm tắt cuộn sau khi trả lời để giữ mục tiêu, quyết định và việc đang dở khi các lượt cũ ra khỏi cửa sổ.
7. Tính cả lời nhắc hệ thống, định nghĩa công cụ và tin hiện tại vào giới hạn tổng (`AI_CONTEXT_LIMIT_TOKENS`, mặc định 32.000 token). Tin hiện tại luôn được giữ nguyên.

Bot Messenger dùng 20 tin gần nhất của cuộc trò chuyện cùng hồ sơ khách hàng đã biết; nội dung khách gửi được đặt trong vùng đánh dấu dữ liệu để hạn chế chèn lệnh.

### Luồng đặt hàng và thanh toán qua Messenger

```text
Khách nhắn tin ─► Bot tư vấn (tra sản phẩm, tồn kho từ DB)
              ─► quote_order: máy chủ tính giá, phí giao hàng, gửi báo giá
              ─► Khách đồng ý ─► create_order: đơn AWAITING_PAYMENT + mã VietQR, hạn 30 phút
              ─► Khách chuyển khoản ─► Webhook SePay (HMAC) ─► Đối soát
              ─► PAID: ghi sổ thu, trừ tồn kho, nhắn xác nhận cho khách
```

## Chạy bằng Docker Compose

Toàn bộ môi trường phát triển chạy trong Docker Compose gồm ba dịch vụ: `db` (PostgreSQL 17), `server` (Express, tự chạy migration khi khởi động) và `client` (Vite).

**Yêu cầu:** Docker Engine và Docker Compose v2.

1. Tạo tệp cấu hình máy chủ. Docker Compose đọc biến môi trường từ `server/.env`, không đọc `.env` ở thư mục gốc cho máy chủ.

   ```bash
   cp server/.env.example server/.env
   ```

   Trên PowerShell: `Copy-Item server/.env.example server/.env`. Tối thiểu cần đặt `JWT_SECRET`; đặt thêm `APP_ENCRYPTION_KEY` nếu dùng Messenger hoặc SePay. Để chạy không cần khóa AI, đặt `AI_MOCK=true`.

2. Khởi động:

   ```bash
   docker compose up -d --build
   ```

3. Truy cập:

   | Dịch vụ | Địa chỉ |
   |---|---|
   | Giao diện | <http://localhost:5173> |
   | API | <http://localhost:4000> (kiểm tra: `/health`) |
   | PostgreSQL | `localhost:5432` |

### Tài khoản khi chạy trên máy

Đặt `SEED_ACCOUNTS_PASSWORD` trong `server/.env` trước khi khởi động. Máy chủ sẽ tạo ba tài khoản chủ cửa hàng còn thiếu: `thuha@flowy.demo`, `minhanh@flowy.demo`, `hoaian@flowy.demo`, dùng chung mật khẩu đó. Chi tiết: [docs/SETUP.md](docs/SETUP.md).

Các lệnh thường dùng:

```bash
docker compose ps
docker compose logs -f server
docker compose exec server npm run migrate      # chạy migration
docker compose exec server npm run seed         # nạp dữ liệu mẫu
docker compose exec client npm run build
docker compose exec client npm run lint
docker compose down
```

## Kiểm thử

```bash
# Kiểm thử máy chủ (node:test)
docker compose exec server npm test

# Kiểm thử đầu cuối: PostgreSQL tạm, AI giả lập, Meta giả lập, trình duyệt Playwright
docker compose -f docker-compose.e2e.yml up --build --abort-on-container-exit --exit-code-from e2e
docker compose -f docker-compose.e2e.yml down -v
```

Bộ kiểm thử máy chủ bao phủ vòng lặp agent, duyệt và hoàn tác, ngân sách ngữ cảnh, lọc dữ liệu riêng tư, nhập sao kê, chính sách tự gửi Messenger, nhận đơn qua bot, xác thực webhook SePay, đối soát thanh toán và cô lập dữ liệu giữa các cửa hàng.

## Biến môi trường

Mẫu đầy đủ kèm chú thích nằm trong [server/.env.example](server/.env.example), [client/.env.example](client/.env.example) và [.env.example](.env.example) (chỉ dùng cho PostgreSQL trong Docker Compose).

| Nhóm | Biến chính | Ghi chú |
|---|---|---|
| Máy chủ | `PORT`, `CORS_ORIGIN`, `SERVE_CLIENT_DIR` | `CORS_ORIGIN` nhận nhiều origin, phân cách bằng dấu phẩy. |
| Cơ sở dữ liệu | `DATABASE_URL`, `DB_POOL_MAX` | Docker Compose tự ghi đè `DATABASE_URL`. |
| Đăng nhập | `JWT_SECRET` | Ở production cần tối thiểu 32 ký tự. |
| Mã hóa | `APP_ENCRYPTION_KEY` | Khóa AES-256-GCM cho bí mật lưu trong DB. Không đổi sau khi đã lưu dữ liệu. |
| AI | `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, `AI_MODEL_*`, `AI_MOCK`, `AI_DAILY_RUN_LIMIT`, `AI_TIMEOUT_MS` | Để trống khóa hoặc mô hình thì AI tắt và hệ thống dùng chế độ luật. |
| Bộ nhớ hội thoại | `ASSISTANT_HISTORY_TOKENS`, `ASSISTANT_MESSAGE_TOKENS`, `ASSISTANT_MEMORY_TOKENS`, `ASSISTANT_SUMMARY_TOKENS`, `ASSISTANT_SUMMARY_DAILY_LIMIT`, `AI_CONTEXT_LIMIT_TOKENS` | Xem mục [Bộ nhớ hội thoại](#bộ-nhớ-hội-thoại). |
| Messenger | `FB_APP_ID`, `FB_APP_SECRET`, `FB_VERIFY_TOKEN`, `GRAPH_API_VERSION`, `MESSENGER_AUTO_SEND_*`, `MESSENGER_AUTO_ORDER_*` | Tự gửi và tự nhận đơn tắt mặc định. |
| SePay | `SEPAY_WEBHOOK_SECRET`, `SEPAY_WEBHOOK_API_KEY`, `SIM_WEBHOOK_SECRET` | Khóa riêng của từng cửa hàng được cấu hình trong ứng dụng; hai biến đầu chỉ cho tuyến cũ một cửa hàng. |
| Tài khoản demo | `DEMO_EMAIL`, `DEMO_PASSWORD`, `SEED_ACCOUNTS_*`, `DEMO_SHOP_TTL_HOURS` | Để trống nếu không dùng. |
| Giao diện | `VITE_API_BASE_URL`, `VITE_MOCK_API`, `API_PROXY_TARGET` | Biến `VITE_` được đóng gói vào mã trình duyệt, không đặt bí mật. |

Không đưa tệp `.env`, khóa, mật khẩu hoặc token vào kho mã. Ngoại lệ duy nhất là mật khẩu của các [tài khoản dùng thử](#tài-khoản-dùng-thử) công khai.

## Cấu trúc thư mục

```text
.
├── client/                     Ứng dụng React
│   └── src/
│       ├── components/         Component dùng chung và hệ thống thiết kế
│       ├── features/           Theo tính năng: app (chat), ledger, ledgerTemplates, transactions,
│       │                       orders, products, alerts, messenger, reports, settings, auth
│       ├── lib/                Lớp gọi API, tiện ích
│       └── pages/              Trang giới thiệu, ứng dụng, trang hệ thống thiết kế
├── server/                     API Express
│   ├── src/
│   │   ├── app.js              Điểm khởi động: middleware, router, tác vụ nền
│   │   ├── config/             Đọc và kiểm tra biến môi trường
│   │   ├── controllers/        Xử lý yêu cầu và phản hồi
│   │   ├── db/                 Kết nối PostgreSQL, migration SQL, seed
│   │   ├── errors/             Lớp lỗi và bảng mã lỗi tập trung
│   │   ├── lib/                Tiện ích: mã thanh toán, mã hóa bí mật, nhật ký
│   │   ├── middlewares/        Xác thực, chữ ký webhook, giới hạn tần suất, xử lý lỗi
│   │   ├── models/             Model TypeORM
│   │   ├── repositories/       Truy vấn dữ liệu theo bảng
│   │   ├── routes/             Định tuyến API và webhook
│   │   ├── services/
│   │   │   ├── ai/             Client mô hình, vòng lặp công cụ, lời nhắc hệ thống
│   │   │   ├── assistant/      Agent chủ cửa hàng, công cụ, duyệt, hoàn tác, ngữ cảnh hội thoại
│   │   │   ├── messenger/      Bot, hộp thư, bản nháp, tự gửi, nhận đơn
│   │   │   ├── payments/       Đối soát và kiểm tra gian lận
│   │   │   ├── orders/         Đơn hàng, báo giá, phí giao hàng, hết hạn thanh toán
│   │   │   └── finance/ …      Sổ thu chi, mẫu sổ, báo cáo
│   │   └── validators/         Schema zod cho đầu vào
│   ├── scripts/                Lệnh bảo trì: seed tài khoản, sản phẩm, nhập lịch sử Messenger
│   └── test/                   Kiểm thử máy chủ
├── e2e/                        Kiểm thử đầu cuối bằng Playwright
├── docs/                       Tài liệu kỹ thuật và hệ thống thiết kế
├── docker-compose.yml          Môi trường phát triển
├── docker-compose.e2e.yml      Môi trường kiểm thử đầu cuối
└── Dockerfile                  Ảnh production gộp giao diện và API
```

## Tài liệu kỹ thuật

| Tài liệu | Nội dung |
|---|---|
| [Bàn giao kỹ thuật](docs/handover/README.md) | Phần đã triển khai, giới hạn còn lại, thứ tự đọc mã và cách tái kiểm |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Kiến trúc tổng thể và luồng dữ liệu |
| [API.md](docs/API.md) | Danh sách API |
| [DATABASE.md](docs/DATABASE.md) | Lược đồ cơ sở dữ liệu |
| [AI_AGENT.md](docs/AI_AGENT.md) | Nguyên tắc agent, công cụ bot, ngữ cảnh hội thoại |
| [tools-doc.md](docs/tools-doc.md) | Danh sách công cụ của trợ lý, viết cho người dùng |
| [MESSENGER.md](docs/MESSENGER.md) | Kết nối Messenger, chế độ trả lời, kiểm thử |
| [PAYMENTS.md](docs/PAYMENTS.md), [PAYMENT_ANTI_SCAM.md](docs/PAYMENT_ANTI_SCAM.md) | Mô hình thanh toán nhiều cửa hàng, quy trình xác thực và đối soát |
| [SETUP.md](docs/SETUP.md) | Cài đặt và triển khai |
| [design-system/](docs/design-system/README.md) | Hệ thống thiết kế Flowy |

## Tài sản có sẵn

Mã, dữ liệu và tài nguyên không do nhóm tự tạo, được đưa vào sản phẩm:

| Tài sản | Vị trí hoặc cách dùng | Nguồn và giấy phép |
|---|---|---|
| Component `SplitText`, `AnimatedContent` | `client/src/components/` | [React Bits](https://reactbits.dev), MIT kèm Commons Clause |
| Component giao diện cơ bản (button, card, dialog, input, table, tabs…) | `client/src/components/ui/` | [shadcn/ui](https://ui.shadcn.com), MIT |
| Dữ liệu xã, phường trước và sau sáp nhập 2025 | `server/src/lib/shipping/places.json` (đã rút gọn) | [Dorabot](https://github.com/Dorabot-io/sap-nhap-2025), CC BY 4.0 |
| Phông chữ Geist | Giao diện web, qua `@fontsource-variable/geist` | SIL OFL 1.1 |
| Phông chữ Roboto | Xuất PDF, lấy từ gói `pdfmake` | Google Fonts, theo giấy phép của phông Roboto đi kèm gói |
| Biểu tượng Lucide | Giao diện web, qua `lucide-react` | ISC |

## Thư viện mã nguồn mở

Phiên bản theo các gói đã cài khi viết tài liệu. Danh sách đầy đủ kèm phụ thuộc gián tiếp nằm trong các tệp `package-lock.json`.

### Máy chủ

| Thư viện | Phiên bản | Giấy phép | Dùng cho |
|---|---|---|---|
| express | 5.3.0 | MIT | Máy chủ HTTP |
| zod | 4.6.7 | MIT | Kiểm tra đầu vào |
| pg | 8.23.1 | MIT | Kết nối PostgreSQL |
| typeorm | 1.1.3 | MIT | Model và truy vấn |
| bcrypt | 6.0.0 | MIT | Băm mật khẩu |
| jsonwebtoken | 9.0.3 | MIT | Đăng nhập JWT |
| multer | 2.5.0 | MIT | Tải tệp lên |
| exceljs | 4.4.0 | MIT | Đọc và ghi bảng tính |
| yauzl | 3.4.0 | MIT | Đọc tệp nén |
| pino, pino-http | 10.4.0, 11.0.0 | MIT | Nhật ký |
| dotenv | 18.0.10 | BSD-2-Clause | Đọc biến môi trường |
| nodemon, pino-pretty | 3.1.14, 13.2.0 | MIT | Công cụ phát triển |

### Giao diện

| Thư viện | Phiên bản | Giấy phép | Dùng cho |
|---|---|---|---|
| react, react-dom | 19.3.1 | MIT | Giao diện |
| react-router-dom | 7.18.7 | MIT | Định tuyến |
| tailwindcss, @tailwindcss/vite | 4.3.5 | MIT | Kiểu trình bày |
| tw-animate-css | 1.4.0 | MIT | Hiệu ứng CSS |
| shadcn | 4.23.1 | MIT | Thêm component và kiểu nền |
| @base-ui/react | 1.9.0 | MIT | Thành phần giao diện không kiểu |
| class-variance-authority | 0.7.1 | Apache-2.0 | Biến thể component |
| cn | 0.5.2 | MIT | Ghép lớp CSS |
| next-themes | 0.4.6 | MIT | Chế độ sáng, tối |
| sonner | 2.0.8 | MIT | Thông báo nổi |
| lucide-react | 1.81.0 | ISC | Biểu tượng |
| @fontsource-variable/geist | 5.3.0 | OFL-1.1 | Phông chữ |
| three | 0.187.0 | MIT | Cảnh 3D trang giới thiệu |
| lenis | 1.3.29 | MIT | Cuộn mượt |
| recharts | 2.15.4 | MIT | Biểu đồ |
| igniteui-grid-lite | 0.12.0 | MIT | Bảng báo cáo |
| @react-pdf/renderer, react-pdf-charts | 4.9.2, 1.0.2 | MIT | Xuất báo cáo PDF |
| pdfmake | 0.2.20 | MIT | Xuất sổ PDF |
| exceljs | 4.4.0 | MIT | Xuất Excel |
| vite, @vitejs/plugin-react | 8.4.0, 6.3.0 | MIT | Đóng gói và máy chủ phát triển |
| typescript | 7.0.2 | Apache-2.0 | Kiểm tra kiểu |
| oxlint | 1.95.0 | MIT | Kiểm tra mã |

`gsap` 3.15.1 và `@gsap/react` 2.1.2 (hiệu ứng chuyển động) **không phải mã nguồn mở**: hai gói dùng giấy phép [GSAP Standard "no charge"](https://gsap.com/standard-license).

### Hạ tầng và kiểm thử

| Thành phần | Phiên bản | Dùng cho |
|---|---|---|
| Node.js | Ảnh Docker `node:22-slim` | Chạy máy chủ và đóng gói giao diện |
| PostgreSQL | Ảnh Docker `postgres:17-alpine` | Cơ sở dữ liệu |
| Playwright | 1.55.1 (Apache-2.0) | Kiểm thử đầu cuối |

## Công cụ AI đã dùng

### Trong quá trình phát triển

- Claude (Claude Code, mô hình Claude Opus 5.5 và Claude Sonnet 5.5) và OpenAI Codex: hỗ trợ viết mã, viết kiểm thử, rà soát mã, soạn tài liệu và slide.
- Mọi mã do AI đề xuất đều được thành viên nhóm đọc lại, chạy thử và chỉnh sửa trước khi đưa vào nhánh chính.
- Quy định dành cho agent AI trong kho mã nằm ở [AGENTS.md](AGENTS.md) và [CLAUDE.md](CLAUDE.md).

### Trong sản phẩm

- Flowy gọi mô hình ngôn ngữ qua API tương thích OpenAI ([OpenRouter](https://openrouter.ai)) cho 4 vai trò: trợ lý chủ shop, bot Messenger, phân loại (gồm giao dịch trong sao kê) và đọc ảnh chuyển khoản. Vai trò chấm rủi ro gian lận mới ở mức cấu hình và lời nhắc; kiểm tra gian lận hiện dựa trên luật cứng.
- Mô hình cho từng vai trò được chọn bằng các biến `AI_MODEL*`.
- AI không xác nhận thanh toán: việc này dựa trên webhook ngân hàng. Thay đổi dữ liệu do trợ lý chủ shop đề xuất đều qua thẻ duyệt và hoàn tác được. Bot Messenger chỉ tự gửi tin hoặc tự tạo đơn khi chủ shop bật chế độ tương ứng.

## Dữ liệu

Toàn bộ dữ liệu demo (cửa hàng, sản phẩm, giao dịch, hội thoại) là dữ liệu tổng hợp do nhóm tự tạo, không chứa dữ liệu cá nhân hay dữ liệu thật của bên thứ ba.

## Giới hạn hiện tại

Nhóm công bố rõ các giới hạn để người đánh giá hiểu đúng phạm vi của sản phẩm:

- **Hạn mức AI lưu trong bộ nhớ tiến trình.** Bộ đếm lượt mỗi ngày đặt lại khi máy chủ khởi động lại và chưa dùng chung giữa nhiều tiến trình.
- **Ước lượng token.** Ngân sách ngữ cảnh dựa trên ước lượng của máy chủ, chưa dùng bộ đếm token của nhà cung cấp.
- **Phí giao hàng là giả lập** theo vùng và số lượng sản phẩm, chưa kết nối đơn vị vận chuyển.
- **Thiếu hàng khi tiền về.** Nếu tồn kho đã hết lúc nhận tiền, đơn vẫn chuyển `PAID` và hệ thống chưa tự cảnh báo thiếu hàng.
- **Mẫu sổ kế toán.** S2d-HKD và S3a-HKD chưa có dữ liệu nhập xuất tồn và nghĩa vụ thuế khác; các mẫu cần đối chiếu với văn bản gốc trước khi dùng để kê khai.
- **Đổi tài khoản nhận tiền qua trợ lý** đang tắt mặc định (`ASSISTANT_SENSITIVE_ENABLED=false`) cho đến khi hoàn tất kiểm thử tổng.
- **Messenger.** Gửi tin cho khách ngoài phạm vi thử nghiệm cần Meta duyệt quyền ứng dụng (App Review). Tự gửi tin có nội dung thanh toán chưa được bật.
- **Kiểm tra gian lận** hiện dựa trên luật cứng; chấm điểm rủi ro bằng mô hình mới ở mức cấu hình và lời nhắc.
- **Năng lực của mô hình.** AI có thể hiểu sai yêu cầu hoặc phân loại chưa chính xác. Thiết kế duyệt trước và hoàn tác được nhằm giữ quyền quyết định ở chủ cửa hàng trong những trường hợp đó.

## Nhóm phát triển

**FearOfUnemployment**, sinh viên năm 4 ngành Kỹ thuật phần mềm, Trường Đại học FPT, TP. Hồ Chí Minh. Phân công dưới đây được tổng hợp từ lịch sử commit của kho mã.

| Thành viên | GitHub | Vai trò và đóng góp chính |
|---|---|---|
| Nguyễn Phương Duy | [@duyphuongz](https://github.com/duyphuongz) | Trưởng nhóm, quản lý sản phẩm. Trợ lý AI cho chủ cửa hàng: agent, công cụ đọc và đề xuất thay đổi, luồng duyệt và hoàn tác, thông báo chủ động, nhập và đối chiếu sao kê, bộ nhớ hội thoại. Hộp thư Messenger với bản nháp chờ duyệt, gửi qua hàng đợi và cập nhật trực tiếp. Hệ thống thiết kế, khung ứng dụng và phần lớn giao diện (sổ thu chi, mẫu sổ Thông tư 152, báo cáo, cảnh báo). Đăng nhập JWT, kiểm thử đầu cuối. |
| Trương Đoàn Viên | [@TDVien05](https://github.com/TDVien05) | Khởi tạo kho mã, Docker Compose và kiến trúc phân lớp máy chủ (route, controller, service, repository, validator, xử lý lỗi tập trung). Lớp AI tương thích OpenAI, vòng lặp công cụ và chế độ luật dự phòng. Bot Messenger nhận đơn, chính sách tự gửi, duyệt đơn từ bot, phí giao hàng. Phiên chat trung tâm, trang giới thiệu 3D. Triển khai Vercel và Railway, cấu hình dịch vụ bên thứ ba. |
| Nguyễn Hữu Thịnh | [@JonhLearnCode](https://github.com/JonhLearnCode) | Lược đồ cơ sở dữ liệu theo đặc tả và nhật ký hoàn tác. Đường ống webhook thống nhất với lớp kiểm tra gian lận theo luật cứng. Đối soát thanh toán SePay theo từng cửa hàng. Quản lý sản phẩm (CRUD, nhập Excel, tìm kiếm). Trang cài đặt cửa hàng: tài khoản nhận tiền, khóa webhook SePay, xác nhận bằng mật khẩu. Dữ liệu và tài khoản demo. |

## Giấy phép bên thứ ba

Thông tin giấy phép của thư viện và tài nguyên bên thứ ba nằm trong thư mục [THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES).
