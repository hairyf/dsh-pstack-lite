import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import type { AgentToolRuntime } from '../src/agent-tools'
import type { AgentRoleSettings, ModelRoute, RoleName } from '../src/roles'
import { describe, expect, it } from 'vitest'
import { agentUsesPstackCommand, createPstackAgentTools, isPstackCommandMessage, parseSubagentArgs } from '../src/agent-tools'
import { ROLE_NAMES } from '../src/roles'

interface ToolCallResult {
  readonly kind?: string
  readonly name?: string
  readonly accepted?: boolean
}

interface FakeModel {
  id: string
  name: string
  description?: string
  reasoning?: { efforts: Array<{ id: string, name: string, description?: string }>, defaultEffort?: string }
}

const parent = { id: 'parent' } as unknown as Agent
const signal = new AbortController().signal

function roles(overrides: Partial<Record<RoleName, ModelRoute>> = {}): AgentRoleSettings['roles'] {
  return {
    'general': overrides.general ?? null,
    'poteto-agent': overrides['poteto-agent'] ?? null,
    'comment-sicko': overrides['comment-sicko'] ?? null,
    'readonly': overrides.readonly ?? null,
  }
}

function createRuntime(options: {
  roleSettings?: AgentRoleSettings
  defaultRoute?: ModelRoute | null
  providers?: Array<{ id: string, name: string }>
  models?: Record<string, FakeModel[]>
  allowAllProviders?: boolean
} = {}) {
  const calls = {
    starts: [] as Array<Record<string, unknown>>,
    configs: [] as Array<Record<string, unknown>>,
    resolved: [] as string[],
    interrupts: [] as Array<{ target: string, authority: unknown }>,
  }
  const providers = options.providers ?? [{ id: 'p1', name: 'Provider One' }]
  const models = options.models ?? {}
  const defaultRoute = options.defaultRoute === undefined ? { provider: 'p1', model: 'm1' } : options.defaultRoute
  const settings = options.roleSettings ?? { roles: roles(), allowAllProviders: options.allowAllProviders ?? false }
  const llm = {
    resolveCallConfig: async (config: Record<string, unknown>) => {
      calls.configs.push(config)
      return config
    },
    listProviders: () => providers,
    listModels: async (provider: string) => models[provider] ?? [],
    resolveModelInfo: async (provider: string, model: string) => {
      const found = (models[provider] ?? []).find(candidate => candidate.id === model)
      if (found === undefined)
        throw new Error(`unknown model ${provider}/${model}`)
      return found
    },
  }
  const subagents = {
    resolveMaxDepth: () => 1,
    startActivation: async (spec: Record<string, unknown>) => {
      calls.starts.push(spec)
      return { name: spec.name ?? 'agent-1', childId: 'child-1' }
    },
    resolveName: async (_caller: Agent, name: string) => {
      calls.resolved.push(name)
      return name
    },
    interrupt: (target: string, authority: unknown) => {
      calls.interrupts.push({ target, authority })
    },
  }
  const runtime: AgentToolRuntime = {
    roleSettings: async () => settings,
    defaultRoute: () => defaultRoute,
    llm: () => llm as never,
    subagents: () => subagents as never,
  }
  return { runtime, calls, settings }
}

function toolByName(tools: readonly ToolDefinition[], name: string): ToolDefinition {
  const tool = tools.find(candidate => candidate.name === name)
  if (tool === undefined)
    throw new Error(`tool ${name} not found`)
  return tool
}

async function execute(name: string, runtime: AgentToolRuntime, args: unknown, agent: Agent | undefined = parent): Promise<ToolCallResult> {
  const tool = toolByName(createPstackAgentTools(runtime), name)
  return await tool.execute(args, { agent, signal } as never) as ToolCallResult
}

function parameters(tool: ToolDefinition): Record<string, { enum?: unknown, default?: unknown }> {
  const schema = tool.parameters as { properties?: Record<string, { enum?: unknown, default?: unknown }> }
  return schema.properties ?? {}
}

