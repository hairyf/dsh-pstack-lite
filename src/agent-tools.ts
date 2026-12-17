import type { Context } from '@deepseek-ai/cordis'
import type { Agent, AgentOptions } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type { LlmModelInfo, LlmProviderInfo, LlmRuntime } from '@deepseek-ai/dsh-llm'
import type { ReasoningEffortId } from '@deepseek-ai/dsh-llm/types'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import type { SubagentRuntime } from '@deepseek-ai/dsh-subagent'
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { PstackLiteInstaller } from './lib/installer'
import type { AgentRoleSettings, ModelRoute, RoleName } from './roles'
import { defineTool, ToolArgsError, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools'
import { isKnownSkill } from './catalogue'
import { DEFAULT_ROLE, isRoleName, ROLE_NAMES } from './roles'

const SUBAGENT_TOOL = 'subagent'
const LIST_MODELS_TOOL = 'list_subagent_models'
const INTERRUPT_TOOL = 'interrupt_agent'
const SUBAGENT_BACKEND = 'spawn'
const PSTACK_COMMAND = /^\/([a-z][a-z0-9-]*)(?=\s|$)/u

export interface AgentToolRuntime {
  roleSettings: () => Promise<AgentRoleSettings>
  defaultRoute: () => ModelRoute | null
  llm: () => LlmRuntime | undefined
  subagents: () => SubagentRuntime | undefined
}

export interface ParsedSubagentArgs {
  readonly description: string
  readonly prompt: string
  readonly role: RoleName
  readonly name: string | null
  readonly provider: string | null
  readonly model: string | null
  readonly reasoningEffort: string | null
}

interface PstackCommandMessage {
  readonly source?: { readonly kind?: string }
  readonly content?: readonly { readonly type: string, readonly text?: string }[]
}

function asRecord(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    throw new ToolArgsError(['arguments must be an object'])
  return raw as Record<string, unknown>
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

function routeKey(route: Pick<ModelRoute, 'provider' | 'model'>): string {
  return `${route.provider}\0${route.model}`
}

function toAgentOptions(route: ModelRoute): AgentOptions {
  return {
    provider: route.provider,
    model: route.model,
    ...(route.reasoningEffort === undefined ? {} : { reasoningEffort: route.reasoningEffort as ReasoningEffortId }),
  }
}

function defaultRouteOf(ctx: Context): ModelRoute | null {
  const service = ctx.get('agentDefaultModel')
  if (service === undefined)
    return null
  const selection = service.currentSelection()
  return {
    provider: selection.provider,
    model: selection.model,
    ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: String(selection.reasoningEffort) }),
  }
}

export function createAgentToolRuntime(ctx: Context, installer: PstackLiteInstaller): AgentToolRuntime {
  return {
    roleSettings: () => installer.roleSettings(),
    defaultRoute: () => defaultRouteOf(ctx),
    llm: () => ctx.get('llm'),
    subagents: () => ctx.get('subagents'),
  }
}

export function isPstackCommandMessage(message: PstackCommandMessage): boolean {
  if (message.source?.kind !== 'user')
    return false
  const text = (message.content ?? [])
    .filter(block => block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text ?? '')
    .join('')
    .trim()
  const name = PSTACK_COMMAND.exec(text)?.[1]
  return name !== undefined && isKnownSkill(name)
}

function pstackCommandInEvent(event: SessionEvent): boolean {
  if (event.type === 'user/message')
    return isPstackCommandMessage(event.data)
  if (event.type === 'agent/inbox/spliced')
    return event.data.inserted.some(message => isPstackCommandMessage(message))
  return false
}

export function agentUsesPstackCommand(agent: Agent): boolean {
  return agent.session.snapshotEvents().some(pstackCommandInEvent)
}

export function resolveRoleRoute(
  settings: AgentRoleSettings,
  role: RoleName,
  defaultRoute: ModelRoute | null,
): ModelRoute | null {
  return settings.roles[role] ?? defaultRoute
}

export function allowedModelRoutes(
  settings: AgentRoleSettings,
  defaultRoute: ModelRoute | null,
): ModelRoute[] {
  const routes = new Map<string, ModelRoute>()
  for (const role of ROLE_NAMES) {
    const route = resolveRoleRoute(settings, role, defaultRoute)
    if (route !== null)
      routes.set(routeKey(route), route)
  }
  return [...routes.values()]
}

