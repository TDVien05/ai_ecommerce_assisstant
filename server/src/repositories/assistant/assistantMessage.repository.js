// All queries for the `assistant_messages` table. See docs/ARCHITECTURE.md, section "Repositories".
import { query } from '../../config/database.js'
import { requireShopId } from '../guard.js'

export async function insertMessage(shopId, conversationId, message, client, context = null) {
  await query('INSERT INTO assistant_messages (shop_id, id, conversation_id, role, body, context) VALUES ($1, $2, $3, $4, $5, $6)',
    [shopId, message.id, conversationId, message.role, message, context], client)
}

export async function recentMessages(shopId, conversationId) {
  const { rows } = await query('SELECT body FROM (SELECT seq, body FROM assistant_messages WHERE shop_id = $1 AND conversation_id = $2 ORDER BY seq DESC LIMIT 20) recent ORDER BY seq', [shopId, conversationId])
  return rows.map((row) => row.body)
}

export async function historyRows(shopId, conversationId, { limit = 60, afterSeq = 0, throughSeq = null } = {}, client) {
  requireShopId(shopId)
  const upperBound = throughSeq === null ? '' : ' AND seq <= $5'
  const values = [shopId, conversationId, afterSeq, limit]
  if (throughSeq !== null) values.push(throughSeq)
  const { rows } = await query(
    `SELECT seq, id, role, body, context FROM assistant_messages
     WHERE shop_id = $1 AND conversation_id = $2 AND seq > $3${upperBound} ORDER BY seq DESC LIMIT $4`, values, client,
  )
  return rows.reverse()
}

export async function summarySourceRows(shopId, conversationId, { afterSeq, throughSeq, limit }, client) {
  requireShopId(shopId)
  const { rows } = await query(`SELECT seq, id, role, body, context FROM assistant_messages
    WHERE shop_id = $1 AND conversation_id = $2 AND seq > $3 AND seq <= $4 ORDER BY seq LIMIT $5`,
  [shopId, conversationId, afterSeq, throughSeq, limit], client)
  return rows
}

export async function unansweredConversations(client) {
  const { rows } = await query(`SELECT shop_id, conversation_id FROM (
    SELECT DISTINCT ON (shop_id, conversation_id) shop_id, conversation_id, role
    FROM assistant_messages WHERE conversation_id <> 'proactive' ORDER BY shop_id, conversation_id, seq DESC
  ) latest WHERE role = 'user'`, undefined, client)
  return rows
}

/** Updates a thread's summary card and returns the session it sits in, or null when there is none. */
export async function setSummary(shopId,id,message,client) {
  const {rows}=await query('UPDATE assistant_messages SET body=$3,updated_at=now() WHERE shop_id=$1 AND id=$2 RETURNING conversation_id',[shopId,id,message], client)
  return rows[0]?.conversation_id ?? null
}

export async function updateMessage(shopId,id,message,client) { const {rowCount}=await query('UPDATE assistant_messages SET body=$3,updated_at=now() WHERE shop_id=$1 AND id=$2',[shopId,id,message], client); return rowCount>0 }

export async function getMessage(shopId,id,client,lock=false) { const {rows}=await query(`SELECT body FROM assistant_messages WHERE shop_id=$1 AND id=$2${lock?' FOR UPDATE':''}`,[shopId,id], client);return rows[0]?.body??null }

export async function proactiveMessages(shopId, ids, client) {
  const { rows } = await query(`SELECT body FROM assistant_messages
    WHERE shop_id = $1 AND conversation_id = 'proactive' AND (body->>'status' = 'active' OR id = ANY($2::text[]))`,
  [shopId, ids], client)
  return rows.map((row) => row.body)
}

export async function proactiveView(shopId, client) {
  const { rows: [view] } = await query(`SELECT s.revision, COALESCE((
    SELECT jsonb_agg(m.body->'blocks'->0 ORDER BY (m.body->>'priority')::int, m.seq)
    FROM assistant_messages m
    WHERE m.shop_id = s.shop_id AND m.conversation_id = 'proactive' AND m.body->>'status' = 'active'
  ), '[]'::jsonb) AS notices FROM assistant_proactive_state s WHERE s.shop_id = $1`,
  [shopId], client)
  return view ?? { revision: 0, notices: [] }
}
