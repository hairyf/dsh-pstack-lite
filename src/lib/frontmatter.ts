export interface SkillMetadata {
  name: string
  description: string
  modelInvocable: boolean
  userInvocable: boolean
}

const SKILL_FILE = /^---\n([\s\S]*?)\n---(?:\n|$)/
const TRUE_VALUES = new Set(['true', 'yes', 'on', '1'])
const FALSE_VALUES = new Set(['false', 'no', 'off', '0'])

function parseBoolean(raw: string | undefined): boolean | undefined | null {
  if (raw === undefined || raw === '')
    return undefined
  const value = raw.trim().toLowerCase()
  if (TRUE_VALUES.has(value))
    return true
  if (FALSE_VALUES.has(value))
    return false
  return null
}

function parseScalar(raw: string): string {
  const value = raw.trim()
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value) as string
    }
    catch {
      return value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\')
    }
  }
  if (value.startsWith('\'') && value.endsWith('\''))
    return value.slice(1, -1).replaceAll('\'\'', '\'')
  return value.replace(/\s+#.*$/u, '')
}

function foldBlock(lines: string[], literal: boolean): string {
  const content = [...lines]
  while (content[0] === '')
    content.shift()
  while (content[content.length - 1] === '')
    content.pop()
  if (literal)
    return content.join('\n')
  let result = ''
  for (const line of content) {
    if (line === '')
      result += '\n'
    else
      result += (result !== '' && !result.endsWith('\n') ? ' ' : '') + line
  }
  return result
}

function parseFields(frontmatter: string): Map<string, string> {
  const lines = frontmatter.split('\n')
  const fields = new Map<string, string>()
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!
    if (line === '' || /^\s/u.test(line) || line.startsWith('#'))
      continue
    const match = /^([\w-]+):(.*)$/u.exec(line)
    if (match === null)
      continue
    const key = match[1]!
    let rest = match[2]!.trim()
    if (rest === '>' || rest === '>-' || rest === '|' || rest === '|-') {
      const block: string[] = []
      let cursor = index + 1
      for (; cursor < lines.length; cursor++) {
        const next = lines[cursor]!
        if (next.trim() === '') {
          block.push('')
          continue
        }
        if (!/^\s/u.test(next))
          break
        block.push(next.trimStart())
      }
      index = cursor - 1
      fields.set(key, foldBlock(block, rest.startsWith('|')))
      continue
    }
    if (rest === '') {
      fields.set(key, '')
      continue
    }
    if (!/^["']/u.test(rest)) {
      let cursor = index + 1
      while (cursor < lines.length) {
        const next = lines[cursor]!
        if (next === '' || !/^\s/u.test(next) || /^\s*#/u.test(next))
          break
        rest += ` ${next.trim()}`
        cursor++
      }
      index = cursor - 1
    }
    fields.set(key, parseScalar(rest))
  }
  return fields
}

export function parseSkillFile(text: string): SkillMetadata | null {
  const normalized = text.replace(/\r\n/g, '\n')
  const match = SKILL_FILE.exec(normalized)
  if (match === null)
    return null
  const fields = parseFields(match[1]!)
  const name = fields.get('name')?.trim()
  const description = fields.get('description')?.trim()
  if (!name || !description)
    return null
  const disableModelInvocation = parseBoolean(fields.get('disable-model-invocation'))
  const userInvocable = parseBoolean(fields.get('user-invocable'))
  if (disableModelInvocation === null || userInvocable === null)
    return null
  return {
    name,
    description,
    modelInvocable: disableModelInvocation !== true,
    userInvocable: userInvocable !== false,
  }
}

export function isUserOnlySkill(metadata: SkillMetadata): boolean {
  return metadata.modelInvocable === false && metadata.userInvocable === true
}

export const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
