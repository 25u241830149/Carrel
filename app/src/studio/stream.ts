import type { AIEvent } from '../types'

export type StudioRequest = {
  text: string
  resolve: (text: string) => void
  reject: (error: Error) => void
}

// Consume only our own requests. Reasoning and tool progress never enter the JSON payload.
export function handleStudioEvent (pending: Map<string, StudioRequest>, event: AIEvent): boolean {
  const request = pending.get(event.reqId)
  if (!request) return false
  if (event.type === 'delta') request.text += event.delta ?? ''
  if (event.type === 'done' || event.type === 'error') {
    pending.delete(event.reqId)
    if (event.type === 'error') request.reject(new Error(event.message || '生成失败'))
    else if (event.stopped) request.reject(new Error('已停止生成'))
    else request.resolve(event.text || request.text)
  }
  return true
}
