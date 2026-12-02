# Luồng trợ lý chủ cửa hàng

## Đọc từ giao diện đến cơ sở dữ liệu

| Bước | Điều cần nắm | Tệp nên đọc |
|---|---|---|
| Mở chat và chọn phiên | `/app` mở cuộc trò chuyện mới. `/sessions/:id` mở phiên đã lưu. `AppShell` hiển thị lịch sử và nút Chat trung tâm. | [AppPage.tsx](../../client/src/pages/AppPage.tsx), [AppShell.tsx](../../client/src/components/flowy/AppShell.tsx), [ChatView.tsx](../../client/src/features/app/ChatView.tsx) |
| Gửi tin và nhận cập nhật | UI gửi `POST /api/assistant/messages` và nhận snapshot cùng cập nhật qua SSE. Logic giảm sự kiện và khối giao diện làm việc trên hợp đồng `types.ts`. | [http.ts](../../client/src/lib/ai/http.ts), [types.ts](../../client/src/lib/ai/types.ts), [useFlowy.ts](../../client/src/features/app/useFlowy.ts), [BlockView.tsx](../../client/src/features/app/BlockView.tsx) |
| Nhận yêu cầu ở máy chủ | Route chạy validator trước controller. Dịch vụ nhận `shopId` và `userId` từ phiên xác thực, khóa lượt trong cùng phiên, lưu tin và gửi sự kiện. | [Route](../../server/src/routes/assistant/assistant.js), [validator](../../server/src/validators/assistant/assistant.validator.js), [controller](../../server/src/controllers/assistant/assistant.controller.js), [assistant.service.js](../../server/src/services/assistant/assistant.service.js) |
| Tra cứu và tạo đề xuất | Agent đăng ký công cụ đọc và `propose_change`. Kết quả tiền và trạng thái lấy từ máy chủ. Thẻ `AgentStep` chờ duyệt. Thao tác duyệt hoặc hoàn tác đi qua giao dịch và nhật ký hành động. | [agent.js](../../server/src/services/assistant/agent.js), [change.js](../../server/src/services/assistant/tools/change.js), [steps.js](../../server/src/services/assistant/steps.js), [approval.js](../../server/src/services/assistant/approval.js) |
| Lưu trạng thái | Repository chứa truy vấn. Migration SQL là nguồn lược đồ, còn model TypeORM mô tả bảng cho ứng dụng. Nếu thêm cột, tạo migration mới và cập nhật model tương ứng. | [Repository của trợ lý](../../server/src/repositories/assistant/), [Model của trợ lý](../../server/src/models/assistant/), [DATABASE.md](../DATABASE.md#owner-assistant) |

## Bốn nguồn ngữ cảnh

| Nguồn | Phạm vi và thời điểm đọc | Tệp nên đọc |
|---|---|---|
| Lịch sử và kết quả công cụ | Theo cửa hàng và phiên. `assistant_messages.context` giữ tóm lược có mã định danh để hiểu các câu như “cái đó”. Lịch sử bỏ thông báo lỗi và lượt bị gián đoạn. Trạng thái thẻ duyệt được dựng từ bản ghi hiện tại. | [history.js](../../server/src/services/assistant/context/history.js), [digest.js](../../server/src/services/assistant/context/digest.js), [privacy.js](../../server/src/services/assistant/context/privacy.js), [migration context](../../server/src/db/migrations/assistant_message_context.sql) |
| Bối cảnh nghiệp vụ | Theo cửa hàng. Nạp số đếm và nhãn trạng thái cho cảnh báo, đề xuất, đơn chờ thanh toán và kết nối. Bộ đệm giữ tối đa 30 giây. Khi nguồn lỗi hoặc chậm, chat tiếp tục. | [snapshot.service.js](../../server/src/services/assistant/context/snapshot.service.js) |
| Trí nhớ dài hạn | Theo cửa hàng, dùng chung giữa các phiên, tối đa 30 mục. Trong Cài đặt, người dùng sửa trực tiếp. Khi ghi nhớ hoặc quên qua chat, máy chủ tạo thẻ chờ duyệt và đối chiếu nguồn trước khi ghi. Xóa phiên giữ trí nhớ dài hạn. | [MemorySettings.tsx](../../client/src/features/settings/MemorySettings.tsx), [API client](../../client/src/lib/ai/memory.ts), [memory.service.js](../../server/src/services/assistant/memory.service.js), [change-memory.js](../../server/src/services/assistant/tools/change-memory.js), [migration memories](../../server/src/db/migrations/assistant_memories.sql) |
| Tóm tắt cuộn | Theo phiên. Máy chủ lên lịch sau khi trả lời nếu phần chưa tóm tắt vượt 130% ngân sách lịch sử. Khi bản tóm tắt được đưa vào lời nhắc, bỏ các lượt đến mốc `summary_upto_seq`. Phiên đã xóa không đọc hoặc cập nhật tóm tắt được. | [summary.service.js](../../server/src/services/assistant/summary.service.js), [summary.md](../../server/src/services/ai/prompts/summary.md), [repository phiên](../../server/src/repositories/assistant/assistantSession.repository.js), [migration summary](../../server/src/db/migrations/assistant_summary.sql) |

`assembleContext()` áp dụng cùng ngân sách cho lời nhắc hệ thống, bối cảnh nghiệp vụ, trí nhớ, tóm tắt, lịch sử, định nghĩa công cụ và tin hiện tại. Hệ thống giữ nguyên tin hiện tại và ưu tiên các lượt gần nhất. Mặc định dành 6.000 token cho lịch sử, 1.500 cho mỗi tin cũ và 8.000 dự phòng trong giới hạn tổng 32.000. [Mã lắp ngữ cảnh](../../server/src/services/assistant/context/index.js) · [Ngân sách](../../server/src/services/assistant/context/budget.js) · [Cấu hình](../../server/.env.example)

## Quy tắc khi sửa

- Giữ ranh giới theo `shopId` ở mọi đường đọc và ghi. Khi nạp thêm dữ liệu vào lời nhắc, áp dụng lọc trường nhạy cảm và giới hạn kích thước ở máy chủ. Giữ khối dữ liệu cách biệt với yêu cầu hiện tại. [Lời nhắc của trợ lý](../../server/src/services/ai/prompts/agent.md)
- Giữ tiền, giá, tồn kho và trạng thái thanh toán từ công cụ máy chủ. Hiển thị số tiền qua `Money` và nguồn qua `ResultCard` hoặc công cụ hiển thị tương ứng. Công cụ AI chỉ đề xuất các thay đổi hợp lệ để người dùng duyệt. [Quy tắc AI](../AI_AGENT.md#principles) · [Quy tắc giao diện](../../AGENTS.md)
- Tách chat của chủ cửa hàng và hội thoại khách trên Messenger. Khi sửa kết nối Trang, gửi tin, bản nháp hoặc chế độ tự gửi, bắt đầu từ mô-đun Messenger. [Tài liệu Messenger](../MESSENGER.md) · [send.service.js](../../server/src/services/messenger/send.service.js) · [MessengerPage.tsx](../../client/src/features/messenger/MessengerPage.tsx)

## Tìm lỗi theo triệu chứng

| Triệu chứng | Điểm kiểm tra đầu tiên |
|---|---|
| Câu hỏi “cái đó” mất đối tượng | Xem lượt trước có lưu tóm lược công cụ và mã hay không. Kiểm tra cùng `conversation_id`, cửa sổ token và trạng thái thẻ. [digest.js](../../server/src/services/assistant/context/digest.js) · [history.js](../../server/src/services/assistant/context/history.js) |
| Cài đặt còn mục trí nhớ nhưng chat không dùng | Kiểm tra cửa hàng hiện tại, mục còn hoạt động, bộ lọc nội dung và ngân sách riêng. Xem `GET /api/assistant/memories` trên chính tài khoản đó. [memory.service.js](../../server/src/services/assistant/memory.service.js) |
| Phiên dài chưa có tóm tắt | Xem ngưỡng kích hoạt, hạn mức, lần thử gần nhất và cấu hình `AI_MODEL_CLASSIFY`. Có thể đặt `ASSISTANT_SUMMARY_DAILY_LIMIT=0` để dừng việc tạo tóm tắt mới. Các bản hợp lệ đã lưu vẫn đọc được. [summary.service.js](../../server/src/services/assistant/summary.service.js) |
| Thẻ vẫn hiện chưa duyệt hoặc không hoàn tác được | Đối chiếu trạng thái bước trong DB với sự kiện SSE. Kiểm tra xem đối tượng đã thay đổi sau lúc tạo thẻ hoặc sau lúc duyệt chưa. [approval.js](../../server/src/services/assistant/approval.js) · [events.md](../events.md) |