export function parseSubagentArgs(raw: unknown): ParsedSubagentArgs {
  const record = asRecord(raw)
  const description = nonEmptyString(record.description)
  const prompt = nonEmptyString(record.prompt)
  if (description === null)
    throw new ToolArgsError(['description is required'])
  if (prompt === null)
    throw new ToolArgsError(['prompt is required'])

  const rawRole = record.subagent_type
  let role: RoleName = DEFAULT_ROLE
  if (rawRole !== undefined && rawRole !== null) {
    if (!isRoleName(rawRole))
      throw new ToolArgsError([`subagent_type must be one of: ${ROLE_NAMES.join(', ')}`])
    role = rawRole
  }

  const name = nonEmptyString(record.name)
  if (name !== null && (!/^[a-z][a-z0-9-]{0,31}$/.test(name) || name === 'lead'))
    throw new ToolArgsError(['name must be 1-32 lower-case letters, digits, or hyphens starting with a letter, and not "lead"'])

  const provider = nonEmptyString(record.provider)
  const model = nonEmptyString(record.model)
  const reasoningEffort = nonEmptyString(record.reasoning_effort)
  if ((provider === null) !== (model === null))
    throw new ToolArgsError(['provider and model must be provided together, or both omitted'])
  if (reasoningEffort !== null && (provider === null || model === null))
    throw new ToolArgsError(['reasoning_effort requires provider and model'])

  return {
    description,
    prompt,
    role,
    name,
    provider,
    model,
    reasoningEffort,
  }
}

function parseInterruptTarget(raw: unknown): string {
  const record = asRecord(raw)
  const agent = nonEmptyString(record.agent)
  if (agent === null)
    throw new ToolArgsError(['agent must be a non-empty string'])
  return agent
}

function modelLine(provider: string, model: Pick<LlmModelInfo, 'id' | 'name' | 'description'>): string {
  return `${provider}/${model.id} — ${model.name}${model.description === undefined ? '' : `: ${model.description}`}`
}

function requireLlm(runtime: AgentToolRuntime): LlmRuntime {
  const llm = runtime.llm()
  if (llm === undefined)
    throw new ToolContextUnavailableError('the `llm` service is unavailable')
  return llm
}

function requireSubagents(runtime: AgentToolRuntime): SubagentRuntime {
  const subagents = runtime.subagents()
  if (subagents === undefined)
    throw new ToolContextUnavailableError('the `subagents` service is unavailable')
  return subagents
}

function findProvider(llm: LlmRuntime, providerId: string, allowed: readonly ModelRoute[] | undefined): LlmProviderInfo {
  const providers = llm.listProviders()
  const provider = providers.find(candidate => candidate.id === providerId)
  if (provider !== undefined)
    return provider
  const available = providers
    .filter(candidate => allowed === undefined || allowed.some(route => route.provider === candidate.id))
    .map(candidate => candidate.id)
    .join(', ') || '(none)'
  throw new ToolArgsError([`LLM provider "${providerId}" is not registered; available providers: ${available}`])
}

async function listSubagentModels(
  runtime: AgentToolRuntime,
  rawArgs: unknown,
  exec: ToolRunContext,
): Promise<string> {
  const record = asRecord(rawArgs)
  const providerId = nonEmptyString(record.provider)
  const modelId = nonEmptyString(record.model)
  if (modelId !== null && providerId === null)
    throw new ToolArgsError(['`model` requires `provider`'])
  const settings = await runtime.roleSettings()
  const defaultRoute = runtime.defaultRoute()
  const allowed = settings.allowAllProviders ? undefined : allowedModelRoutes(settings, defaultRoute)
  const llm = requireLlm(runtime)
  const providers = llm.listProviders().filter(provider => allowed === undefined || allowed.some(route => route.provider === provider.id))
  const { signal } = exec

  if (providerId === null) {
    return providers.length === 0
      ? '(no LLM providers)'
      : providers.map(provider => `${provider.id} — ${provider.name}`).join('\n')
  }

  const provider = findProvider(llm, providerId, allowed)
  const allowedForProvider = allowed?.filter(route => route.provider === provider.id)
  if (allowedForProvider !== undefined && allowedForProvider.length === 0) {
    throw new ToolArgsError([
      `LLM provider "${providerId}" is not allowed by the current provider access setting; available providers: ${providers.map(item => item.id).join(', ') || '(none)'}`,
    ])
  }

  const inAllowedRoutes = (route: Pick<ModelRoute, 'provider' | 'model'>): boolean =>
    allowedForProvider === undefined || allowedForProvider.some(item => item.model === route.model)

  if (modelId === null) {
    const models = await llm.listModels(provider.id)
    signal.throwIfAborted()
    const visible = models.filter(model => inAllowedRoutes({ provider: provider.id, model: model.id }))
    return visible.length === 0
      ? `(no advertised models for ${provider.id})`
      : visible.map(model => modelLine(provider.id, model)).join('\n')
  }

  if (!inAllowedRoutes({ provider: provider.id, model: modelId })) {
    throw new ToolArgsError([
      `child LLM route "${provider.id}/${modelId}" is not allowed by the current provider access setting; call \`list_subagent_models\` to see allowed routes`,
    ])
  }
  const model = await llm.resolveModelInfo(provider.id, modelId, signal)
  signal.throwIfAborted()
  const efforts = model.reasoning?.efforts.map(effort => (
    `${effort.id}${model.reasoning?.defaultEffort === effort.id ? ' (default)' : ''} — ${effort.name}${
      effort.description === undefined ? '' : `: ${effort.description}`}`
  )).join('\n') || '(no advertised reasoning efforts)'
  return `${modelLine(provider.id, model)}\nReasoning efforts:\n${efforts}`
}

