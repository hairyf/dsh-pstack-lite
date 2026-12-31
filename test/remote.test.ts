import type { Context } from '@deepseek-ai/cordis'
import type { PstackLiteInstaller } from '../src/lib/installer'
import { describe, expect, it, vi } from 'vitest'
import { providePstackLiteRemote, PstackLiteRemote } from '../src/remote'

const REMOTE_METHODS = '@deepseek-ai/dsh-typert-protocol/remote-methods'

describe('pstackLite remote binding', () => {
  it('publishes the Cordis service and a Typert v1 remote descriptor for every method', () => {
    let providedKey: string | undefined
    let providedValue: unknown
    const ctx = {
      provide(key: string, value: unknown) {
        providedKey = key
        providedValue = value
        return () => {}
      },
    } as unknown as Context
    const installer = {} as PstackLiteInstaller

    providePstackLiteRemote(ctx, installer)

    expect(providedKey).toBe('pstackLite')
    const remote = providedValue as PstackLiteRemote
    expect(remote).toBeInstanceOf(PstackLiteRemote)
    expect(Reflect.get(remote, 'typertRemote')).toEqual({
      service: remote,
      serviceKey: 'pstackLite',
      namespace: 'pstackLite',
    })

    const descriptor = Object.getOwnPropertyDescriptor(PstackLiteRemote.prototype, REMOTE_METHODS)?.value as {
      version: number
      methods: Array<{ method: string, invocation: { kind: string } }>
    }
    expect(descriptor.version).toBe(1)
    expect(descriptor.methods.map(marker => marker.method)).toEqual([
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
    ])
    for (const marker of descriptor.methods) {
      expect(marker.invocation).toEqual({ kind: 'direct' })
      expect(typeof (remote as unknown as Record<string, unknown>)[marker.method]).toBe('function')
    }
  })

  it('forwards calls to the installer and catalog reader', async () => {
    const snapshot = { skills: [] } as never
    const installer = {
      snapshot: vi.fn(async () => snapshot),
      update: vi.fn(async () => snapshot),
      setEnabled: vi.fn(async () => snapshot),
      replaceLocal: vi.fn(async () => snapshot),
      replaceAllLocal: vi.fn(async () => snapshot),
      keepLocal: vi.fn(async () => snapshot),
      setRoleModel: vi.fn(async () => snapshot),
      setAllowAllProviders: vi.fn(async () => snapshot),
    } as unknown as PstackLiteInstaller
    const catalog = { groups: [], failures: [] }
    const remote = new PstackLiteRemote(installer, async () => catalog as never)

    await remote.status()
    await remote.state()
    await remote.update()
    await remote.setEnabled('how', false)
    await remote.replaceLocal('how')
    await remote.replaceAllLocal()
    await remote.keepLocal()
    await remote.setRoleModel('general', { provider: 'p1', model: 'm1' })
    await remote.setAllowAllProviders(true)
    await expect(remote.modelCatalog()).resolves.toBe(catalog)

    expect(installer.snapshot).toHaveBeenNthCalledWith(1, { check: true })
    expect(installer.snapshot).toHaveBeenNthCalledWith(2, { check: false })
    expect(installer.setEnabled).toHaveBeenCalledWith('how', false)
    expect(installer.setRoleModel).toHaveBeenCalledWith('general', { provider: 'p1', model: 'm1' })
  })
})
