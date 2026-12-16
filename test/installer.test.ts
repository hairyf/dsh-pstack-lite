import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { resolvePaths } from '../src/lib/home'
import { PstackLiteInstaller } from '../src/lib/installer'

interface SkillFixture {
  dmi?: boolean
  ui?: boolean
  description?: string
  body?: string
  files?: Record<string, string>
}

async function writeSkill(repoRoot: string, name: string, options: SkillFixture = {}): Promise<void> {
  const dir = join(repoRoot, 'skills', name)
  await mkdir(dir, { recursive: true })
  const lines = ['---', `name: ${name}`, `description: ${JSON.stringify(options.description ?? `Skill ${name}`)}`]
  if (options.dmi === true)
    lines.push('disable-model-invocation: true')
  if (options.dmi === false)
    lines.push('disable-model-invocation: false')
  if (options.ui === false)
    lines.push('user-invocable: false')
  lines.push('---', '', options.body ?? `# ${name}`)
  await writeFile(join(dir, 'SKILL.md'), lines.join('\n'), 'utf8')
  for (const [path, content] of Object.entries(options.files ?? {})) {
    await mkdir(join(dir, path, '..'), { recursive: true })
    await writeFile(join(dir, path), content, 'utf8')
  }
}

interface Fixture {
  root: string
  paths: ReturnType<typeof resolvePaths>
  archives: Map<string, string>
  state: { latest: string }
  downloaded: string[]
}

const cleanups: Array<() => Promise<void>> = []

afterEach(async () => {
  while (cleanups.length > 0)
    await cleanups.pop()!()
})

async function makeFixture(): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), 'dsh-pstack-lite-test-'))
  cleanups.push(() => rm(root, { recursive: true, force: true }))
  const paths = resolvePaths({ DSH_HOME: join(root, 'dsh') }, root)
  const archives = new Map<string, string>()
  const state = { latest: 'commit-1' }
  const downloaded: string[] = []
  return { root, paths, archives, state, downloaded }
}

function createInstaller(fixture: Fixture): PstackLiteInstaller {
  return new PstackLiteInstaller({
    paths: fixture.paths,
    fetchCommit: async () => fixture.state.latest,
    downloadArchive: async (commit) => {
      fixture.downloaded.push(commit)
      const path = fixture.archives.get(commit)
      if (path === undefined)
        throw new Error(`missing archive for ${commit}`)
      return new TextEncoder().encode(path)
    },
    extract: async (archive, destDir) => {
      const source = new TextDecoder().decode(archive)
      await cp(source, join(destDir, 'pstack-fixture'), { recursive: true })
    },
  })
}

async function fixtureRepo(fixture: Fixture, name: string, setup: (repo: string) => Promise<void>): Promise<string> {
  const repo = join(fixture.root, name)
  await mkdir(repo, { recursive: true })
  await setup(repo)
  return repo
}

