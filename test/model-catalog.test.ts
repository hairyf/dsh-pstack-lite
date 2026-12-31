import type { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import { readModelCatalog } from '../src/model-catalog'

function fakeContext(options: {
  controller?: { catalog: () => Promise<unknown> }
  providers?: Array<{ id: string, name: string }>
  models?: Record<string, Array<{ id: string, name: string, description?: string, badge?: unknown }>>
  reasoning?: Record<string, { efforts: Array<{ id: string, name: string, description?: string }>, defaultEffort?: string }>
  selection?: { provider: string, model: string, reasoningEffort?: string }
}) {
  const services: Record<string, unknown> = {
    modelController: options.controller,
    llm: {
      listProviders: () => options.providers ?? [],
      listModels: async (providerId: string) => options.models?.[providerId] ?? [],
      resolveModelInfo: async (providerId: string, modelId: string) => {
        const info = (options.models?.[providerId] ?? []).find(model => model.id === modelId)
        if (info === undefined)
          throw new Error(`unknown model ${providerId}/${modelId}`)
        const reasoning = options.reasoning?.[`${providerId}/${modelId}`]
        return { ...info, ...(reasoning === undefined ? {} : { reasoning }) }
      },
    },
    agentDefaultModel: {
      currentSelection: () => options.selection ?? { provider: 'p1', model: 'm1' },
    },
  }
  return {
    get: (key: string) => services[key],
  } as unknown as Context
}

describe('model catalog', () => {
  it('prefers the settings controller catalog when it is usable', async () => {
    const expected = { default: { provider: 'p1', model: 'm1' }, routableProviders: ['p1'], groups: [], failures: [] }
    const ctx = fakeContext({ controller: { catalog: async () => expected } })
    await expect(readModelCatalog(ctx)).resolves.toBe(expected)
  })

  it('falls back to the LLM registry and reports provider failures', async () => {
    const ctx = fakeContext({
      controller: { catalog: async () => { throw new Error('controller unavailable') } },
      providers: [{ id: 'p1', name: 'Provider One' }, { id: 'p2', name: 'Broken Provider' }],
      models: {
        p1: [
          { id: 'm1', name: 'Model One', description: 'first' },
          { id: 'm2', name: 'Model Two' },
        ],
      },
      reasoning: {
        'p1/m1': { efforts: [{ id: 'low', name: 'Low', description: 'quick' }, { id: 'high', name: 'High' }], defaultEffort: 'low' },
      },
      selection: { provider: 'p1', model: 'm1', reasoningEffort: 'high' },
    })
    // p2 lists no models successfully; make listModels reject for it.
    const base = ctx.get('llm') as { listModels: (id: string) => Promise<unknown> }
    const original = base.listModels
    base.listModels = async (id: string) => {
      if (id === 'p2')
        throw new Error('provider offline')
      return original(id)
    }
    const catalog = await readModelCatalog(ctx)
    expect(catalog.default).toEqual({ provider: 'p1', model: 'm1', reasoningEffort: 'high' })
    expect(catalog.routableProviders).toEqual(['p1'])
    expect(catalog.groups).toEqual([{
      id: 'p1',
      name: 'Provider One',
      models: [
        {
          id: 'm1',
          name: 'Model One',
          description: 'first',
          reasoning: { efforts: [{ id: 'low', name: 'Low', description: 'quick' }, { id: 'high', name: 'High' }], defaultEffort: 'low' },
        },
        { id: 'm2', name: 'Model Two' },
      ],
    }])
    expect(catalog.failures).toEqual([{ id: 'p2', name: 'Broken Provider', message: 'provider offline' }])
  })

  it('throws when neither a controller nor model services are available', async () => {
    const ctx = fakeContext({})
    const get = ctx.get.bind(ctx)
    ctx.get = ((key: string) => key === 'modelController' || key === 'llm' || key === 'agentDefaultModel' ? undefined : get(key)) as never
    await expect(readModelCatalog(ctx)).rejects.toThrow('模型目录服务不可用')
  })
})
