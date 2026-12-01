# Danh sách công cụ của trợ lý AI Flowy

Tài liệu này giới thiệu ngắn gọn các công cụ mà trợ lý AI trong khung chat có thể dùng để giúp chủ shop. Chi tiết kỹ thuật nằm ở [tools-context.md](tools-context.md).

## Nguyên tắc chung

- Trợ lý chỉ làm việc với dữ liệu của chính cửa hàng đang đăng nhập.
- Công cụ **xem** thì chạy ngay và không thay đổi gì.
- Công cụ **thay đổi** chỉ tạo ra một thẻ đề xuất. Chủ shop bấm duyệt thì mới có thay đổi, và phần lớn thay đổi có thể hoàn tác.
- Trợ lý không tự tính tiền, không đánh dấu đơn đã thanh toán và không tự gửi tin cho khách. Chế độ tự gửi chỉ dành cho bot Messenger, xem mục cuối.

## Nhóm xem số liệu

| Công cụ | Làm gì |
|---|---|
| Tra cứu dữ liệu (`query_data`) | Tìm, lọc và tổng hợp dữ liệu của shop như đơn hàng, sổ thu chi, cảnh báo và trạng thái gửi Messenger. Ví dụ "Có bao nhiêu tin khách chờ duyệt?" |
| Báo cáo (`get_report`) | Cho biết doanh thu, chi phí, lãi và dòng tiền của một khoảng thời gian, có thể so sánh với kỳ trước. |
| Tóm tắt thu chi (`get_summary`) | Tổng thu và tổng chi trong một khoảng thời gian. |
| Danh sách thu chi (`list_ledger`) | Liệt kê các khoản thu chi trong một khoảng thời gian. |
| Thống kê hoạt động (`get_activity`) | Đếm số khoản thu chi và số đơn hàng mới tạo. |
| Danh sách đơn hàng (`list_orders`) | Xem các đơn hàng, có thể lọc theo trạng thái. |
| Chi tiết đơn hàng (`get_order`) | Xem một đơn cụ thể theo mã thanh toán. |

## Nhóm sổ sách và điều hướng

| Công cụ | Làm gì |
|---|---|
| Xuất sổ kế toán (`export_ledger_book`) | Chuẩn bị sổ kế toán để tải về dạng PDF hoặc Excel. Ví dụ: "Xuất mẫu sổ tháng này." |
| Mẫu sổ (`ledger_book`) | Liệt kê và gợi ý mẫu sổ, xem trước sổ, và cho biết doanh thu từ đầu năm so với ngưỡng thuế. |
| Mở trang (`open_page`) | Tạo nút bấm để mở nhanh đúng trang cần xem, như đơn hàng, sổ, báo cáo, cảnh báo gian lận hay cài đặt. Trợ lý không tự chuyển trang. |

## Nhóm sao kê ngân hàng

| Công cụ | Làm gì |
|---|---|
| Sao kê (`statement`) | Xem lịch sử các lần nhập sao kê và xem trước nội dung tệp. Đối chiếu sao kê với sổ thu chi. Đề xuất nhập sao kê thành các khoản thu chi, hoặc hoàn tác một lần nhập. Chỉ nhận tệp CSV hoặc Excel. |

## Nhóm đề xuất thay đổi

| Công cụ | Làm gì |
|---|---|
| Đề xuất thay đổi (`propose_change`) | Soạn một thẻ để chủ shop duyệt, có thể gồm tối đa 20 thay đổi. Dùng để ghi hoặc sửa khoản thu chi, tạo hoặc cập nhật đơn hàng, xử lý cảnh báo, sửa tên shop, quản lý sản phẩm, khách hàng và việc cần làm, bật hoặc tắt AI cho từng cuộc trò chuyện, soạn nháp tin nhắn cho khách. Đổi tài khoản nhận tiền là tính năng nhạy cảm, đang tắt mặc định và cần nhập lại mật khẩu. |

Với tin nhắn khách, chọn một hội thoại, sửa nội dung và bấm **Duyệt và gửi tin**. Flowy dùng Trang đã kết nối và kiểm tra cửa sổ trả lời 24 giờ. Chat trung tâm nhắc khi bot có bản nháp chờ duyệt. [Hướng dẫn Messenger](MESSENGER.md)

## Những việc trợ lý không làm

- Đánh dấu đơn hàng đã thanh toán.
- Tạo hoặc sửa giao dịch ngân hàng, hay ghép giao dịch vào đơn.
- Đổi tài khoản đăng nhập, mật khẩu hay khóa kết nối.
- Xem hoặc sửa dữ liệu của cửa hàng khác.
- Gửi tin hàng loạt hoặc gửi khi chưa được duyệt.

## Khi AI không khả dụng

Trợ lý chuyển sang chế độ cơ bản: chỉ trả lời được các câu hỏi xem số liệu và đơn hàng đơn giản, không đề xuất thay đổi nào.

## Bot Messenger

Khi bạn bật **Tự gửi**, bot Messenger tự gửi **tin tư vấn** đã qua kiểm tra. Khiếu nại, hoàn tiền, yêu cầu huỷ, thiếu hàng và những tin không qua kiểm tra vẫn chờ bạn xử lý. Tin bạn nhờ trợ lý trong khung chat soạn vẫn cần bạn duyệt.

Nếu máy chủ bật đặt hàng, bot báo giá cho khách (giá, phí giao hàng giả lập, tổng tiền). Khi khách đồng ý:

- Bật **Tự động tạo đơn**: Flowy tạo đơn chờ thanh toán và gửi khách tin chuyển khoản kèm mã QR.
- Tắt: đơn chờ bạn trong **Bot Messenger**. Bạn bấm **Duyệt và tạo đơn** thì khách mới nhận mã QR. Bạn bấm **Từ chối** thì khách không nhận tin nào.

Trợ lý AI không xác nhận tiền; chỉ SePay mới chuyển đơn sang đã thanh toán. Chi tiết ở [tools.md](tools.md).