describe('agent tool arguments', () => {
  it('defaults subagent_type to general and validates the role, name, and model pair', () => {
    expect(parseSubagentArgs({ description: 'work', prompt: 'do it' })).toMatchObject({
      role: 'general',
      provider: null,
      model: null,
      reasoningEffort: null,
    })
    expect(parseSubagentArgs({ description: 'work', prompt: 'do it', subagent_type: 'readonly' }).role).toBe('readonly')
    expect(() => parseSubagentArgs({ description: 'work', prompt: 'do it', subagent_type: 'other' })).toThrow('subagent_type must be one of')
    expect(() => parseSubagentArgs({ description: 'work', prompt: 'do it', provider: 'p1' })).toThrow('provider and model')
    expect(() => parseSubagentArgs({ description: 'work', prompt: 'do it', reasoning_effort: 'high' })).toThrow('reasoning_effort requires provider and model')
    expect(() => parseSubagentArgs({ description: 'work', prompt: 'do it', name: 'lead' })).toThrow('name must be')
  })

  it('detects pstack commands from user messages and inbox splices in session history', () => {
    const agentWith = (events: unknown[]): Agent => ({ session: { snapshotEvents: () => events } }) as unknown as Agent
    const userMessage = (text: string) => ({ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text }] } })
    expect(agentUsesPstackCommand(agentWith([userMessage('/how explain')]))).toBe(true)
    expect(agentUsesPstackCommand(agentWith([userMessage('ordinary chat')]))).toBe(false)
    expect(agentUsesPstackCommand(agentWith([{ type: 'agent/inbox/spliced', data: { inserted: [{ source: { kind: 'user' }, content: [{ type: 'text', text: '/poteto-mode' }] }] } }]))).toBe(true)
  })

  it('exposes the four role options and keeps the requested tool parameter list', () => {
    const { runtime } = createRuntime()
    const tools = createPstackAgentTools(runtime)
    const subagent = toolByName(tools, 'subagent')
    expect(Object.keys(parameters(subagent))).toEqual([
      'description',
      'name',
      'prompt',
      'subagent_type',
      'provider',
      'model',
      'reasoning_effort',
    ])
    expect(parameters(subagent).subagent_type).toMatchObject({ enum: [...ROLE_NAMES], default: 'general' })
    expect(Object.keys(parameters(toolByName(tools, 'list_subagent_models')))).toEqual(['provider', 'model'])
    expect(Object.keys(parameters(toolByName(tools, 'interrupt_agent')))).toEqual(['agent'])
  })

  it('recognizes only user-authored pstack commands', () => {
    expect(isPstackCommandMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: '/how explain this' }] })).toBe(true)
    expect(isPstackCommandMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: '/poteto-mode' }] })).toBe(true)
    expect(isPstackCommandMessage({ source: { kind: 'runtime-context' }, content: [{ type: 'text', text: '/how' }] })).toBe(false)
    expect(isPstackCommandMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: '/compact' }] })).toBe(false)
    expect(isPstackCommandMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'how' }] })).toBe(false)
  })
})

describe('subagent tool', () => {
  it('uses the role model by default and keeps the unified default when the role is unset', async () => {
    const defaultRoute = { provider: 'p1', model: 'm1', reasoningEffort: 'low' }
    const { runtime, calls } = createRuntime({
      defaultRoute,
      roleSettings: { roles: roles({ 'poteto-agent': { provider: 'p2', model: 'm2', reasoningEffort: 'high' } }), allowAllProviders: false },
    })
    const result = await execute('subagent', runtime, { description: 'work', prompt: 'do it' })
    expect(result).toEqual({ kind: 'activation', name: 'agent-1' })
    expect(calls.starts[0]).toMatchObject({
      provider: 'spawn',
      label: 'work',
      parent,
      agentOptions: defaultRoute,
    })
    await execute('subagent', runtime, { description: 'work', prompt: 'do it', subagent_type: 'poteto-agent' })
    expect(calls.starts[1]).toMatchObject({
      agentOptions: { provider: 'p2', model: 'm2', reasoningEffort: 'high' },
    })
    expect(calls.configs[0]).toEqual(defaultRoute)
  })

  it('never forwards the pstack role as a DSH agent preset id', async () => {
    const { runtime, calls } = createRuntime({
      roleSettings: { roles: roles({ 'poteto-agent': { provider: 'p2', model: 'm2' } }), allowAllProviders: false },
    })
    await execute('subagent', runtime, { description: 'work', prompt: 'do it', subagent_type: 'poteto-agent' })
    await execute('subagent', runtime, { description: 'work', prompt: 'do it' })
    expect(calls.starts[0]).not.toHaveProperty('agentPreset')
    expect(calls.starts[0]).toMatchObject({ agentOptions: { provider: 'p2', model: 'm2' } })
    expect(calls.starts[1]).not.toHaveProperty('agentPreset')
  })

  it('allows explicit routes only when all-provider access is on or the route is configured for a role', async () => {
    const { runtime } = createRuntime({ roleSettings: { roles: roles(), allowAllProviders: false } })
    await expect(execute('subagent', runtime, {
      description: 'work',
      prompt: 'do it',
      provider: 'p2',
      model: 'm2',
    })).rejects.toThrow('not allowed by the current provider access setting')
    await expect(execute('subagent', runtime, {
      description: 'work',
      prompt: 'do it',
      provider: 'p1',
      model: 'm1',
      reasoning_effort: 'high',
    })).resolves.toEqual({ kind: 'activation', name: 'agent-1' })

    const { runtime: openRuntime, calls } = createRuntime({
      roleSettings: { roles: roles(), allowAllProviders: true },
    })
    await execute('subagent', openRuntime, {
      description: 'work',
      prompt: 'do it',
      provider: 'p2',
      model: 'm2',
      reasoning_effort: 'high',
    })
    expect(calls.configs[0]).toEqual({ provider: 'p2', model: 'm2', reasoningEffort: 'high' })
    expect(calls.starts[0]).toMatchObject({ agentOptions: { provider: 'p2', model: 'm2', reasoningEffort: 'high' } })
  })
})

