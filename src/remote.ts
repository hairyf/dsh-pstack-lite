import type { Context } from '@deepseek-ai/cordis'
import type { PstackLiteInstaller } from './lib/installer'
import type { Snapshot } from './types'
import { REMOTE_NAMESPACE } from './shared'

const REMOTE_METHODS = '@deepseek-ai/dsh-typert-protocol/remote-methods'

export class PstackLiteRemote {
  constructor(private readonly installer: PstackLiteInstaller) {}

  status(): Promise<Snapshot> {
    return this.installer.snapshot({ check: true })
  }

  update(): Promise<Snapshot> {
    return this.installer.update()
  }

  setEnabled(name: string, enabled: boolean): Promise<Snapshot> {
    return this.installer.setEnabled(name, enabled)
  }
}

export function providePstackLiteRemote(ctx: Context, installer: PstackLiteInstaller): void {
  Object.defineProperty(PstackLiteRemote.prototype, REMOTE_METHODS, {
    value: Object.freeze({
      version: 1,
      methods: Object.freeze([
        Object.freeze({ method: 'status', invocation: Object.freeze({ kind: 'direct' }) }),
        Object.freeze({ method: 'update', invocation: Object.freeze({ kind: 'direct' }) }),
        Object.freeze({ method: 'setEnabled', invocation: Object.freeze({ kind: 'direct' }) }),
      ]),
    }),
    enumerable: false,
    configurable: true,
    writable: false,
  })
  const remote = new PstackLiteRemote(installer)
  Reflect.set(remote, 'typertRemote', Object.freeze({
    service: remote,
    serviceKey: REMOTE_NAMESPACE,
    namespace: REMOTE_NAMESPACE,
  }))
  ctx.provide(REMOTE_NAMESPACE, remote)
}
