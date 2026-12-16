export const ROLE_NAMES = ['general', 'poteto-agent', 'comment-sicko', 'readonly'] as const

export type RoleName = (typeof ROLE_NAMES)[number]

export const DEFAULT_ROLE: RoleName = 'general'

export interface ModelRoute {
  provider: string
  model: string
  reasoningEffort?: string
}

export interface AgentRoleSettings {
  roles: Record<RoleName, ModelRoute | null>
  allowAllProviders: boolean
}

export function isRoleName(value: unknown): value is RoleName {
  return typeof value === 'string' && (ROLE_NAMES as readonly string[]).includes(value)
}
