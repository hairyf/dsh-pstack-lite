import { describe, expect, it } from 'vitest'
import { describeSkill, groupSkills, SKILL_GROUP_LABELS, SKILL_GROUP_ORDER, skillGroup } from '../src/catalogue'

describe('skill catalogue', () => {
  it('maps workflow, manual, and principle skills to functional groups', () => {
    expect(skillGroup('poteto-mode')).toBe('workflow')
    expect(skillGroup('how')).toBe('understand')
    expect(skillGroup('sharpen')).toBe('clarify')
    expect(skillGroup('recall')).toBe('resume')
    expect(skillGroup('statechart')).toBe('verify')
    expect(skillGroup('technical-writing')).toBe('writing')
    expect(skillGroup('principle-prove-it-works')).toBe('principles')
    expect(skillGroup('poteto-help')).toBe('help')
    expect(skillGroup('make-bot-ui')).toBe('other')
    expect(skillGroup('unknown-future-skill')).toBe('other')
  })

  it('uses the curated purpose when available and falls back to the upstream description', () => {
    expect(describeSkill({ name: 'how', description: 'upstream description' })).toBe('看懂代码结构和运行流程')
    expect(describeSkill({ name: 'architect', description: 'upstream description' })).toBe('upstream description')
  })

  it('groups skills in the fixed display order and sorts names inside a group', () => {
    const skills = [
      { name: 'poteto-help' },
      { name: 'swarm' },
      { name: 'architect' },
      { name: 'principle-prove-it-works' },
      { name: 'how' },
    ]
    const groups = groupSkills(skills)
    expect(groups.map(group => group.group)).toEqual(['workflow', 'understand', 'principles', 'help'])
    expect(groups[0]!.skills.map(skill => skill.name)).toEqual(['architect', 'swarm'])
    expect(SKILL_GROUP_ORDER.every(group => SKILL_GROUP_LABELS[group] !== undefined)).toBe(true)
  })
})
