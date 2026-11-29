import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import bcrypt from 'bcrypt'

test('sensitive proposals require a scoped owner and preserve the approval boundary', {
  skip: !process.env.TEST_DATABASE_URL,
  timeout: 20_000,
}, async () => {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
  process.env.AI_MOCK = 'true'
  process.env.ASSISTANT_SENSITIVE_ENABLED = 'true'
  process.env.PROACTIVE_ENABLED = 'false'
  const { pool, withTransaction } = await import('../src/db/pool.js')
  const { makeStep } = await import('../src/services/assistant/steps.js')
  const { proposeChange } = await import('../src/services/assistant/tools/change.js')
  const { insertMessage, createStep, getLogs } = await import('../src/services/assistant/store.js')
  const { approve, undo, sensitiveDetails, updateMessageDraft } = await import('../src/services/assistant/approval.js')
  const shopId = randomUUID(), demoId = randomUUID(), customer = randomUUID(), otherCustomer = randomUUID()
  const owner = { shopId, userId: randomUUID() }, demo = { shopId: demoId, userId: randomUUID() }
  const limited = { shopId, userId: randomUUID() }
  const receiver = randomUUID(), otherReceiver = randomUUID()
  const password = randomUUID()
  const oldNumber = '24012345678', nextNumber = '24012345789'
  const data = { bankCode: 'VCB', bankAccountName: 'CHU CUA HANG KIEM THU', bankAccountNumber: nextNumber }
  const change = { entity: 'bank', action: 'update', data }
  const ownerText = `Đổi tài khoản nhận tiền sang ${data.bankCode}, số tài khoản ${nextNumber}, tên ${data.bankAccountName}`
  const propose = (ctx, ...changes) => proposeChange.propose(proposeChange.schema.parse({ changes }), ctx)
  const readBank = async () => (await pool.query('SELECT bank_account_number FROM shops WHERE id = $1', [shopId])).rows[0].bank_account_number
  const storeStep = async (auth, actions) => {
    const view = makeStep(actions)
    const reply = { id: randomUUID(), role: 'assistant', blocks: [view] }
    await withTransaction(async (client) => {
      await insertMessage(auth.shopId, 'hub', reply, client)
      await createStep(auth.shopId, 'hub', reply.id, { view, actions }, client)
    })
    return view
  }
  try {
    const hash = await bcrypt.hash(password, 4)
    await pool.query(`INSERT INTO shops (id,name,is_demo,bank_code,bank_account_number,bank_account_name)
      VALUES ($1,'Owner',false,'MB',$3,'CHU CU'),($2,'Demo',true,'MB',$3,'CHU CU')`, [shopId, demoId, oldNumber])
    for (const auth of [owner, limited, demo]) {
      await pool.query('INSERT INTO users (id,shop_id,email,password_hash) VALUES ($1,$2,$3,$4)', [auth.userId, auth.shopId, `${auth.userId}@example.invalid`, hash])
    }
    await pool.query('INSERT INTO customers (id,shop_id,psid) VALUES ($1,$2,$3),($4,$5,$6)', [customer, shopId, randomUUID(), otherCustomer, demoId, randomUUID()])
    await pool.query('INSERT INTO conversations (id,shop_id,customer_id) VALUES ($1,$2,$3),($4,$5,$6)', [receiver, shopId, customer, otherReceiver, demoId, otherCustomer])

    await assert.rejects(propose(owner, change), { code: 'BAD_REQUEST' })
    await assert.rejects(propose({ ...owner, ownerText: `${ownerText.replace(nextNumber, '')}; ${nextNumber} đồng` }, change), { code: 'BAD_REQUEST' })
    const actions = await propose({ ...owner, ownerText }, change)
    assert.doesNotMatch(JSON.stringify(actions), new RegExp(nextNumber))
    const step = await storeStep(owner, actions)
    assert.equal(step.requiresPassword, true)
    assert.doesNotMatch(JSON.stringify(step), new RegExp(nextNumber))
    assert.equal(await readBank(), oldNumber)
    await assert.rejects(sensitiveDetails(demo, step.stepId), { code: 'STEP_NOT_FOUND' })
    assert.equal((await sensitiveDetails(owner, step.stepId)).after.bankAccountNumber, nextNumber)
    await assert.rejects(approve(owner, step.stepId), { code: 'BAD_REQUEST' })
    await assert.rejects(approve(owner, step.stepId, { password: 'incorrect' }), { code: 'BAD_REQUEST' })
    for (let i = 0; i < 5; i++) await assert.rejects(approve(limited, step.stepId, { password: 'incorrect' }), { code: 'BAD_REQUEST' })
    await assert.rejects(approve(limited, step.stepId, { password }), { code: 'TOO_MANY_ATTEMPTS' })
    const demoStep = await storeStep(demo, await propose({ ...demo, ownerText }, change))
    await assert.rejects(approve(demo, demoStep.stepId, { password }), { code: 'TOOL_NOT_ALLOWED' })
    await approve(owner, step.stepId, { password })
    assert.equal(await readBank(), nextNumber)
    assert.doesNotMatch(JSON.stringify(await getLogs(shopId, step.stepId)), new RegExp(`${oldNumber}|${nextNumber}`))
    await assert.rejects(approve(owner, step.stepId, { password }), { code: 'STEP_CONFLICT' })
    await assert.rejects(undo(owner, step.stepId), { code: 'BAD_REQUEST' })
    await undo(owner, step.stepId, { password })
    assert.equal(await readBank(), oldNumber)

    const draft = await storeStep(owner, await propose(owner, { entity: 'customer_message', action: 'create', data: { text: 'Mình đã nhận yêu cầu hỗ trợ.' } }))
    assert.equal(draft.messageDraft.conversationId, null)
    await assert.rejects(approve(owner, draft.stepId), { code: 'BAD_REQUEST' })
    await assert.rejects(updateMessageDraft(owner, draft.stepId, { text: 'Nháp', conversationId: otherReceiver }), { code: 'STEP_NOT_FOUND' })
    await updateMessageDraft(owner, draft.stepId, { text: 'Mình đã chỉnh nội dung.', conversationId: receiver })
    await assert.rejects(approve(owner, draft.stepId, {
      messageDraft: { text: 'Mình đã chỉnh nội dung.', conversationId: receiver },
    }), { code: 'MESSENGER_NOT_CONFIGURED' })
    assert.deepEqual(await getLogs(shopId, draft.stepId), [])
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM messages WHERE conversation_id = $1', [receiver])).rows[0].n, 0)
  } finally {
    await pool.end()
  }
})
