// All queries for the `assistant_threads` table. See docs/ARCHITECTURE.md, section "Repositories".
import { query } from '../../config/database.js'
import { list as sessionList } from './assistantSession.repository.js'

export async function loadSnapshot(shopId) {
  const shop = await query('SELECT name FROM shops WHERE id = $1', [shopId])
  if (!shop.rowCount) return null
  const threads = await query('SELECT id, title, status, scope, updated_at FROM assistant_threads WHERE shop_id = $1 ORDER BY updated_at, id', [shopId])
  // Deleted sessions are left out, and so are the notices of alerts that are no longer open.
  const messages = await query(`SELECT m.conversation_id, m.body FROM assistant_messages m
    WHERE m.shop_id = $1 AND m.conversation_id <> 'proactive'
      AND NOT EXISTS (SELECT 1 FROM assistant_sessions s WHERE s.shop_id = m.shop_id AND s.id = m.conversation_id AND s.deleted_at IS NOT NULL)
      AND (m.conversation_id <> 'alerts' OR EXISTS (SELECT 1 FROM assistant_alerts a WHERE a.shop_id = m.shop_id AND m.id = 'notice-' || a.id AND a.status = 'OPEN'))
    ORDER BY m.seq`, [shopId])
  const sessions = await sessionList(shopId)
  return { shopName: shop.rows[0].name, sessions, threads: threads.rows, messages: messages.rows }
}

export async function threadExists(shopId, conversationId) {
  return (await query('SELECT 1 FROM assistant_threads WHERE shop_id = $1 AND id = $2', [shopId, conversationId])).rowCount > 0
}

export async function createThread(shopId,thread,client) {
  await query('INSERT INTO assistant_threads (shop_id,id,title,status,scope) VALUES ($1,$2,$3,$4,$5)',[shopId,thread.id,thread.title,thread.status,thread.scope], client)
}

export async function getThread(shopId,id,client,lock=false) {
  const {rows}=await query(`SELECT id,title,status,scope,updated_at FROM assistant_threads WHERE shop_id=$1 AND id=$2${lock ? ' FOR UPDATE' : ''}`,[shopId,id], client); return rows[0] ?? null
}

export async function setThread(shopId,id,status,client) {
  const {rows}=await query('UPDATE assistant_threads SET status=$3,updated_at=now() WHERE shop_id=$1 AND id=$2 RETURNING id,title,status,scope,updated_at',[shopId,id,status], client); return rows[0] ?? null
}
