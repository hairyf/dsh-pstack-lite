import type { Context } from '@deepseek-ai/cordis'
import type { ModelCatalog } from '@deepseek-ai/dsh-api-settings-controller'
import type { PstackLiteInstaller } from './lib/installer'
import type { ModelRoute, RoleName } from './roles'
import type { Snapshot } from './types'
import { readModelCatalog } from './model-catalog'
import { REMOTE_NAMESPACE } from './shared'

const REMOTE_METHODS = '@deepseek-ai/dsh-typert-protocol/remote-methods'

export class PstackLiteRemote {
  constructor(
    private readonly installer: PstackLiteInstaller,
    private readonly readCatalog: () => Promise<ModelCatalog>,
  ) {}

  status(): Promise<Snapshot> {
    return this.installer.snapshot({ check: true })
  }

  state(): Promise<Snapshot> {
    return this.installer.snapshot({ check: false })
  }

  update(): Promise<Snapshot> {
    return this.installer.update()
  }

  setEnabled(name: string, enabled: boolean): Promise<Snapshot> {
    return this.installer.setEnabled(name, enabled)
  }

  replaceLocal(name: string): Promise<Snapshot> {
    return this.installer.replaceLocal(name)
  }

  replaceAllLocal(): Promise<Snapshot> {
    return this.installer.replaceAllLocal()
  }

  keepLocal(): Promise<Snapshot> {
    return this.installer.keepLocal()
  }

  setRoleModel(role: RoleName, model: ModelRoute | null): Promise<Snapshot> {
    return this.installer.setRoleModel(role, model)
  }

  setAllowAllProviders(enabled: boolean): Promise<Snapshot> {
    return this.installer.setAllowAllProviders(enabled)
  }

  modelCatalog(): Promise<ModelCatalog> {
    return this.readCatalog()
  }
}

const METHOD_NAMES = [
  'status',
  'state',
  'update',
  'setEnabled',
  'replaceLocal',
  'replaceAllLocal',
  'keepLocal',
  'setRoleModel',
  'setAllowAllProviders',
  'modelCatalog',
] as const

export function providePstackLiteRemote(ctx: Context, installer: PstackLiteInstaller): void {
  Object.defineProperty(PstackLiteRemote.prototype, REMOTE_METHODS, {
    value: Object.freeze({
      version: 1,
      methods: Object.freeze(METHOD_NAMES.map(method => Object.freeze({
        method,
        invocation: Object.freeze({ kind: 'direct' }),
      }))),
    }),
    enumerable: false,
    configurable: true,
    writable: false,
  })
  const remote = new PstackLiteRemote(installer, () => readModelCatalog(ctx))
  Reflect.set(remote, 'typertRemote', Object.freeze({
    service: remote,
    serviceKey: REMOTE_NAMESPACE,
    namespace: REMOTE_NAMESPACE,
  }))
  ctx.provide(REMOTE_NAMESPACE, remote)
}
