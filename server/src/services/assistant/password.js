import { appError } from '../../errors/index.js'
import { findDemoFlag } from '../../repositories/shop/shop.repository.js'
import { verifyOwnerPassword as verify } from '../auth/owner-password.js'

export async function verifyOwnerPassword(auth,password,client) {
  if (typeof password!=='string' || !password) throw appError('BAD_REQUEST','Bạn cần nhập lại mật khẩu.')
  const shop=await findDemoFlag(auth.shopId,client)
  if (!shop || shop.is_demo) throw appError('TOOL_NOT_ALLOWED','Tài khoản demo không thể đổi tài khoản nhận tiền.')
  await verify(auth, password, client)
}
