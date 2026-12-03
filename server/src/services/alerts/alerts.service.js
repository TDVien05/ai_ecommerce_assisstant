import { createHash } from 'node:crypto'
import { z } from 'zod'
import { withTransaction } from '../../repositories/database.js'
import * as alertRepo from '../../repositories/alerts/assistantAlert.repository.js'
import * as messageRepo from '../../repositories/assistant/assistantMessage.repository.js'
import * as orderRepo from '../../repositories/orders/order.repository.js'
import * as threadRepo from '../../repositories/assistant/assistantThread.repository.js'
import * as fraudRepo from '../../repositories/payments/fraudCheck.repository.js'
import * as customerMessageRepo from '../../repositories/messenger/message.repository.js'
import { imageUrlOf } from '../payments/receipt-image.js'
import { insertMessage } from '../../repositories/assistant/assistantMessage.repository.js'
import { publish } from '../assistant/events.js'
import { requestProactiveScan } from '../assistant/proactive.service.js'
import { formatTime } from '../assistant/view.js'
import { appError } from '../../errors/index.js'
import { invalidateSnapshot } from '../assistant/context/snapshot.service.js'
const inputSchema=z.object({eventKey:z.string().trim().min(1).max(200),level:z.enum(['mid','high']),title:z.string().trim().min(1).max(200),reasons:z.array(z.string().trim().min(1).max(500)).min(1).max(10),orderId:z.string().uuid().nullable().optional()}).strict()
const invalid=()=>appError('BAD_REQUEST', 'Thông tin cảnh báo không hợp lệ.')
const missing=()=>appError('ALERT_NOT_FOUND', 'Không tìm thấy cảnh báo.')
const conflict=()=>appError('ALERT_CLOSED', 'Cảnh báo đã được xử lý.')
const toView=(row)=>({id:row.id,level:row.level,title:row.title,reasons:row.reasons,orderId:row.order_id,orderCode:row.order_code,detectedAt:new Date(row.detected_at).toISOString(),status:row.status})
export function alertId(shopId,eventKey) { const h=createHash('sha256').update(JSON.stringify([shopId,eventKey])).digest('hex'); return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}` }
export function publishAlert(shopId, events) {
  if (events?.length) invalidateSnapshot(shopId)
  for (const event of events ?? []) publish(shopId, event)
  if (events?.some((event) => event.type === 'thread' && event.thread.status === 'alert')) requestProactiveScan(shopId, { force: true })
}
/** `reopen` raises an existing case again, for new evidence under the same event key. */
export async function createAlert(shopId,input,{client,reopen=false}={}) {
  const parsed=inputSchema.safeParse(input); if(!parsed.success || !z.string().uuid().safeParse(shopId).success) throw invalid()
  const create=async (dbClient)=>{
    const data=parsed.data, id=alertId(shopId,data.eventKey), threadId=`alert-${id}`
    if(data.orderId && !await orderRepo.exists(shopId,data.orderId,dbClient)) throw missing()
    const created=await alertRepo.insert(shopId,id,data,dbClient)
    const reopened=!created && reopen && await alertRepo.reopen(shopId,id,data,dbClient)
    const row=await alertRepo.find(shopId,id,dbClient)
    if (!row) throw missing()
    const alert=toView(row); if(!created && !reopened) return {alert,created:false,events:[]}
    const thread={id:threadId,title:data.title,status:'alert',scope:'Kiểm tra cảnh báo và thông tin liên quan.'}
    if(created) await threadRepo.createThread(shopId,thread,dbClient)
    else await threadRepo.setThread(shopId,threadId,'alert',dbClient)
    const risk={id:`risk-${id}`,role:'assistant',blocks:[{type:'riskAlert',alertId:id,title:data.title,level:data.level,reasons:data.reasons,safeActionLabel:'Tạm giữ cảnh báo',detectedNote:`Phát hiện lúc ${formatTime(new Date(row.detected_at))}`}]}
    const notice={id:`notice-${id}`,role:'assistant',blocks:[{type:'proactiveNotice',noticeId:id,threadId,headline:data.title,detail:'Có cảnh báo cần bạn kiểm tra.',risk:data.level,actionLabel:'Mở luồng'}]}
    if(created) { await insertMessage(shopId,threadId,risk,dbClient); await insertMessage(shopId,'alerts',notice,dbClient) }
    else { await messageRepo.updateMessage(shopId,risk.id,risk,dbClient); await messageRepo.updateMessage(shopId,notice.id,notice,dbClient) }
    const view={...thread,updatedAt:formatTime(new Date(row.detected_at))}
    return {alert,created,events:[{type:'thread',thread:view},{type:'message',conversationId:threadId,message:risk},{type:'message',conversationId:'alerts',message:notice}]}
  }
  if(client) return create(client)
  const result=await withTransaction(create);publishAlert(shopId,result.events);return result
}
export async function listAlerts(shopId,{status}={}) { return (await alertRepo.list(shopId,status)).map(toView) }
/** What a transfer-screenshot case rests on: the picture, the conversation and what was read from it. */
async function receiptEvidence(shopId,row) {
  const ofOrder=row.order_id && row.id===alertId(shopId,`receipt:${row.order_id}`)
  const check=await fraudRepo.findLatestReceipt(shopId,{alertId:row.id,orderId:ofOrder?row.order_id:null})
  if(!check) return null
  const message=check.external_id?await customerMessageRepo.findByMid(shopId,check.external_id):null
  const seen=check.metadata?.reading
  return {
    conversationId:message?.conversation_id??null,
    imageUrl:imageUrlOf(message?.content),
    receivedAt:new Date(message?.created_at??check.created_at).toISOString(),
    reading:seen?{amount:seen.amount??null,receiverAccount:seen.receiverAccount??null,note:seen.note??null,time:seen.time??null}:null,
  }
}
export async function getAlert(shopId,id) {
  const row=await alertRepo.find(shopId,id)
  if(!row) throw missing()
  return {alert:toView(row),receipt:await receiptEvidence(shopId,row)}
}
async function change(shopId,id,status,note) {
  const result=await withTransaction(async (client)=>{
    const row=await alertRepo.find(shopId,id,client,true);if(!row)throw missing(); if(row.status!=='OPEN')throw conflict()
    await alertRepo.setStatus(shopId,id,status,client)
    const updated=toView(await alertRepo.find(shopId,id,client)); const threadId=`alert-${id}`
    const old=await messageRepo.getMessage(shopId,`risk-${id}`,client,true)
    const message=old?{...old,blocks:[{type:'text',text:note??(status==='HELD'?'Đã tạm giữ cảnh báo. Trạng thái đơn hàng không thay đổi.':'Đã bỏ qua cảnh báo. Trạng thái đơn hàng không thay đổi.')}]}:null
    if(message)await messageRepo.updateMessage(shopId,message.id,message,client)
    const thread=await threadRepo.setThread(shopId,threadId,'done',client)
    return {alert:updated,events:[...(message?[{type:'message',conversationId:threadId,message}]:[]),...(thread?[{type:'thread',thread:{id:thread.id,title:thread.title,status:thread.status,scope:thread.scope,updatedAt:formatTime(thread.updated_at)}}]:[])]}
  });publishAlert(shopId,result.events);return {alert:result.alert}
}
/** Close a case that later facts answered, such as the bank reporting the money. Quiet when there is none. */
export async function closeAlert(shopId,eventKey,note) {
  try { await change(shopId,alertId(shopId,eventKey),'DISMISSED',note) }
  catch (error) { if (!['ALERT_NOT_FOUND','ALERT_CLOSED'].includes(error.code)) throw error }
}
export const holdAlert=(shopId,id)=>change(shopId,id,'HELD')
export const dismissAlert=(shopId,id)=>change(shopId,id,'DISMISSED')
export async function dismissNotice(shopId,id) {
  const message=await withTransaction(async (client)=>{ const alert=await alertRepo.find(shopId,id,client,true);if(!alert)throw missing();const old=await messageRepo.getMessage(shopId,`notice-${id}`,client,true); if(!old)throw missing(); if(!old.blocks.some((block)=>block.type==='proactiveNotice'))return null; const next={...old,blocks:[{type:'text',text:'Đã tắt nhắc nhở cảnh báo.'}]};await messageRepo.updateMessage(shopId,next.id,next,client);return next })
  if(message)publish(shopId,{type:'message',conversationId:'alerts',message})
}