export function createPstackAgentTools(runtime: AgentToolRuntime): ToolDefinition[] {
  const subagentTool = defineTool({
    name: SUBAGENT_TOOL,
    host: 'independent',
    description:
      'Delegate a self-contained task to a subagent (a separate agent that works in its own context) to offload focused, independent work — research, a scoped implementation, an analysis — so it does not consume this conversation\'s context. The subagent returns its result, not its intermediate steps. This tool starts an independently managed subagent and immediately returns its name. If you are still online when it finishes, the runtime automatically delivers its completion notice. The notice includes the final answer unless the child sent you a message just before finishing. Use `send_message` to steer it while running or continue its conversation after it finishes. `subagent_type` selects a pstack model role whose configured model the child uses; it selects only the model, not a DSH agent preset. `provider` and `model` override the role\'s model together; `reasoning_effort` is optional. When all-provider access is off, explicit model routes are limited to the models configured for these roles.',
    parameters: {
      description: {
        type: 'string',
        required: true,
        description: 'A short (3-5 word) description of the delegated task, for display. Use the language of the user\'s current request.',
      },
      name: {
        type: 'string',
        description: 'Optional short name for the subagent, unique among the subagents you create: lower-case letters, digits, and hyphens, starting with a letter, at most 32 characters; lead is reserved for the root agent. Omitted names default to agent-1, agent-2, and so on.',
      },
      prompt: {
        type: 'string',
        required: true,
        description: 'The complete, self-contained task for the subagent. It does not share this conversation\'s context, so include everything it needs.',
      },
      subagent_type: {
        type: 'string',
        enum: [...ROLE_NAMES],
        default: DEFAULT_ROLE,
        description: 'pstack model role whose configured model the child uses. Defaults to general. It selects only the model; the child inherits your DSH preset.',
      },
      provider: {
        type: 'string',
        description: 'LLM provider id for the subagent. Set it with `model` only when the task requires a specific model. Omit both to use the selected role\'s model.',
      },
      model: {
        type: 'string',
        description: 'Model id within that provider; requires `provider`. Omit both to use the selected role\'s model.',
      },
      reasoning_effort: {
        type: 'string',
        description: 'Reasoning effort id; requires `provider` and `model`. Omit to use that model\'s default effort.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          kind: { type: 'string', required: true, const: 'activation' },
          name: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: `started subagent ${value.name}` }],
      presentationMeta: (_args, value) => ({ kind: value.kind, name: value.name }),
    },
    isConcurrencySafe: () => true,
    async execute(rawArgs, exec) {
      const parent = exec.agent
      if (parent === undefined)
        throw new ToolContextUnavailableError('subagent requires a calling agent (exec.agent was undefined)')
      const args = parseSubagentArgs(rawArgs)
      const settings = await runtime.roleSettings()
      const defaultRoute = runtime.defaultRoute()
      let route: ModelRoute
      if (args.provider !== null && args.model !== null) {
        route = {
          provider: args.provider,
          model: args.model,
          ...(args.reasoningEffort === null ? {} : { reasoningEffort: args.reasoningEffort }),
        }
        if (!settings.allowAllProviders) {
          const allowed = allowedModelRoutes(settings, defaultRoute)
          if (!allowed.some(candidate => routeKey(candidate) === routeKey(route))) {
            throw new ToolArgsError([
              `child LLM route "${route.provider}/${route.model}" is not allowed by the current provider access setting; call \`list_subagent_models\` to see allowed routes`,
            ])
          }
        }
      }
      else {
        const roleRoute = resolveRoleRoute(settings, args.role, defaultRoute)
        if (roleRoute === null)
          throw new ToolContextUnavailableError('no model is available for this subagent role; configure the role model or the unified default model')
        route = roleRoute
      }
      const llm = requireLlm(runtime)
      await llm.resolveCallConfig({
        provider: route.provider,
        model: route.model,
        ...(route.reasoningEffort === undefined ? {} : { reasoningEffort: route.reasoningEffort as ReasoningEffortId }),
      }, exec.signal)
      exec.signal.throwIfAborted()
      const subagents = requireSubagents(runtime)
      const maxDepth = subagents.resolveMaxDepth()
      // A pstack role is a model route only. DSH's `agentPreset` is a registered preset id
      // (standard, chat, ...); passing a role name there fails with "Unknown agent preset".
      // Omitting it makes the child join the parent's current preset revision instead.
      const started = await subagents.startActivation({
        provider: SUBAGENT_BACKEND,
        label: args.description,
        ...(args.name === null ? {} : { name: args.name }),
        prompt: [{ type: 'text', text: args.prompt }],
        parent,
        agentOptions: toAgentOptions(route),
        ...(maxDepth === undefined ? {} : { maxDepth }),
        signal: exec.signal,
        delivery: 'parent',
      })
      return { kind: 'activation' as const, name: started.name }
    },
  })

  const listTool = defineTool({
    name: LIST_MODELS_TOOL,
    host: 'independent',
    description:
      'Inspect the routes available for explicit subagent model selection. No arguments: providers. `provider`: that provider\'s models. `provider` + `model`: that model and its reasoning efforts. When all-provider access is disabled, only the models configured for pstack roles are listed.',
    parameters: {
      provider: {
        type: 'string',
        description: 'Provider id from the no-argument listing.',
      },
      model: {
        type: 'string',
        description: 'Exact model id; requires provider.',
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, result) => [{ type: 'text', text: result }],
    },
    isConcurrencySafe: () => true,
    execute(rawArgs, exec) {
      return listSubagentModels(runtime, rawArgs, exec)
    },
  })

  const interruptTool = defineTool({
    name: INTERRUPT_TOOL,
    host: 'independent',
    description:
      'Ask a subagent to stop its current work. This call returns without waiting for it to stop. The agent may be named by its name in your subagent tree or by its Session id. You can continue a local subagent\'s conversation later with send_message. External executions stop permanently and cannot receive follow-ups. Subagents it started will keep running.',
    parameters: {
      agent: {
        type: 'string',
        required: true,
        description: 'The name or Session id of an agent created under you: your direct child or a deeper descendant.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          accepted: { type: 'boolean', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: value.accepted ? 'interrupt requested for agent' : 'interrupt not requested' }],
    },
    isConcurrencySafe: () => true,
    async execute(rawArgs, exec) {
      const caller = exec.agent
      if (caller === undefined)
        throw new ToolContextUnavailableError('interrupt_agent requires a calling agent (exec.agent was undefined)')
      const agent = parseInterruptTarget(rawArgs)
      const subagents = requireSubagents(runtime)
      const targetId = await subagents.resolveName(caller, agent, exec.signal)
      subagents.interrupt(targetId, { kind: 'ancestor', agent: caller })
      return { accepted: true }
    },
  })

  return [subagentTool, listTool, interruptTool]
}

