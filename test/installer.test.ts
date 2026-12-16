import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseSkillFile } from '../src/lib/frontmatter'
import { resolvePaths } from '../src/lib/home'
import { PstackLiteInstaller } from '../src/lib/installer'
import { ROLE_NAMES } from '../src/roles'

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
    expect(snapshot.skills.every(skill => skill.conflict === false)).toBe(true)
    expect(snapshot.conflictsDismissed).toBe(true)

    const installedSkill = parseSkillFile(await readFile(join(fixture.paths.officialSkills, 'poteto-mode', 'SKILL.md'), 'utf8'))
    expect(installedSkill?.description).toBe('Skill poteto-mode')
    expect(installedSkill?.modelInvocable).toBe(false)
    expect(installedSkill?.userInvocable).toBe(true)
    expect(await readFile(join(fixture.paths.officialSkills, 'poteto-mode', 'SKILL.md'), 'utf8'))
      .toBe(await readFile(join(repo, 'skills', 'poteto-mode', 'SKILL.md'), 'utf8'))

    const state = JSON.parse(await readFile(fixture.paths.stateFile, 'utf8'))
    expect(state.commit).toBe('commit-1')
    expect(state.enabled).toEqual({ 'architect': true, 'poteto-mode': true })
    expect(state.owned.sort()).toEqual(['architect', 'poteto-mode'])
    expect(state.dismissedConflicts).toEqual([])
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
    expect(snapshot.conflictsDismissed).toBe(false)
    expect(snapshot.skills.map(skill => [skill.name, skill.conflict, skill.enabled])).toEqual([
      ['architect', true, true],
      ['poteto-mode', false, true],
    ])
    expect(await readFile(join(external, 'SKILL.md'), 'utf8')).toBe('user-owned skill')

    const replaced = await installer.replaceLocal('architect')
    expect(replaced.conflicts).toEqual([])
    expect(replaced.conflictsDismissed).toBe(true)
    expect(replaced.skills.find(skill => skill.name === 'architect')?.conflict).toBe(false)
    expect(parseSkillFile(await readFile(join(external, 'SKILL.md'), 'utf8'))?.name).toBe('architect')
  })

  it('detects global and pstack source conflicts, keeps local copies after dismissal, and replaces them on demand', async () => {
    const fixture = await makeFixture()
    const repo = await fixtureRepo(fixture, 'repo', async (root) => {
      await writeSkill(root, 'architect', { dmi: true })
      await writeSkill(root, 'poteto-mode', { dmi: true })
    })
    fixture.archives.set('commit-1', repo)

    const globalSkill = join(fixture.paths.globalSkills, 'architect')
    await mkdir(globalSkill, { recursive: true })
    await writeFile(join(globalSkill, 'SKILL.md'), '---\nname: architect\ndescription: local global skill\ndisable-model-invocation: true\n---\n', 'utf8')

    const materialDir = join(fixture.paths.officialSkills, 'repos', 'git-pstack')
    const extensionRoot = join(materialDir, 'repo', 'skills')
    const extensionSkill = join(extensionRoot, 'poteto-mode')
    await mkdir(extensionSkill, { recursive: true })
    await writeFile(join(extensionSkill, 'SKILL.md'), '---\nname: poteto-mode\ndescription: local dsh skill\ndisable-model-invocation: true\n---\n', 'utf8')
    const otherRoot = join(fixture.root, 'other-skills')
    await mkdir(join(otherRoot, 'architect'), { recursive: true })
    await writeFile(join(otherRoot, 'architect', 'SKILL.md'), '---\nname: architect\ndescription: other source\ndisable-model-invocation: true\n---\n', 'utf8')
    const sourceState = {
      skillRoots: [
        { id: 'git-pstack', kind: 'git', label: 'backnotprop/pstack', url: 'https://github.com/backnotprop/pstack', roots: [extensionRoot], materialDir, addedAt: 1 },
        { id: 'other', kind: 'local', label: 'other/repo', roots: [otherRoot], addedAt: 2 },
      ],
    }
    await writeFile(fixture.paths.skillsStateFile, `${JSON.stringify(sourceState, null, 2)}\n`, 'utf8')

    const installer = createInstaller(fixture)
    await installer.start()
    const snapshot = await installer.snapshot()
    expect(snapshot.conflicts).toEqual(['architect', 'poteto-mode'])
    expect(snapshot.conflictsDismissed).toBe(false)
    expect(snapshot.skills.map(skill => [skill.name, skill.conflict])).toEqual([
      ['architect', true],
      ['poteto-mode', true],
    ])
    expect(existsSync(join(fixture.paths.officialSkills, 'architect'))).toBe(false)
    expect(existsSync(join(fixture.paths.officialSkills, 'poteto-mode'))).toBe(false)
    expect(await readFile(join(globalSkill, 'SKILL.md'), 'utf8')).toContain('local global skill')
    expect(await readFile(join(extensionSkill, 'SKILL.md'), 'utf8')).toContain('local dsh skill')
    expect(await readFile(join(otherRoot, 'architect', 'SKILL.md'), 'utf8')).toContain('other source')

    const kept = await installer.keepLocal()
    expect(kept.conflictsDismissed).toBe(true)
    expect(kept.conflicts).toEqual(['architect', 'poteto-mode'])
    expect(existsSync(globalSkill)).toBe(true)
    expect(existsSync(extensionSkill)).toBe(true)

    const restarted = createInstaller(fixture)
    await restarted.start()
    const afterRestart = await restarted.snapshot()
    expect(afterRestart.conflictsDismissed).toBe(true)
    expect(afterRestart.conflicts).toEqual(['architect', 'poteto-mode'])

    const replacedOne = await restarted.replaceLocal('architect')
    expect(replacedOne.conflicts).toEqual(['poteto-mode'])
    expect(replacedOne.conflictsDismissed).toBe(true)
    expect(replacedOne.skills.find(skill => skill.name === 'architect')?.conflict).toBe(false)
    expect(existsSync(globalSkill)).toBe(false)
    expect(existsSync(join(fixture.paths.officialSkills, 'architect', 'SKILL.md'))).toBe(true)
    expect(parseSkillFile(await readFile(join(fixture.paths.officialSkills, 'architect', 'SKILL.md'), 'utf8'))?.description).toBe('Skill architect')
    expect(existsSync(join(otherRoot, 'architect', 'SKILL.md'))).toBe(true)

    const replacedRest = await restarted.replaceLocal('poteto-mode')
    expect(replacedRest.conflicts).toEqual([])
    expect(replacedRest.conflictsDismissed).toBe(true)
    expect(replacedRest.skills.every(skill => !skill.conflict)).toBe(true)
    expect(existsSync(extensionSkill)).toBe(false)
    expect(existsSync(join(fixture.paths.officialSkills, 'poteto-mode', 'SKILL.md'))).toBe(true)
  })

  it('deletes local pstack skills and source registrations when replacing all', async () => {
    const fixture = await makeFixture()
    const repo = await fixtureRepo(fixture, 'repo', async (root) => {
      await writeSkill(root, 'architect', { dmi: true })
      await writeSkill(root, 'poteto-mode', { dmi: true })
    })
    fixture.archives.set('commit-1', repo)

    const globalSkill = join(fixture.paths.globalSkills, 'architect')
    await mkdir(globalSkill, { recursive: true })
    await writeFile(join(globalSkill, 'SKILL.md'), 'user global skill', 'utf8')
    const localOfficial = join(fixture.paths.officialSkills, 'poteto-mode')
    await mkdir(localOfficial, { recursive: true })
    await writeFile(join(localOfficial, 'SKILL.md'), 'user dsh skill', 'utf8')
    const materialDir = join(fixture.paths.officialSkills, 'repos', 'git-pstack')
    const extensionRoot = join(materialDir, 'repo', 'skills')
    await mkdir(join(extensionRoot, 'architect'), { recursive: true })
    await writeFile(join(extensionRoot, 'architect', 'SKILL.md'), 'local pstack source skill', 'utf8')
    const otherRoot = join(fixture.root, 'other-skills')
    await mkdir(join(otherRoot, 'keep-me'), { recursive: true })
    await writeFile(join(otherRoot, 'keep-me', 'SKILL.md'), 'other source', 'utf8')
    const sourceState = {
      skillRoots: [
        { id: 'git-pstack', kind: 'git', label: 'backnotprop/pstack', url: 'https://github.com/backnotprop/pstack', roots: [extensionRoot], materialDir, addedAt: 1 },
        { id: 'other', kind: 'local', label: 'other/repo', roots: [otherRoot], addedAt: 2 },
      ],
      extra: 'keep me',
    }
    await writeFile(fixture.paths.skillsStateFile, `${JSON.stringify(sourceState, null, 2)}\n`, 'utf8')

    const installer = createInstaller(fixture)
    await installer.start()
    const before = await installer.snapshot()
    expect(before.conflicts).toEqual(['architect', 'poteto-mode'])
    expect(before.conflictsDismissed).toBe(false)

    const snapshot = await installer.replaceAllLocal()
    expect(snapshot.conflicts).toEqual([])
    expect(snapshot.conflictsDismissed).toBe(true)
    expect(snapshot.skills.every(skill => !skill.conflict && skill.enabled)).toBe(true)
    expect(snapshot.skills.map(skill => skill.name)).toEqual(['architect', 'poteto-mode'])
    expect(existsSync(globalSkill)).toBe(false)
    expect(existsSync(join(fixture.paths.officialSkills, 'poteto-mode', 'SKILL.md'))).toBe(true)
    expect(parseSkillFile(await readFile(join(fixture.paths.officialSkills, 'poteto-mode', 'SKILL.md'), 'utf8'))?.name).toBe('poteto-mode')
    expect(existsSync(materialDir)).toBe(false)
    expect(existsSync(join(otherRoot, 'keep-me', 'SKILL.md'))).toBe(true)
    const state = JSON.parse(await readFile(fixture.paths.skillsStateFile, 'utf8'))
    expect(state.extra).toBe('keep me')
    expect(state.skillRoots).toHaveLength(1)
    expect(state.skillRoots[0].label).toBe('other/repo')
  })

  it('installs and updates skill files verbatim without rewriting their content', async () => {
    const fixture = await makeFixture()
    const repo1 = await fixtureRepo(fixture, 'repo-1', async (root) => {
      await writeSkill(root, 'how', { dmi: true, description: 'Use for long upstream prose.', body: '# v1' })
    })
    const repo2 = await fixtureRepo(fixture, 'repo-2', async (root) => {
      await writeSkill(root, 'how', { dmi: true, description: 'Use for long upstream prose.', body: '# v2' })
    })
    fixture.archives.set('commit-1', repo1)
    fixture.archives.set('commit-2', repo2)
    const first = createInstaller(fixture)
    await first.start()
    const cacheFile = join(fixture.paths.skillsCache, 'how', 'SKILL.md')
    const officialFile = join(fixture.paths.officialSkills, 'how', 'SKILL.md')
    expect(await readFile(cacheFile, 'utf8')).toBe(await readFile(join(repo1, 'skills', 'how', 'SKILL.md'), 'utf8'))
    expect(await readFile(officialFile, 'utf8')).toBe(await readFile(join(repo1, 'skills', 'how', 'SKILL.md'), 'utf8'))
    expect(parseSkillFile(await readFile(officialFile, 'utf8'))?.description).toBe('Use for long upstream prose.')

    fixture.state.latest = 'commit-2'
    await first.update()
    expect(await readFile(cacheFile, 'utf8')).toBe(await readFile(join(repo2, 'skills', 'how', 'SKILL.md'), 'utf8'))
    expect(await readFile(officialFile, 'utf8')).toBe(await readFile(join(repo2, 'skills', 'how', 'SKILL.md'), 'utf8'))

    fixture.downloaded.length = 0
    const second = createInstaller(fixture)
    await second.start()
    const snapshot = await second.snapshot()
    expect(fixture.downloaded).toEqual([])
    expect(snapshot.skills.find(skill => skill.name === 'how')?.description).toBe('Use for long upstream prose.')
    expect(await readFile(officialFile, 'utf8')).toBe(await readFile(join(repo2, 'skills', 'how', 'SKILL.md'), 'utf8'))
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

  it('persists role model overrides and the provider access switch across updates', async () => {
    const fixture = await makeFixture()
    const repo1 = await fixtureRepo(fixture, 'repo-1', async (root) => {
      await writeSkill(root, 'poteto-mode', { dmi: true })
    })
    const repo2 = await fixtureRepo(fixture, 'repo-2', async (root) => {
      await writeSkill(root, 'poteto-mode', { dmi: true })
      await writeSkill(root, 'swarm', { dmi: true })
    })
    fixture.archives.set('commit-1', repo1)
    fixture.archives.set('commit-2', repo2)

    const installer = createInstaller(fixture)
    await installer.start()
    const defaults = await installer.snapshot()
    expect(defaults.roles).toEqual(ROLE_NAMES.map(name => ({ name, model: null })))
    expect(defaults.allowAllProviders).toBe(false)

    const override = { provider: 'deepseek-official', model: 'deepseek-chat', reasoningEffort: 'high' }
    const withRole = await installer.setRoleModel('general', override)
    expect(withRole.roles.find(role => role.name === 'general')?.model).toEqual(override)
    expect(withRole.roles.filter(role => role.model !== null)).toHaveLength(1)
    expect((await installer.roleSettings()).roles.general).toEqual(override)

    const access = await installer.setAllowAllProviders(true)
    expect(access.allowAllProviders).toBe(true)

    fixture.state.latest = 'commit-2'
    const updated = await installer.update()
    expect(updated.roles.find(role => role.name === 'general')?.model).toEqual(override)
    expect(updated.allowAllProviders).toBe(true)

    const restarted = createInstaller(fixture)
    await restarted.start()
    await restarted.snapshot()
    const settings = await restarted.roleSettings()
    expect(settings.roles).toMatchObject({
      'general': override,
      'poteto-agent': null,
      'comment-sicko': null,
      'readonly': null,
    })
    expect(settings.allowAllProviders).toBe(true)

    await expect(restarted.setRoleModel('unknown' as never, override)).rejects.toThrow('未知角色')
    await expect(restarted.setRoleModel('general', { provider: 'deepseek-official', model: '' })).rejects.toThrow('provider 和 model')
    const cleared = await restarted.setRoleModel('general', null)
    expect(cleared.roles.find(role => role.name === 'general')?.model).toBeNull()
    expect((await restarted.roleSettings()).roles.general).toBeNull()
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
