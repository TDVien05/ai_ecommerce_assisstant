/** One owner account per shop, with the shop id as user id, for tests that sign their own tokens. */
export const insertOwners = (pool, shopIds) => pool.query(
  `INSERT INTO users (id, shop_id, email, password_hash)
   SELECT id, id, id || '@owner.test', 'x' FROM shops WHERE id = ANY($1::uuid[])`,
  [shopIds],
)
