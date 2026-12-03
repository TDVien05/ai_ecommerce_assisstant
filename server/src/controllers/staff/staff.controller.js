import * as staff from '../../services/staff/staff.service.js'

export async function list(req, res) { res.json({ items: await staff.listStaff(req.auth.shopId) }) }
export async function create(req, res) { res.status(201).json({ item: await staff.createStaff(req.auth.shopId, req.body) }) }
export async function update(req, res) { res.json({ item: await staff.setDisabled(req.auth.shopId, req.params.id, req.body.disabled) }) }
export async function resetPassword(req, res) {
  await staff.resetPassword(req.auth.shopId, req.params.id, req.body.password)
  res.sendStatus(204)
}