describe('list_subagent_models tool', () => {
  const models = {
    p1: [
      { id: 'm1', name: 'Model One', description: 'first', reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High', description: 'more' }], defaultEffort: 'low' } },
      { id: 'm2', name: 'Model Two' },
    ],
    p2: [{ id: 'm3', name: 'Model Three' }],
  }

  it('lists only role-configured routes while all-provider access is off', async () => {
    const { runtime } = createRuntime({
      providers: [{ id: 'p1', name: 'Provider One' }, { id: 'p2', name: 'Provider Two' }],
      models,
      roleSettings: { roles: roles({ general: { provider: 'p1', model: 'm1' } }), allowAllProviders: false },
    })
    await expect(execute('list_subagent_models', runtime, {})).resolves.toBe('p1 — Provider One')
    await expect(execute('list_subagent_models', runtime, { provider: 'p1' })).resolves.toContain('p1/m1 — Model One: first')
    await expect(execute('list_subagent_models', runtime, { provider: 'p1' })).resolves.not.toContain('m2')
    await expect(execute('list_subagent_models', runtime, { provider: 'p2' })).rejects.toThrow('not allowed by the current provider access setting')
    await expect(execute('list_subagent_models', runtime, { provider: 'p1', model: 'm1' })).resolves.toContain('low (default) — Low')
    await expect(execute('list_subagent_models', runtime, { provider: 'p1', model: 'm2' })).rejects.toThrow('not allowed by the current provider access setting')
    await expect(execute('list_subagent_models', runtime, { model: 'm1' })).rejects.toThrow('`model` requires `provider`')
  })

  it('lists every provider, model, and reasoning effort when all-provider access is on', async () => {
    const { runtime } = createRuntime({
      providers: [{ id: 'p1', name: 'Provider One' }, { id: 'p2', name: 'Provider Two' }],
      models,
      roleSettings: { roles: roles(), allowAllProviders: true },
    })
    await expect(execute('list_subagent_models', runtime, {})).resolves.toBe('p1 — Provider One\np2 — Provider Two')
    await expect(execute('list_subagent_models', runtime, { provider: 'p2' })).resolves.toBe('p2/m3 — Model Three')
    await expect(execute('list_subagent_models', runtime, { provider: 'p1', model: 'm1' })).resolves.toContain('high — High: more')
  })
})

describe('interrupt_agent tool', () => {
  it('resolves the name or Session id and interrupts the child as its ancestor', async () => {
    const { runtime, calls } = createRuntime()
    await expect(execute('interrupt_agent', runtime, { agent: 'child-1' })).resolves.toEqual({ accepted: true })
    expect(calls.resolved).toEqual(['child-1'])
    expect(calls.interrupts).toEqual([{ target: 'child-1', authority: { kind: 'ancestor', agent: parent } }])
    const tool = toolByName(createPstackAgentTools(runtime), 'interrupt_agent')
    await expect(tool.execute({ agent: 'child-1' }, { agent: undefined, signal } as never)).rejects.toThrow('requires a calling agent')
  })
})
