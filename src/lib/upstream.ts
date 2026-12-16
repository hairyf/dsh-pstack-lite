import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join, relative } from 'node:path'
import { SOURCE_REF, SOURCE_URL } from '../shared'
import { isUserOnlySkill, parseSkillFile, SKILL_NAME_RE } from './frontmatter'

const USER_AGENT = 'dsh-pstack-lite'
const COMMIT_RE = /Grit::Commit\/([0-9a-f]{40})/u
const TARBALL_ORIGIN = 'https://codeload.github.com/backnotprop/pstack/tar.gz'
const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024

export interface UpstreamSkill {
  name: string
  description: string
  dir: string
}

export async function fetchLatestCommit(): Promise<string> {
  const response = await fetch(`${SOURCE_URL}/commits/${SOURCE_REF}.atom`, {
    headers: {
      'accept': 'application/atom+xml',
      'user-agent': USER_AGENT,
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(25_000),
  })
  if (!response.ok)
    throw new Error(`无法读取上游版本（HTTP ${response.status}）`)
  const body = await response.text()
  const match = COMMIT_RE.exec(body)
  if (match === null)
    throw new Error('无法从上游版本源解析 commit hash')
  return match[1]!
}

export async function downloadArchive(commit: string): Promise<Uint8Array> {
  const response = await fetch(`${TARBALL_ORIGIN}/${commit}`, {
    headers: { 'user-agent': USER_AGENT },
    redirect: 'follow',
    signal: AbortSignal.timeout(120_000),
  })
  if (!response.ok)
    throw new Error(`下载上游技能包失败（HTTP ${response.status}）`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.byteLength > MAX_ARCHIVE_BYTES)
    throw new Error('上游技能包超过 64 MiB 上限')
  return bytes
}

function runTar(args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('tar', args, {
      cwd,
      windowsHide: true,
      timeout: 120_000,
      maxBuffer: 16 * 1024 * 1024,
    }, (error, _stdout, stderr) => {
      if (error === null) {
        resolve()
        return
      }
      const detail = typeof stderr === 'string' && stderr.trim() !== '' ? stderr.trim() : error.message
      reject(new Error(`解压上游技能包失败：${detail}`))
    })
  })
}

export async function extractTarball(archive: Uint8Array, destDir: string, scratchDir: string): Promise<void> {
  await mkdir(destDir, { recursive: true })
  await mkdir(scratchDir, { recursive: true })
  const archiveName = `pstack-${randomUUID()}.tar.gz`
  await writeFile(join(scratchDir, archiveName), archive)
  try {
    // Run from the scratch directory with relative paths: GNU tar on Windows
    // interprets `C:` inside an absolute path as a remote host.
    await runTar(['-xzf', basename(archiveName), '-C', relative(scratchDir, destDir) || '.'], scratchDir)
  }
  finally {
    await rm(join(scratchDir, archiveName), { force: true })
  }
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory()
  }
  catch {
    return false
  }
}

export async function findSkillsDir(extractedDir: string): Promise<string> {
  const candidates = [join(extractedDir, 'skills')]
  for (const entry of await readdir(extractedDir, { withFileTypes: true })) {
    if (entry.isDirectory())
      candidates.push(join(extractedDir, entry.name, 'skills'))
  }
  for (const candidate of candidates) {
    if (await isDirectory(candidate))
      return candidate
  }
  throw new Error('上游技能包中没有 skills 目录')
}

export async function collectEligibleSkills(skillsDir: string): Promise<UpstreamSkill[]> {
  const skills: UpstreamSkill[] = []
  const seen = new Set<string>()
  for (const entry of await readdir(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory())
      continue
    const dir = join(skillsDir, entry.name)
    let text: string
    try {
      text = await readFile(join(dir, 'SKILL.md'), 'utf8')
    }
    catch {
      continue
    }
    const metadata = parseSkillFile(text)
    if (metadata === null || !isUserOnlySkill(metadata) || !SKILL_NAME_RE.test(metadata.name) || seen.has(metadata.name))
      continue
    seen.add(metadata.name)
    skills.push({ name: metadata.name, description: metadata.description, dir })
  }
  return skills.sort((left, right) => left.name.localeCompare(right.name))
}
