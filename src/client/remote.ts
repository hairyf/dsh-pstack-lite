import type { Context } from '@deepseek-ai/cordis'
import type { Snapshot } from '../types'
import { REMOTE_NAMESPACE } from '../shared'

interface RpcEnvelope<T> {
  ok?: boolean
  value?: T
  error?: { message?: string }
}

interface ConnectionLike {
  rpc?: {
    call?: (path: string, endpoint: string, payload: { args: Record<string, unknown> }) => Promise<RpcEnvelope<unknown>>
  }
}

export interface PstackLiteApi {
  status: () => Promise<Snapshot>
  update: () => Promise<Snapshot>
  setEnabled: (name: string, enabled: boolean) => Promise<Snapshot>
}

export function createPstackLiteApi(ctx: Context): PstackLiteApi {
  const connection = Reflect.get(ctx, 'connection') as ConnectionLike | undefined
  const rawCall = connection?.rpc?.call
  const call = typeof rawCall === 'function' ? rawCall.bind(connection!.rpc) : undefined
  async function invoke<T>(method: string, args: Record<string, unknown> = {}): Promise<T> {
    if (call === undefined)
      throw new Error('连接服务不可用')
    const answer = await call('/api', `${REMOTE_NAMESPACE}/${method}`, { args })
    if (answer?.ok !== true)
      throw new Error(answer?.error?.message ?? '请求失败')
    return answer.value as T
  }
  return {
    status: () => invoke<Snapshot>('status'),
    update: () => invoke<Snapshot>('update'),
    setEnabled: (name, enabled) => invoke<Snapshot>('setEnabled', { name, enabled }),
  }
}
