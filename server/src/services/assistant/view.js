const clock = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const formatTime = (date) => clock.format(date)

export const sessionView = (row) => ({ id: row.id, title: row.title, createdAt: new Date(row.created_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString() })

export function snapshotView(data, typing) {
  const conversations = { alerts: [] }
  for (const session of data.sessions) conversations[session.id] = []
  for (const thread of data.threads) conversations[thread.id] = []
  for (const row of data.messages) (conversations[row.conversation_id] ??= []).push(row.body)
  return {
    shopName: data.shopName,
    sessions: data.sessions.map(sessionView),
    threads: data.threads.map((row) => ({ id: row.id, title: row.title, status: row.status, scope: row.scope, updatedAt: formatTime(row.updated_at) })),
    conversations,
    typing,
  }
}
