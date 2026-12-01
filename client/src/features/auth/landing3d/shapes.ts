/**
 * Hình dạng của cảnh 3D ở trang giới thiệu, mỗi hình nói đúng việc của mục đang xem. Mỗi hình có
 * tối đa 64 khối; khối thừa thu về kích thước 0. Các hạt bụi gắn với khối thứ (i % 64), nên khối nào
 * tan ra thì hạt của khối đó bay đi và hợp lại ở hình kế. Chỉ là số, không phụ thuộc three.js.
 */
export const BLOCKS = 64

export type Block = {
  position: [number, number, number]
  scale: [number, number, number]
  /** true: tô màu nhấn của logo. */
  accent: boolean
}

export type Stage = {
  /** Góc xoay cả hình (radian): quanh trục ngang, rồi trục đứng. */
  tilt: number
  turn: number
  blocks: Block[]
}

const block = (position: Block['position'], scale: Block['scale'], accent = false): Block => ({ position, scale, accent })
const range = (length: number) => Array.from({ length }, (_, index) => index)
const unused = (): Block => block([0, 0, 0], [0, 0, 0])
const fill = (blocks: Block[]) => [...blocks, ...range(BLOCKS - blocks.length).map(unused)]

/** Chữ số 5 × 7 ô. */
const DIGITS: Record<string, string[]> = {
  '1': ['.##..', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '..#..', '..#..', '..#..'],
  '3': ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
}

/** Xấp tiền, như logo Flowy: bốn tập giấy xếp lệch nhau, tập trên cùng màu nhấn. */
function notes(): Block[] {
  return range(BLOCKS).map((i) => {
    const layer = Math.floor(i / 16), k = i % 16
    const column = k % 8, row = Math.floor(k / 8)
    return block([(column - 3.5) * 0.5 + (layer - 1.5) * 0.18, (layer - 1.5) * 0.42, (row - 0.5) * 0.62 + (layer - 1.5) * 0.12], [0.46, 0.3, 0.56], layer === 3)
  })
}

/** Bong bóng tin nhắn: 6 hàng × 10 ô, thêm đuôi 4 ô. Ba chấm giữa là màu nhấn. */
function message(): Block[] {
  const cell = 0.4
  const body = range(60).map((i) => {
    const column = i % 10, row = Math.floor(i / 10)
    return block([(column - 4.5) * cell, (2.5 - row) * cell + 0.3, 0], [0.34, 0.34, 0.2], (row === 2 || row === 3) && [2, 4, 6].includes(column))
  })
  const tail = [[1, 6], [2, 6], [3, 6], [1, 7]].map(([column, row]) => block([(column - 4.5) * cell, (2.5 - row) * cell + 0.3, 0], [0.34, 0.34, 0.2]))
  return [...body, ...tail]
}

/** Danh sách ba bước của một đề xuất: ô tích và một dòng cho mỗi bước. Bước cuối còn chờ bạn nên ô màu nhấn. */
function checklist(): Block[] {
  const lengths = [21, 21, 19]
  return lengths.flatMap((length, row) => {
    const y = (1 - row) * 1.05
    return [
      block([-2.55, y, 0], [0.55, 0.55, 0.3], row === 2),
      ...range(length).map((i) => block([-1.7 + i * 0.19, y, 0], [0.17, 0.17, 0.17], row === 2 && i < 5)),
    ]
  })
}

/** Dấu duyệt: 16 đoạn dọc theo nét, mỗi đoạn 2 × 2 ô. */
function approved(): Block[] {
  const start = [-2, 0.1], corner = [-0.75, -1.15], end = [1.95, 1.55]
  const along = (step: number) => {
    const [from, to, t] = step < 5 ? [start, corner, step / 5] : [corner, end, (step - 5) / 10]
    return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]
  }
  return range(BLOCKS).map((i) => {
    const [x, y] = along(Math.floor(i / 4))
    return block([x + (i % 2) * 0.2 - 0.1, y + (i % 2) * 0.2 - 0.1, (Math.floor(i / 2) % 2) * 0.32 - 0.16], [0.28, 0.28, 0.28], true)
  })
}

