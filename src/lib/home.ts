import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import process from 'node:process'

export interface Paths {
  home: string
  stateDir: string
  stateFile: string
  cacheDir: string
  skillsCache: string
  officialSkills: string
}

export function resolveDshHome(
  env: Readonly<Record<string, string | undefined>> = process.env,
  home: string = homedir(),
): string {
  const raw = env.DSH_HOME?.trim()
  const path = raw === undefined || raw === '' ? join(home, '.dsh') : raw
  const expanded = path === '~'
    ? home
    : path.startsWith('~/') || path.startsWith('~\\')
      ? join(home, path.slice(2))
      : path
  return resolve(expanded)
}

export function resolvePaths(
  env: Readonly<Record<string, string | undefined>> = process.env,
  home: string = homedir(),
): Paths {
  const dshHome = resolveDshHome(env, home)
  const stateDir = join(dshHome, 'state', 'pstack-lite')
  const cacheDir = join(dshHome, 'cache', 'pstack-lite')
  return {
    home: dshHome,
    stateDir,
    stateFile: join(stateDir, 'state.json'),
    cacheDir,
    skillsCache: join(cacheDir, 'skills'),
    officialSkills: join(dshHome, 'skills'),
  }
}