export function installAgentTools(ctx: Context, installer: PstackLiteInstaller): void {
  ctx.inject(['agents', 'tools'], (scope) => {
    const runtime = createAgentToolRuntime(scope, installer)
    const tools = createPstackAgentTools(runtime)
    const attached = new Map<Agent, () => void>()

    const attach = (agent: Agent): void => {
      if (attached.has(agent))
        return
      try {
        const dispose = agent.ctx.effect(() => {
          const disposers: Array<() => void> = []
          for (const tool of tools) {
            try {
              disposers.push(agent.ctx.tools.register(tool))
            }
            catch (error) {
              console.warn(`[dsh-pstack-lite] could not replace tool ${tool.name} for agent ${agent.id}: ${error instanceof Error ? error.message : String(error)}`)
            }
          }
          return () => {
            for (const off of disposers.splice(0))
              off()
          }
        }, 'pstack-lite: agent tools')
        attached.set(agent, dispose)
      }
      catch (error) {
        console.warn(`[dsh-pstack-lite] could not attach tools to agent ${agent.id}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    scope.effect(() => {
      const offCreated = scope.on('agent/created', ({ agent }) => {
        if (agentUsesPstackCommand(agent))
          attach(agent)
      })
      const offDisposed = scope.on('agent/disposed', ({ agent }) => {
        attached.delete(agent)
      })
      const offSession = scope.on('session/event', (session, event) => {
        if (!pstackCommandInEvent(event))
          return
        const agent = scope.agents.get(session.id)
        if (agent !== undefined)
          attach(agent)
      })
      for (const agent of scope.agents.list()) {
        if (agentUsesPstackCommand(agent))
          attach(agent)
      }
      return () => {
        offCreated()
        offDisposed()
        offSession()
        for (const dispose of attached.values())
          dispose()
        attached.clear()
      }
    }, 'pstack-lite: pstack session tools')
  })
}
