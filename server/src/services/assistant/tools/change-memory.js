import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import * as memory from '../memory.service.js'

const id = z.string().uuid()
const reference = z.union([id, z.string().regex(/^[0-9a-f]{8}$/i)])
const create = z.object({ action: z.literal('create'), data: z.object({ content: memory.memoryContent }).strict() })
const remove = z.object({ action: z.literal('delete'), id: reference })
export const memoryOperations = [
  create.extend({ entity: z.literal('memory') }).strict(),
  remove.extend({ entity: z.literal('memory') }).strict(),
]

export const memoryChange = {
  name: 'change_memory',
  entity: 'memory',
  standalone: true,
  schema: z.union([create.extend({ id }).strict(), remove.extend({ id }).strict()]),

  async propose(change, ctx) {
    if (change.action === 'create') {
      const content = await memory.fromOwnerTurn(ctx.shopId, change.data.content, ctx.ownerText)
      return { tool: this.name, input: { action: 'create', id: randomUUID(), data: { content } }, expected: null }
    }
    const row = await memory.forDeletion(ctx.shopId, change.id)
    return { tool: this.name, input: { action: 'delete', id: row.id }, expected: { content: row.content, revision: row.revision } }
  },

  describe({ input, expected }) {
    const adding = input.action === 'create'
    return { steps: [{ label: adding ? 'Ghi nhớ' : 'Quên điều này', meta: adding ? input.data.content : expected.content, status: 'needs' }] }
  },

  async apply(client, input, ctx, expected) {
    if (input.action === 'delete') return memory.remove(ctx.shopId, input.id, { revision: expected.revision, client })
    return { before: null, after: await memory.create(ctx, input.data.content, { id: input.id, source: 'ai_proposed', client }) }
  },

  async revert(client, { before, after }, ctx) {
    if (before) await memory.restore(ctx.shopId, after.id, after.revision, client)
    else await memory.remove(ctx.shopId, after.id, { revision: after.revision, client })
  },
}
