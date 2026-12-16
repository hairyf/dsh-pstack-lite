import type { InputTriggerCandidate, InputTriggerSource } from '@deepseek-ai/dsh-client-ui-input-trigger/client'
import type { PstackLiteTranslate } from './locales'
import type { SkillAvailability } from './state'
import { orderedSkillNames, skillGroup } from '../catalogue'

function matches(query: string, name: string, description: string, group: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/u).filter(Boolean)
  if (terms.length === 0)
    return true
  const haystack = `${name} ${description} ${group}`.toLowerCase()
  return terms.every(term => haystack.includes(term))
}

export function createPstackTriggerSource(
  t: PstackLiteTranslate,
  availability: SkillAvailability,
  ready: Promise<void>,
): InputTriggerSource {
  return {
    trigger: '/',
    name: 'pstack',
    order: -1,
    showGroupTitle: false,
    async candidates(_session, req) {
      await ready
      if (req.signal.aborted)
        return []
      const rows: InputTriggerCandidate[] = []
      for (const name of orderedSkillNames()) {
        if (!availability.isAvailable(name))
          continue
        const description = t(`skill.${name}`)
        const group = t(`group.${skillGroup(name)}`)
        if (!matches(req.query, name, description, group))
          continue
        rows.push({ name, description, section: group, value: name })
      }
      return rows
    },
    onPick(pick) {
      return { text: `/${pick.candidate.name} ` }
    },
  }
}
