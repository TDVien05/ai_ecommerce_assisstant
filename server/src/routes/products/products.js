import { Router } from 'express'
import * as validator from '../../validators/products/products.validator.js'
import * as controller from '../../controllers/products/products.controller.js'
import { productUpload } from '../../middlewares/productUpload.js'

export const productsRouter = Router()
// Fixed paths go before /:id so the id validator does not swallow them.
productsRouter.get('/import-template', controller.template)
productsRouter.post('/import', productUpload, controller.importFile)
productsRouter.get('/', validator.list, controller.list)
productsRouter.post('/', validator.create, controller.create)
productsRouter.get('/:id', validator.productId, controller.get)
productsRouter.patch('/:id', validator.productId, validator.update, controller.update)
productsRouter.delete('/:id', validator.productId, controller.remove)