/** Bốn ô 4 × 4 xếp 2 × 2: bốn việc Flowy hỗ trợ, mỗi ô một mẫu màu nhấn riêng. */
function tiles(): Block[] {
  const marks = [
    (x: number, y: number) => x === y,
    (_x: number, y: number) => y === 3,
    (x: number) => x === 0,
    (x: number, y: number) => x > 0 && x < 3 && y > 0 && y < 3,
  ]
  return range(BLOCKS).map((i) => {
    const tile = Math.floor(i / 16), k = i % 16
    const x = k % 4, y = Math.floor(k / 4)
    return block([((tile % 2) * 2 - 1) * 1.45 + (x - 1.5) * 0.3, (1 - Math.floor(tile / 2) * 2) * 1.45 + (y - 1.5) * 0.3, 0], [0.26, 0.26, 0.26], marks[tile](x, y))
  })
}

/** Cửa sổ chat: khung viền, hai tin nhắn (khách bên trái, AI bên phải) và ô nhập. */
function chatWindow(): Block[] {
  const cell = 0.4
  const frame = [
    ...range(12).flatMap((x) => [[x, 0], [x, 7]]),
    ...range(6).flatMap((y) => [[0, y + 1], [11, y + 1]]),
  ].map(([x, y]) => block([(x - 5.5) * cell, (3.5 - y) * cell, 0], [0.34, 0.34, 0.3]))
  const run = (from: number, length: number, y: number, accent = false) =>
    range(length).map((i) => block([(from + i - 5.5) * cell, (3.5 - y) * cell, 0], [0.34, 0.34, 0.2], accent))
  return [...frame, ...run(2, 5, 2), ...run(5, 5, 3.6, true), ...run(2, 4, 5), ...run(2, 5, 6.1)]
}

/** Ba con số của trang: 1 chat, 7 mẫu sổ, 3 mức rủi ro. */
function numerals(): Block[] {
  return ['1', '7', '3'].flatMap((digit, position) =>
    DIGITS[digit].flatMap((row, y) => range(5).filter((x) => row[x] === '#').map((x) =>
      block([(position - 1) * 2.1 + (x - 2) * 0.3, (3 - y) * 0.3, 0], [0.26, 0.26, 0.26], position === 1))))
}

/** Cửa hàng: mái hiên sọc, bảng tên, hai cột, cửa và ô cửa sổ. */
function shop(): Block[] {
  const cell = 0.4
  const at = (x: number, y: number, accent = false, size = 0.34) => block([(x - 5) * cell, (3 - y) * cell, 0], [size, size, 0.3], accent)
  return [
    ...range(11).map((x) => at(x, 0, x % 2 === 0)),
    ...range(7).map((x) => at(x + 2, 1.4)),
    ...range(5).flatMap((y) => [at(1, y + 2.4), at(9, y + 2.4)]),
    ...range(11).map((x) => at(x, 7.4)),
    ...range(4).flatMap((y) => range(3).map((x) => at(x + 6, y + 3.4, true))),
    ...range(2).flatMap((y) => range(2).map((x) => at(x + 2.5, y + 3.4))),
  ]
}

/** Thứ tự khớp với các mục của trang giới thiệu. */
export const STAGES: Stage[] = [
  { tilt: 0.5, turn: Math.PI / 5, blocks: notes() },
  { tilt: 0.12, turn: -0.35, blocks: message() },
  { tilt: 0.1, turn: 0.3, blocks: checklist() },
  { tilt: 0.12, turn: -0.3, blocks: approved() },
  { tilt: 0.12, turn: 0.3, blocks: tiles() },
  { tilt: 0.1, turn: -0.3, blocks: chatWindow() },
  { tilt: 0.1, turn: 0.3, blocks: numerals() },
  { tilt: 0.1, turn: -0.3, blocks: shop() },
].map((stage) => ({ ...stage, blocks: fill(stage.blocks) }))
