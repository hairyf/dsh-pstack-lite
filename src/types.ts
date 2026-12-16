import type { ModelRoute, RoleName } from './roles'

export interface SkillView {
  name: string
  description: string
  enabled: boolean
  conflict: boolean
}

export interface SourceView {
  name: string
  url: string
  installed: string | null
  latest: string | null
  outdated: boolean
  error?: string
}

export interface RoleView {
  name: RoleName
  model: ModelRoute | null
}

export interface Snapshot {
  source: SourceView
  skills: SkillView[]
  conflicts: string[]
  conflictsDismissed: boolean
  roles: RoleView[]
  allowAllProviders: boolean
}
