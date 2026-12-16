import type { SkillView, Snapshot } from '../types'
import type { Paths } from './home'
import type { UpstreamSkill } from './upstream'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { SOURCE_NAME, SOURCE_URL } from '../shared'
import { parseSkillFile } from './frontmatter'
import {
  collectEligibleSkills,
  downloadArchive,
  extractTarball,
  fetchLatestCommit,
  findSkillsDir,
} from './upstream'

export interface StoredState {
  version: 1
  commit: string
  enabled: Record<string, boolean>
  owned: string[]
}

export interface InstallerOptions {
  paths: Paths
  fetchCommit?: () => Promise<string>
  downloadArchive?: (commit: string) => Promise<Uint8Array>
  extract?: (archive: Uint8Array, destDir: string, scratchDir: string) => Promise<void>
  log?: (message: string) => void
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export class PstackLiteInstaller {
  private readonly paths: Paths
  private readonly fetchCommit: () => Promise<string>
  private readonly downloadArchive: (commit: string) => Promise<Uint8Array>
  private readonly extract: (archive: Uint8Array, destDir: string, scratchDir: string) => Promise<void>
  private readonly log: (message: string) => void
  private state: StoredState | null = null
  private upstream: { latest: string | null, error?: string } | undefined
  private conflicts: string[] = []
  private installError: string | undefined
  private queue: Promise<void> = Promise.resolve()
  private ready: Promise<void> = Promise.resolve()
  private started = false

  constructor(options: InstallerOptions) {
    this.paths = options.paths
    this.fetchCommit = options.fetchCommit ?? fetchLatestCommit
    this.downloadArchive = options.downloadArchive ?? downloadArchive
    this.extract = options.extract ?? extractTarball
    this.log = options.log ?? (() => {})
  }

  start(): Promise<void> {
    if (this.started)
      return this.ready
    this.started = true
    this.ready = this.initialize().catch((error: unknown) => {
      this.installError = errorMessage(error)
      this.log(`初始化失败：${this.installError}`)
    })
    return this.ready
  }

  private async initialize(): Promise<void> {
    this.state = await this.readState()
    if (this.state !== null && await this.cacheLooksValid()) {
      await this.enqueue(async () => {
        await this.syncMaterials(false)
        await this.writeState()
      })
      return
    }
    await this.enqueue(() => this.installLatest())
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.then(() => undefined, () => undefined)
    return run
  }

  async snapshot(options: { check?: boolean } = {}): Promise<Snapshot> {
    await this.start()
    await this.queue
    if (options.check !== false || this.upstream === undefined)
      await this.refreshUpstream()
    return this.buildSnapshot()
  }

  async update(): Promise<Snapshot> {
    await this.start()
    return this.enqueue(async () => {
      const latest = await this.fetchCommit()
      this.upstream = { latest }
      if (this.state?.commit === latest && await this.cacheLooksValid()) {
        await this.syncMaterials(false)
        await this.writeState()
        this.installError = undefined
        return this.buildSnapshot()
      }
      await this.installCommit(latest)
      this.installError = undefined
      return this.buildSnapshot()
    })
  }

  async setEnabled(name: string, enabled: boolean): Promise<Snapshot> {
    await this.start()
    return this.enqueue(async () => {
      const skills = await this.readCachedSkills()
      if (this.state === null || skills.length === 0)
        throw new Error('技能尚未安装完成')
      if (!skills.some(skill => skill.name === name))
        throw new Error(`未知技能：${name}`)
      this.state.enabled[name] = enabled
      await this.writeState()
      await this.syncMaterials(false)
      await this.writeState()
      if (this.upstream === undefined)
        await this.refreshUpstream()
      return this.buildSnapshot()
    })
  }

  private async refreshUpstream(): Promise<void> {
    try {
      this.upstream = { latest: await this.fetchCommit() }
    }
    catch (error) {
      this.upstream = { latest: this.upstream?.latest ?? null, error: errorMessage(error) }
    }
  }

  private async installLatest(): Promise<void> {
    const commit = await this.fetchCommit()
    this.upstream = { latest: commit }
    await this.installCommit(commit)
  }

  private async installCommit(commit: string): Promise<void> {
    const archive = await this.downloadArchive(commit)
    await mkdir(this.paths.cacheDir, { recursive: true })
    const scratch = join(this.paths.cacheDir, `.tmp-${randomUUID()}`)
    const extractDir = join(scratch, 'extract')
    const staging = join(scratch, 'skills')
    try {
      await mkdir(extractDir, { recursive: true })
      await this.extract(archive, extractDir, scratch)
      const skillsDir = await findSkillsDir(extractDir)
      const upstreamSkills = await collectEligibleSkills(skillsDir)
      if (upstreamSkills.length === 0)
        throw new Error('上游没有可安装的仅用户调用技能')
      await mkdir(staging, { recursive: true })
      for (const skill of upstreamSkills)
        await cp(skill.dir, join(staging, skill.name), { recursive: true })
      await mkdir(dirname(this.paths.skillsCache), { recursive: true })
      await rm(this.paths.skillsCache, { recursive: true, force: true })
      await rename(staging, this.paths.skillsCache)
      const previous = this.state
      const enabled: Record<string, boolean> = {}
      for (const skill of upstreamSkills)
        enabled[skill.name] = previous?.enabled[skill.name] ?? true
      this.state = { version: 1, commit, enabled, owned: previous?.owned ?? [] }
      await this.writeState()
      await this.syncMaterials(true)
      await this.writeState()
      this.installError = undefined
    }
    finally {
      await rm(scratch, { recursive: true, force: true })
    }
  }

  private async syncMaterials(force: boolean): Promise<void> {
    const state = this.state
    if (state === null)
      return
    const cached = await this.readCachedSkills()
    const cachedNames = new Set(cached.map(skill => skill.name))
    const official = this.paths.officialSkills
    await mkdir(official, { recursive: true })
    const conflicts: string[] = []
    for (const name of [...state.owned]) {
      const stillManaged = cachedNames.has(name) && state.enabled[name] !== false
      const target = join(official, name)
      if (!stillManaged) {
        if (existsSync(target))
          await rm(target, { recursive: true, force: true })
        state.owned = state.owned.filter(owned => owned !== name)
      }
    }
    for (const skill of cached) {
      if (!(skill.name in state.enabled))
        state.enabled[skill.name] = true
      const target = join(official, skill.name)
      const owned = state.owned.includes(skill.name)
      const enabled = state.enabled[skill.name] !== false
      const targetExists = existsSync(target)
      if (targetExists && !owned) {
        conflicts.push(skill.name)
        continue
      }
      if (!enabled) {
        if (owned && targetExists) {
          await rm(target, { recursive: true, force: true })
          state.owned = state.owned.filter(name => name !== skill.name)
        }
        continue
      }
      const needsCopy = force || !owned || !targetExists || !existsSync(join(target, 'SKILL.md'))
      if (!needsCopy)
        continue
      if (targetExists)
        await rm(target, { recursive: true, force: true })
      await cp(join(this.paths.skillsCache, skill.name), target, { recursive: true })
      if (!state.owned.includes(skill.name))
        state.owned.push(skill.name)
    }
    for (const name of Object.keys(state.enabled)) {
      if (!cachedNames.has(name))
        delete state.enabled[name]
    }
    this.conflicts = conflicts
  }

  private async buildSnapshot(): Promise<Snapshot> {
    const cached = await this.readCachedSkills()
    const installed = this.state !== null && cached.length > 0 ? this.state.commit : null
    const latest = this.upstream?.latest ?? null
    const conflictSet = new Set(this.conflicts)
    const skills: SkillView[] = installed === null
      ? []
      : cached
          .filter(skill => !conflictSet.has(skill.name))
          .map(skill => ({
            name: skill.name,
            description: skill.description,
            enabled: this.state?.enabled[skill.name] !== false,
          }))
    const error = this.upstream?.error ?? this.installError
    return {
      source: {
        name: SOURCE_NAME,
        url: SOURCE_URL,
        installed,
        latest,
        outdated: latest !== null && latest !== installed,
        ...(error === undefined ? {} : { error }),
      },
      skills,
      conflicts: [...this.conflicts],
    }
  }

  private async cacheLooksValid(): Promise<boolean> {
    return (await this.readCachedSkills()).length > 0
  }

  private async readCachedSkills(): Promise<Array<Pick<UpstreamSkill, 'name' | 'description'>>> {
    if (!existsSync(this.paths.skillsCache))
      return []
    const skills: Array<Pick<UpstreamSkill, 'name' | 'description'>> = []
    for (const entry of await readdir(this.paths.skillsCache, { withFileTypes: true })) {
      if (!entry.isDirectory())
        continue
      let text: string
      try {
        text = await readFile(join(this.paths.skillsCache, entry.name, 'SKILL.md'), 'utf8')
      }
      catch {
        continue
      }
      const metadata = parseSkillFile(text)
      if (metadata === null)
        continue
      skills.push({ name: metadata.name, description: metadata.description })
    }
    return skills.sort((left, right) => left.name.localeCompare(right.name))
  }

  private async readState(): Promise<StoredState | null> {
    try {
      const parsed = JSON.parse(await readFile(this.paths.stateFile, 'utf8')) as Partial<StoredState>
      if (parsed.version !== 1 || typeof parsed.commit !== 'string' || typeof parsed.enabled !== 'object' || parsed.enabled === null || !Array.isArray(parsed.owned))
        return null
      const enabled: Record<string, boolean> = {}
      for (const [name, value] of Object.entries(parsed.enabled)) {
        if (typeof value === 'boolean')
          enabled[name] = value
      }
      const owned = parsed.owned.filter((name): name is string => typeof name === 'string')
      return { version: 1, commit: parsed.commit, enabled, owned }
    }
    catch {
      return null
    }
  }

  private async writeState(): Promise<void> {
    if (this.state === null)
      return
    const serialized = `${JSON.stringify(this.state, null, 2)}\n`
    await mkdir(this.paths.stateDir, { recursive: true })
    const temporary = `${this.paths.stateFile}.${randomUUID()}.tmp`
    await writeFile(temporary, serialized, 'utf8')
    try {
      await rename(temporary, this.paths.stateFile)
    }
    catch {
      await rm(temporary, { force: true })
      await writeFile(this.paths.stateFile, serialized, 'utf8')
    }
  }
}
