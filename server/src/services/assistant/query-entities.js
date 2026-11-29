// Only these server-owned expressions may enter a query. User input never supplies SQL.
const col = (sql, label, kind = 'text', extra = {}) => ({ sql, label, kind, ...extra })
const id = col('t.id', 'Mã')
const created = col('t.created_at', 'Ngày tạo', 'date')
const note = (sql, label) => col(sql, label, 'text', { untrusted: true })
const phone = (sql) => col(`CASE WHEN ${sql} IS NULL THEN NULL WHEN length(${sql}) <= 4 THEN repeat('*',length(${sql})) ELSE repeat('*',length(${sql})-4) || right(${sql},4) END`, 'Điện thoại', 'text', { masked: true })
const address = (sql) => col(`CASE WHEN ${sql} IS NULL THEN NULL ELSE '[đã ẩn]' END`, 'Địa chỉ', 'text', { masked: true })
export const entities = {
  ledger: { source: 'sổ thu chi', table: 'ledger_entries t', scope: 't.shop_id', fields: { id, type: col('t.type','Loại'), kind: col('t.kind','Phân loại'), channel: col('t.channel','Kênh'), category: col('t.category','Nhóm'), amount: col('t.amount','Số tiền','money'), note: note('t.note','Nội dung'), occurredAt: col('t.occurred_at','Ngày giao dịch','date') } },
  orders: { source: 'đơn hàng', table: 'orders t LEFT JOIN customers c ON c.id=t.customer_id AND c.shop_id=t.shop_id', scope: 't.shop_id', fields: { id, code: col('t.payment_code','Mã đơn'), status: col('t.status','Trạng thái'), total: col('t.total','Tổng đơn','money'), customerName: note('c.name','Tên khách'), shippingName: col('t.shipping_name','Người nhận'), phone: phone('t.shipping_phone'), address: address('t.shipping_address'), createdAt: created } },
  order_items: { source: 'dòng hàng trong đơn', table: 'order_items t JOIN orders o ON o.id=t.order_id', scope: 'o.shop_id', fields: { id, orderId: col('t.order_id','ID đơn'), orderCode: col('o.payment_code','Mã đơn'), name: col('t.name_snapshot','Tên hàng'), quantity: col('t.quantity','Số lượng','number'), unitPrice: col('t.unit_price','Đơn giá','money'), lineTotal: col('(t.unit_price::numeric*t.quantity)','Thành tiền','money'), unitCost: col('t.unit_cost','Giá vốn','money'), orderedAt: col('o.created_at','Ngày tạo đơn','date') } },
  products: { source: 'sản phẩm', table: 'products t', scope: 't.shop_id', fields: { id, name: col('t.name','Tên'), sku: col('t.sku','Mã hàng'), price: col('t.price','Giá','money'), cost: col('t.cost','Giá vốn','money'), stock: col('t.stock','Tồn kho','number'), active: col('t.is_active','Đang bán','boolean'), category: col('t.category','Danh mục'), season: col('t.season','Mùa'), tags: col("array_to_string(t.tags, ', ')","Thẻ"), createdAt: created } },
  customers: { source: 'khách hàng', table: 'customers t', scope: 't.shop_id', fields: { id, name: col('t.name','Tên khách'), phone: phone('t.phone'), address: address('t.address'), createdAt: created } },
  payments: { source: 'giao dịch ngân hàng đã gắn cửa hàng', table: 'payment_transactions t', scope: 't.shop_id', fields: { id, gateway: col('t.gateway','Ngân hàng'), type: col('t.transfer_type','Chiều giao dịch'), amount: col('t.transfer_amount','Số tiền','money'), status: col('t.match_status','Đối soát'), occurredAt: col('t.transaction_date','Ngày giao dịch','date'), description: note('t.content','Nội dung') } },
  files: { source: 'tệp sao kê', table: 'assistant_files t', scope: 't.shop_id', fields: { id, name: note('t.name','Tên tệp'), mime: col('t.mime','Loại tệp'), size: col('t.size','Kích thước byte','number'), createdAt: created } },
  imports: { source: 'lần nhập sao kê', table: 'assistant_threads t', scope: 't.shop_id', where: "t.title = 'Nhập sao kê'", fields: { id, title: col('t.title','Tên'), status: col('t.status','Trạng thái'), createdAt: created, updatedAt: col('t.updated_at','Cập nhật','date') } },
  alerts: { source: 'cảnh báo', table: 'assistant_alerts t', scope: 't.shop_id', fields: { id, title: note('t.title','Tiêu đề'), level: col('t.level','Rủi ro'), status: col('t.status','Trạng thái'), detectedAt: col('t.detected_at','Phát hiện','date') } },
  conversations: { source: 'hội thoại Messenger', table: 'conversations t JOIN customers c ON c.id=t.customer_id AND c.shop_id=t.shop_id', scope: 't.shop_id', fields: { id, customerId: col('t.customer_id','Mã khách'), aiPaused: col('t.ai_paused','AI tạm ngưng','boolean'), createdAt: created } },
  messages: { source: 'tin nhắn Messenger', table: 'messages t JOIN conversations c ON c.id=t.conversation_id JOIN customers u ON u.id=c.customer_id AND u.shop_id=c.shop_id', scope: 'c.shop_id', fields: { id, conversationId: col('t.conversation_id','Mã hội thoại'), role: col('t.role','Vai trò'), content: note('t.content','Nội dung'), createdAt: created } },
  messenger_drafts: {
    source: 'bản nháp và lượt gửi Messenger', table: 'messenger_outbox t', scope: 't.shop_id',
    fields: {
      id, conversationId: col('t.conversation_id', 'Mã hội thoại'), content: note('t.content', 'Nội dung'),
      source: col('t.source', 'Nguồn'),
      status: col("CASE WHEN t.status = 'SENDING' AND t.updated_at < now() - interval '2 minutes' THEN 'UNKNOWN' ELSE t.status END", 'Trạng thái gửi'),
      createdAt: created, updatedAt: col('t.updated_at', 'Cập nhật lúc', 'date'),
    },
  },
  todos: { source: 'việc cần làm', table: 'todos t', scope: 't.shop_id', fields: { id, title: note('t.title','Tiêu đề'), detail: note('t.detail','Chi tiết'), status: col('t.status','Trạng thái'), dueAt: col('t.due_at','Hạn','date'), createdAt: created } },
}