describe('pstack-lite installer', () => {
  it('auto-installs only user-invocable-only skills and enables all by default', async () => {
    const fixture = await makeFixture()
    const repo = await fixtureRepo(fixture, 'repo-1', async (root) => {
      await writeSkill(root, 'poteto-mode', { dmi: true, files: { 'playbooks/feature.md': 'feature playbook' } })
      await writeSkill(root, 'architect', { dmi: true })
      await writeSkill(root, 'setup-pstack')
      await writeSkill(root, 'model-skill', { dmi: true, ui: false })
    })
    fixture.archives.set('commit-1', repo)

    const installer = createInstaller(fixture)
    await installer.start()
    const snapshot = await installer.snapshot()

    expect(snapshot.source).toMatchObject({
      name: 'backnotprop/pstack',
      installed: 'commit-1',
      latest: 'commit-1',
      outdated: false,
    })
    expect(snapshot.source.error).toBeUndefined()
    expect(snapshot.skills.map(skill => skill.name)).toEqual(['architect', 'poteto-mode'])
    expect(snapshot.skills.every(skill => skill.enabled)).toBe(true)
    expect(fixture.downloaded).toEqual(['commit-1'])

    expect(existsSync(join(fixture.paths.officialSkills, 'poteto-mode', 'SKILL.md'))).toBe(true)
    expect(await readFile(join(fixture.paths.officialSkills, 'poteto-mode', 'playbooks', 'feature.md'), 'utf8')).toBe('feature playbook')
    expect(existsSync(join(fixture.paths.officialSkills, 'architect', 'SKILL.md'))).toBe(true)
    expect(existsSync(join(fixture.paths.officialSkills, 'setup-pstack'))).toBe(false)
    expect(existsSync(join(fixture.paths.officialSkills, 'model-skill'))).toBe(false)

    const state = JSON.parse(await readFile(fixture.paths.stateFile, 'utf8'))
    expect(state.commit).toBe('commit-1')
    expect(state.enabled).toEqual({ 'architect': true, 'poteto-mode': true })
    expect(state.owned.sort()).toEqual(['architect', 'poteto-mode'])
  })

  it('toggles one skill without touching the source cache', async () => {
    const fixture = await makeFixture()
    const repo = await fixtureRepo(fixture, 'repo', async (root) => {
      await writeSkill(root, 'poteto-mode', { dmi: true })
      await writeSkill(root, 'architect', { dmi: true })
    })
    fixture.archives.set('commit-1', repo)
    const installer = createInstaller(fixture)
    await installer.start()

    const disabled = await installer.setEnabled('architect', false)
    expect(disabled.skills.find(skill => skill.name === 'architect')?.enabled).toBe(false)
    expect(existsSync(join(fixture.paths.officialSkills, 'architect'))).toBe(false)
    expect(existsSync(join(fixture.paths.skillsCache, 'architect', 'SKILL.md'))).toBe(true)
    expect(existsSync(join(fixture.paths.officialSkills, 'poteto-mode', 'SKILL.md'))).toBe(true)

    const enabled = await installer.setEnabled('architect', true)
    expect(enabled.skills.find(skill => skill.name === 'architect')?.enabled).toBe(true)
    expect(existsSync(join(fixture.paths.officialSkills, 'architect', 'SKILL.md'))).toBe(true)
    expect(enabled.source.latest).toBe('commit-1')

    await expect(installer.setEnabled('missing', false)).rejects.toThrow('未知技能')
  })

  it('updates content, adds new skills enabled, removes dropped ones, and keeps disabled choices', async () => {
    const fixture = await makeFixture()
    const repo1 = await fixtureRepo(fixture, 'repo-1', async (root) => {
      await writeSkill(root, 'poteto-mode', { dmi: true, body: '# v1' })
      await writeSkill(root, 'architect', { dmi: true })
    })
    const repo2 = await fixtureRepo(fixture, 'repo-2', async (root) => {
      await writeSkill(root, 'poteto-mode', { dmi: true, body: '# v2' })
      await writeSkill(root, 'swarm', { dmi: true })
    })
    fixture.archives.set('commit-1', repo1)
    fixture.archives.set('commit-2', repo2)

    const installer = createInstaller(fixture)
    await installer.start()
    await installer.setEnabled('poteto-mode', false)
    fixture.state.latest = 'commit-2'
    const snapshot = await installer.update()

    expect(snapshot.source).toMatchObject({ installed: 'commit-2', latest: 'commit-2', outdated: false })
    expect(snapshot.skills.map(skill => [skill.name, skill.enabled])).toEqual([
      ['poteto-mode', false],
      ['swarm', true],
    ])
    expect(existsSync(join(fixture.paths.officialSkills, 'poteto-mode'))).toBe(false)
    expect(existsSync(join(fixture.paths.officialSkills, 'architect'))).toBe(false)
    expect(existsSync(join(fixture.paths.officialSkills, 'swarm', 'SKILL.md'))).toBe(true)
    expect(await readFile(join(fixture.paths.skillsCache, 'poteto-mode', 'SKILL.md'), 'utf8')).toContain('# v2')
    expect(fixture.downloaded).toEqual(['commit-1', 'commit-2'])

    const reenabled = await installer.setEnabled('poteto-mode', true)
    expect(reenabled.skills.find(skill => skill.name === 'poteto-mode')?.enabled).toBe(true)
    expect(await readFile(join(fixture.paths.officialSkills, 'poteto-mode', 'SKILL.md'), 'utf8')).toContain('# v2')
  })

  it('leaves same-named external skills untouched and reports the conflict', async () => {
    const fixture = await makeFixture()
    const repo = await fixtureRepo(fixture, 'repo', async (root) => {
      await writeSkill(root, 'architect', { dmi: true })
      await writeSkill(root, 'poteto-mode', { dmi: true })
    })
    fixture.archives.set('commit-1', repo)
    const external = join(fixture.paths.officialSkills, 'architect')
    await mkdir(external, { recursive: true })
    await writeFile(join(external, 'SKILL.md'), 'user-owned skill', 'utf8')

    const installer = createInstaller(fixture)
    await installer.start()
    const snapshot = await installer.snapshot()

    expect(snapshot.conflicts).toEqual(['architect'])
    expect(snapshot.skills.map(skill => skill.name)).toEqual(['poteto-mode'])
    expect(await readFile(join(external, 'SKILL.md'), 'utf8')).toBe('user-owned skill')
  })

  it('reconciles missing enabled files and persists state across restarts without re-downloading', async () => {
    const fixture = await makeFixture()
    const repo = await fixtureRepo(fixture, 'repo', async (root) => {
      await writeSkill(root, 'poteto-mode', { dmi: true })
      await writeSkill(root, 'architect', { dmi: true })
    })
    fixture.archives.set('commit-1', repo)
    const first = createInstaller(fixture)
    await first.start()
    await first.setEnabled('architect', false)
    await rm(join(fixture.paths.officialSkills, 'poteto-mode'), { recursive: true, force: true })
    fixture.downloaded.length = 0

    const second = createInstaller(fixture)
    await second.start()
    const snapshot = await second.snapshot()
    expect(fixture.downloaded).toEqual([])
    expect(snapshot.skills.map(skill => [skill.name, skill.enabled])).toEqual([
      ['architect', false],
      ['poteto-mode', true],
    ])
    expect(existsSync(join(fixture.paths.officialSkills, 'poteto-mode', 'SKILL.md'))).toBe(true)
    expect(existsSync(join(fixture.paths.officialSkills, 'architect'))).toBe(false)
  })

  it('reports an install failure and recovers on retry', async () => {
    const fixture = await makeFixture()
    const repo = await fixtureRepo(fixture, 'repo', async (root) => {
      await writeSkill(root, 'poteto-mode', { dmi: true })
    })
    fixture.archives.set('commit-1', repo)
    const originalFetch = fixture.state.latest
    fixture.state.latest = 'commit-1'
    const installer = new PstackLiteInstaller({
      paths: fixture.paths,
      fetchCommit: async () => {
        if (fixture.downloaded.length === 0)
          throw new Error('offline')
        return originalFetch
      },
      downloadArchive: async (commit) => {
        fixture.downloaded.push(commit)
        return new TextEncoder().encode(repo)
      },
      extract: async (archive, destDir) => {
        await cp(new TextDecoder().decode(archive), join(destDir, 'repo'), { recursive: true })
      },
    })
    await installer.start()
    const failed = await installer.snapshot({ check: false })
    expect(failed.source.installed).toBeNull()
    expect(failed.source.error).toContain('offline')
    expect(failed.skills).toEqual([])

    fixture.downloaded.push('retry')
    const recovered = await installer.update()
    expect(recovered.source.installed).toBe('commit-1')
    expect(recovered.skills.map(skill => skill.name)).toEqual(['poteto-mode'])
  })
})
