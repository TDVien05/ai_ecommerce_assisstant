import * as products from '../../services/products/product.service.js'
import { appError } from '../../errors/index.js'
import { buildProductTemplate, parseProductXlsx } from '../../services/products/product-xlsx.js'

export async function list(req, res) { res.json(await products.listProducts(req.auth.shopId, req.validatedQuery, req.auth.role)) }
export async function get(req, res) { res.json({ item: await products.getProduct(req.auth.shopId, req.params.id, req.auth.role) }) }
export async function create(req, res) { res.status(201).json({ item: await products.createProduct(req.auth.shopId, req.body) }) }
export async function update(req, res) { res.json({ item: await products.updateProduct(req.auth.shopId, req.params.id, req.body) }) }
export async function remove(req, res) { res.json({ item: await products.hideProduct(req.auth.shopId, req.params.id) }) }

/** Rows are validated first; one bad row rejects the file and nothing is written. */
export async function importFile(req, res) {
  if (!req.file) throw appError('INVALID_FILE', 'Bạn chọn một tệp Excel (.xlsx).')
  if (!/\.xlsx$/i.test(req.file.originalname)) throw appError('INVALID_FILE', 'Chỉ nhận tệp Excel (.xlsx).')
  const rows = await parseProductXlsx(req.file.buffer)
  res.json(await products.importProducts(req.auth.shopId, rows))
}

/** Header-only workbook matching the importer's columns. */
export async function template(_req, res) {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Disposition', 'attachment; filename="mau-san-pham.xlsx"')
  res.send(await buildProductTemplate())
}
