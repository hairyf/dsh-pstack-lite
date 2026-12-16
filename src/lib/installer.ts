import type { AgentRoleSettings, ModelRoute, RoleName } from '../roles'
import type { SkillView, Snapshot } from '../types'
import type { Paths } from './home'
import type { UpstreamSkill } from './upstream'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { isRoleName, ROLE_NAMES } from '../roles'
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
  dismissedConflicts: string[]
  roles: Partial<Record<RoleName, ModelRoute>>
  allowAllProviders: boolean
}

export interface InstallerOptions {
  paths: Paths
  fetchCommit?: () => Promise<string>
  downloadArchive?: (commit: string) => Promise<Uint8Array>
  extract?: (archive: Uint8Array, destDir: string, scratchDir: string) => Promise<void>
  log?: (message: string) => void
}

interface LocalSkillSource {
  roots: string[]
  materialDir?: string
  pstack: boolean
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function parseStoredRoute(value: unknown): ModelRoute | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return undefined
  const record = value as Record<string, unknown>
  const provider = typeof record.provider === 'string' ? record.provider.trim() : ''
  const model = typeof record.model === 'string' ? record.model.trim() : ''
  if (provider === '' || model === '')
    return undefined
  const reasoningEffort = typeof record.reasoningEffort === 'string' ? record.reasoningEffort.trim() : ''
  return {
    provider,
    model,
    ...(reasoningEffort === '' ? {} : { reasoningEffort }),
  }
}

function normalizeRouteInput(value: unknown): ModelRoute | null {
  if (value === null || value === undefined)
    return null
  const route = parseStoredRoute(value)
  if (route === undefined)
    throw new Error('provider 和 model 必须同时提供')
  return route
}

function emptyState(): StoredState {
  return {
    version: 1,
    commit: '',
    enabled: {},
    owned: [],
    dismissedConflicts: [],
    roles: {},
    allowAllProviders: false,
  }
}

function isPstackSource(url: unknown, label: unknown): boolean {
  if (typeof url === 'string' && /github\.com\/backnotprop\/pstack(?:\.git)?\/?$/iu.test(url.trim()))
    return true
  return typeof label === 'string' && label.trim().toLowerCase() === 'backnotprop/pstack'
}

function readLocalSkillSources(paths: Paths): LocalSkillSource[] {
  try {
    const parsed = JSON.parse(readFileSync(paths.skillsStateFile, 'utf8')) as { skillRoots?: unknown }
    if (!Array.isArray(parsed.skillRoots))
      return []
    return parsed.skillRoots.flatMap((entry) => {
      if (typeof entry !== 'object' || entry === null)
        return []
      const record = entry as Record<string, unknown>
      const roots = Array.isArray(record.roots) ? record.roots.filter((root): root is string => typeof root === 'string') : []
      return [{
        roots,
        ...(typeof record.materialDir === 'string' ? { materialDir: record.materialDir } : {}),
        pstack: isPstackSource(record.url, record.label),
      }]
    })
  }
  catch {
    return []
  }
}

function localSkillExists(root: string, name: string): boolean {
  return existsSync(join(root, `${name}.md`)) || existsSync(join(root, name, 'SKILL.md'))
}

function isWithin(root: string, target: string): boolean {
  const relativePath = relative(resolve(root), resolve(target))
  return relativePath === '' || (!relativePath.startsWith('..') && !isAbsolute(relativePath))
}

