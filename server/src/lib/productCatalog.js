// The demo product catalogue shared by db/seed.js and scripts/seed-products.js.
// Money is integer VND; season is one of the keys accepted by products_season_check.
export const PRODUCT_CATALOG = [
  { sku: 'AT-TRANG-M', name: 'Áo thun trắng size M', description: 'Áo thun cotton 100%, form rộng, dễ phối đồ.', price: 150000, cost: 80000, stock: 32, category: 'Áo', season: 'bon_mua', tags: ['áo thun', 'cotton', 'basic'] },
  { sku: 'AT-TRANG-L', name: 'Áo thun trắng size L', description: 'Áo thun cotton 100%, form rộng, dễ phối đồ.', price: 160000, cost: 85000, stock: 24, category: 'Áo', season: 'bon_mua', tags: ['áo thun', 'cotton', 'basic'] },
  { sku: 'AT-DEN-M', name: 'Áo thun đen basic', description: 'Áo thun đen cotton compact, không xù lông.', price: 170000, cost: 90000, stock: 28, category: 'Áo', season: 'bon_mua', tags: ['áo thun', 'cotton', 'basic'] },
  { sku: 'SO-MI-KE', name: 'Sơ mi kẻ sọc Hàn Quốc', description: 'Sơ mi tay dài, chất lụa mềm, có phối lớp.', price: 320000, cost: 190000, stock: 14, category: 'Áo', season: 'bon_mua', tags: ['sơ mi', 'công sở', 'hàn quốc'] },
  { sku: 'VAY-HOA', name: 'Váy hoa nhí dáng dài', description: 'Váy hai dây, lót trong, dài qua gối.', price: 380000, cost: 220000, stock: 10, category: 'Váy', season: 'ha', tags: ['váy', 'hoa nhí', 'nữ'] },
  { sku: 'VAY-BODY', name: 'Váy body ôm tôn dáng', description: 'Váy body co giãn 4 chiều.', price: 350000, cost: 200000, stock: 12, category: 'Váy', season: 'bon_mua', tags: ['váy', 'body', 'nữ'] },
  { sku: 'QUAN-JEAN', name: 'Quần jean ống rộng', description: 'Jean ống rộng, lưng cao, size 26-32.', price: 420000, cost: 260000, stock: 16, category: 'Quần', season: 'bon_mua', tags: ['quần jean', 'ống rộng'] },
  { sku: 'QUAN-TAY', name: 'Quần tây ống suông', description: 'Quần tây lưng cao, vải đứng form.', price: 390000, cost: 240000, stock: 9, category: 'Quần', season: 'bon_mua', tags: ['quần tây', 'công sở'] },
  { sku: 'QUAN-SHORT', name: 'Quần short kaki', description: 'Short kaki túi hộp, mặc nhà hoặc đi chơi.', price: 180000, cost: 100000, stock: 22, category: 'Quần', season: 'ha', tags: ['quần short', 'kaki', 'mùa hè'] },
  { sku: 'AO-KHOAC-BOM', name: 'Áo khoác bomber', description: 'Khoác bomber hai lớp, có mũ.', price: 520000, cost: 340000, stock: 7, category: 'Áo', season: 'dong', tags: ['áo khoác', 'bomber', 'mùa đông', 'giữ ấm'] },
  { sku: 'AO-LEN', name: 'Áo len cổ lọ', description: 'Len trơn mềm, co giãn tốt.', price: 260000, cost: 150000, stock: 18, category: 'Áo', season: 'dong', tags: ['áo len', 'cổ lọ', 'mùa đông', 'giữ ấm'] },
  { sku: 'TUI-TOTE', name: 'Túi tote canvas', description: 'Túi vải canvas có quai da, đựng laptop 14 inch.', price: 210000, cost: 110000, stock: 25, category: 'Phụ kiện', season: 'bon_mua', tags: ['túi tote', 'canvas'] },
  { sku: 'VI-DA', name: 'Ví da mini', description: 'Ví da PU, nhiều ngăn, có khóa kéo.', price: 160000, cost: 85000, stock: 30, category: 'Phụ kiện', season: 'bon_mua', tags: ['ví da', 'mini'] },
  { sku: 'KINH-GONG', name: 'Kính gọng vuông', description: 'Gọng nhựa dẻo, chống UV400.', price: 140000, cost: 60000, stock: 26, category: 'Phụ kiện', season: 'ha', tags: ['kính', 'chống uv'] },
  { sku: 'DAY-CHUYEN', name: 'Dây chuyền bạc mảnh', description: 'Bạc 925, dài 45cm, chống xỉn màu.', price: 240000, cost: 140000, stock: 11, category: 'Phụ kiện', season: 'bon_mua', tags: ['dây chuyền', 'bạc 925'] },
  { sku: 'BOPP-NHO', name: 'Bóp cầm tay nữ', description: 'Bóp mini cầm tay, có dây đeo.', price: 190000, cost: 100000, stock: 13, category: 'Phụ kiện', season: 'bon_mua', tags: ['bóp', 'cầm tay', 'nữ'] },
  { sku: 'GIAY-SNEAKER', name: 'Giày sneaker trắng', description: 'Sneaker cổ thấp, đế cao su, size 35-40.', price: 480000, cost: 320000, stock: 8, category: 'Giày', season: 'bon_mua', tags: ['giày', 'sneaker', 'trắng'] },
  { sku: 'TAT-CAO-CO', name: 'Set tất cổ cao (3 đôi)', description: 'Tất cotton, 3 đôi một set.', price: 80000, cost: 35000, stock: 40, category: 'Phụ kiện', season: 'dong', tags: ['tất', 'cổ cao', 'mùa đông', 'giữ ấm'] },
]
