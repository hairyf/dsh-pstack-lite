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

export interface Snapshot {
  source: SourceView
  skills: SkillView[]
  conflicts: string[]
  conflictsDismissed: boolean
}