async function removeSkillFiles(root: string, name: string): Promise<void> {
  for (const target of [join(root, name), join(root, `${name}.md`)]) {
    if (existsSync(target))
      await rm(target, { recursive: true, force: true })
  }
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
      await this.enqueue(() => this.reconcile())
      return
    }
    await this.enqueue(() => this.installLatest())
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.then(() => undefined, () => undefined)
    return run
  }

  private async reconcile(): Promise<void> {
    if (this.state === null || !await this.cacheLooksValid())
      return
    await this.syncMaterials(false)
    await this.writeState()
  }

  async snapshot(options: { check?: boolean } = {}): Promise<Snapshot> {
    await this.start()
    await this.enqueue(() => this.reconcile())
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
        await this.reconcile()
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
      await this.syncMaterials(false)
      await this.writeState()
      if (this.upstream === undefined)
        await this.refreshUpstream()
      return this.buildSnapshot()
    })
  }

  async replaceLocal(name: string): Promise<Snapshot> {
    await this.start()
    return this.enqueue(async () => {
      const skills = await this.readCachedSkills()
      if (this.state === null || skills.length === 0)
        throw new Error('技能尚未安装完成')
      if (!skills.some(skill => skill.name === name))
        throw new Error(`未知技能：${name}`)
      await this.removeLocalCopies([name])
      this.state.dismissedConflicts = this.state.dismissedConflicts.filter(item => item !== name)
      await this.syncMaterials(false)
      await this.writeState()
      if (this.upstream === undefined)
        await this.refreshUpstream()
      return this.buildSnapshot()
    })
  }

  async replaceAllLocal(): Promise<Snapshot> {
    await this.start()
    return this.enqueue(async () => {
      const skills = await this.readCachedSkills()
      if (this.state === null || skills.length === 0)
        throw new Error('技能尚未安装完成')
      const conflicts = [...this.detectLocalConflicts(skills.map(skill => skill.name))]
      await this.removePstackSources()
      await this.removeLocalCopies(conflicts)
      this.state.dismissedConflicts = []
      for (const skill of skills) {
        if (!(skill.name in this.state.enabled))
          this.state.enabled[skill.name] = true
      }
      await this.syncMaterials(false)
      await this.writeState()
      if (this.upstream === undefined)
        await this.refreshUpstream()
      return this.buildSnapshot()
    })
  }

  async keepLocal(): Promise<Snapshot> {
    await this.start()
    return this.enqueue(async () => {
      if (this.state === null)
        throw new Error('技能尚未安装完成')
      await this.syncMaterials(false)
      this.state.dismissedConflicts = [...this.conflicts]
      await this.writeState()
      if (this.upstream === undefined)
        await this.refreshUpstream()
      return this.buildSnapshot()
    })
  }

  async setRoleModel(role: RoleName, model: ModelRoute | null): Promise<Snapshot> {
    await this.start()
    return this.enqueue(async () => {
      if (!isRoleName(role))
        throw new Error(`未知角色：${String(role)}`)
      const state = this.ensureState()
      const route = normalizeRouteInput(model)
      if (route === null)
        delete state.roles[role]
      else
        state.roles[role] = route
      await this.writeState()
      return this.buildSnapshot()
    })
  }

  async setAllowAllProviders(enabled: boolean): Promise<Snapshot> {
    await this.start()
    return this.enqueue(async () => {
      if (typeof enabled !== 'boolean')
        throw new Error('无效的提供商访问开关')
      const state = this.ensureState()
      state.allowAllProviders = enabled
      await this.writeState()
      return this.buildSnapshot()
    })
  }

  async roleSettings(): Promise<AgentRoleSettings> {
    await this.start()
    const state = this.state
    const roles = {} as Record<RoleName, ModelRoute | null>
    for (const role of ROLE_NAMES) {
      const route = state?.roles[role]
      roles[role] = route === undefined ? null : { ...route }
    }
    return {
      roles,
      allowAllProviders: state?.allowAllProviders === true,
    }
  }

  private ensureState(): StoredState {
    this.state ??= emptyState()
    return this.state
  }

  private detectLocalConflicts(names: readonly string[]): Set<string> {
    const conflicts = new Set<string>()
    const state = this.state
    if (state === null)
      return conflicts
    const owned = new Set(state.owned)
    const sources = readLocalSkillSources(this.paths)
      .filter(source => source.pstack)
      .map(source => source.roots.filter(root => isWithin(this.paths.officialSkills, root) || isWithin(this.paths.globalSkills, root)))
      .filter(roots => roots.length > 0)
    for (const name of names) {
      if (!owned.has(name) && localSkillExists(this.paths.officialSkills, name)) {
        conflicts.add(name)
        continue
      }
      if (localSkillExists(this.paths.globalSkills, name)) {
        conflicts.add(name)
        continue
      }
      if (sources.some(roots => roots.some(root => localSkillExists(root, name))))
        conflicts.add(name)
    }
    return conflicts
  }

  private async removeLocalCopies(names: readonly string[]): Promise<void> {
    const sources = readLocalSkillSources(this.paths).filter(source => source.pstack)
    for (const name of names) {
      if (this.state === null || !this.state.owned.includes(name))
        await removeSkillFiles(this.paths.officialSkills, name)
      await removeSkillFiles(this.paths.globalSkills, name)
      for (const source of sources) {
        for (const root of source.roots) {
          if ((isWithin(this.paths.officialSkills, root) || isWithin(this.paths.globalSkills, root)) && resolve(root) !== resolve(this.paths.officialSkills) && resolve(root) !== resolve(this.paths.globalSkills))
            await removeSkillFiles(root, name)
        }
      }
    }
  }

  private async removePstackSources(): Promise<void> {
    let data: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(await readFile(this.paths.skillsStateFile, 'utf8'))
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
        return
      data = parsed as Record<string, unknown>
    }
    catch {
      return
    }
    if (!Array.isArray(data.skillRoots))
      return
    const kept: unknown[] = []
    const removed: Array<{ roots: string[], materialDir?: string }> = []
    for (const entry of data.skillRoots) {
      if (typeof entry === 'object' && entry !== null) {
        const record = entry as Record<string, unknown>
        if (isPstackSource(record.url, record.label)) {
          removed.push({
            roots: Array.isArray(record.roots) ? record.roots.filter((root): root is string => typeof root === 'string') : [],
            ...(typeof record.materialDir === 'string' ? { materialDir: record.materialDir } : {}),
          })
          continue
        }
      }
      kept.push(entry)
    }
    if (removed.length === 0)
      return
    for (const source of removed) {
      const targets = [source.materialDir, ...source.roots].filter((target): target is string => target !== undefined)
      for (const target of targets) {
        const insideManaged = (isWithin(this.paths.officialSkills, target) && resolve(target) !== resolve(this.paths.officialSkills))
          || (isWithin(this.paths.globalSkills, target) && resolve(target) !== resolve(this.paths.globalSkills))
        if (insideManaged && existsSync(target))
          await rm(target, { recursive: true, force: true })
      }
    }
    data.skillRoots = kept
    await writeFile(this.paths.skillsStateFile, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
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
      for (const skill of upstreamSkills) {
        const target = join(staging, skill.name)
        await cp(skill.dir, target, { recursive: true })
      }
      await mkdir(dirname(this.paths.skillsCache), { recursive: true })
      await rm(this.paths.skillsCache, { recursive: true, force: true })
      await rename(staging, this.paths.skillsCache)
      const previous = this.state
      const enabled: Record<string, boolean> = {}
      for (const skill of upstreamSkills)
        enabled[skill.name] = previous?.enabled[skill.name] ?? true
      this.state = {
        version: 1,
        commit,
        enabled,
        owned: previous?.owned ?? [],
        dismissedConflicts: previous?.dismissedConflicts ?? [],
        roles: previous?.roles ?? {},
        allowAllProviders: previous?.allowAllProviders ?? false,
      }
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
    const conflicts = this.detectLocalConflicts(cached.map(skill => skill.name))
    const official = this.paths.officialSkills
    await mkdir(official, { recursive: true })
    for (const name of [...state.owned]) {
      const manageable = cachedNames.has(name) && state.enabled[name] !== false && !conflicts.has(name)
      if (!manageable) {
        const target = join(official, name)
        if (existsSync(target))
          await rm(target, { recursive: true, force: true })
        state.owned = state.owned.filter(owned => owned !== name)
      }
    }
    for (const skill of cached) {
      if (!(skill.name in state.enabled))
        state.enabled[skill.name] = true
      if (conflicts.has(skill.name))
        continue
      const enabled = state.enabled[skill.name] !== false
      const target = join(official, skill.name)
      const owned = state.owned.includes(skill.name)
      const targetExists = existsSync(target)
      if (!enabled) {
        if (owned && targetExists) {
          await rm(target, { recursive: true, force: true })
          state.owned = state.owned.filter(name => name !== skill.name)
        }
        continue
      }
      if (targetExists && !owned) {
        conflicts.add(skill.name)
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
    state.owned = state.owned.filter(name => cachedNames.has(name))
    state.dismissedConflicts = state.dismissedConflicts.filter(name => conflicts.has(name))
    this.conflicts = [...conflicts].sort()
  }

  private async buildSnapshot(): Promise<Snapshot> {
    const cached = await this.readCachedSkills()
    const installed = this.state !== null && this.state.commit !== '' && cached.length > 0 ? this.state.commit : null
    const latest = this.upstream?.latest ?? null
    const conflictSet = new Set(this.conflicts)
    const skills: SkillView[] = installed === null
      ? []
      : cached.map(skill => ({
          name: skill.name,
          description: skill.description,
          enabled: this.state?.enabled[skill.name] !== false,
          conflict: conflictSet.has(skill.name),
        }))
    const dismissed = new Set(this.state?.dismissedConflicts ?? [])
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
      conflictsDismissed: this.conflicts.every(name => dismissed.has(name)),
      roles: ROLE_NAMES.map(role => ({
        name: role,
        model: this.state?.roles[role] === undefined ? null : { ...this.state.roles[role] },
      })),
      allowAllProviders: this.state?.allowAllProviders === true,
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
      const dismissedConflicts = Array.isArray(parsed.dismissedConflicts)
        ? parsed.dismissedConflicts.filter((name): name is string => typeof name === 'string')
        : []
      const roles: Partial<Record<RoleName, ModelRoute>> = {}
      if (typeof parsed.roles === 'object' && parsed.roles !== null && !Array.isArray(parsed.roles)) {
        const rawRoles = parsed.roles as Record<string, unknown>
        for (const role of ROLE_NAMES) {
          const route = parseStoredRoute(rawRoles[role])
          if (route !== undefined)
            roles[role] = route
        }
      }
      return {
        version: 1,
        commit: parsed.commit,
        enabled,
        owned,
        dismissedConflicts,
        roles,
        allowAllProviders: parsed.allowAllProviders === true,
      }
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
