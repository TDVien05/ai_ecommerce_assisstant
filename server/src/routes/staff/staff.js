import { Router } from 'express'
import * as validator from '../../validators/staff/staff.validator.js'
import * as controller from '../../controllers/staff/staff.controller.js'

// The owner's staff accounts. Mounted under /api/staff; staffGate keeps staff out.
export const staffRouter = Router()
staffRouter.get('/', controller.list)
staffRouter.post('/', validator.create, controller.create)
staffRouter.patch('/:id', validator.staffId, validator.update, controller.update)
staffRouter.post('/:id/password', validator.staffId, validator.resetPassword, controller.resetPassword)
