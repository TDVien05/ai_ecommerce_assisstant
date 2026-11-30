import { publish } from '../assistant/events.js'

export function messengerEvent(conversationId, change) {
  return { type: 'messenger', conversationId, change }
}

export function publishMessengerChange(shopId, conversationId, change) {
  publish(shopId, messengerEvent(conversationId, change))
}
