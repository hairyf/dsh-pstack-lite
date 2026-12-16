import { describe, expect, it } from 'vitest'
import {
  groupSkills,
  isKnownSkill,
  orderedSkillNames,
  SKILL_DESCRIPTIONS,
  SKILL_GROUP_LABELS,
  SKILL_GROUP_ORDER,
  skillGroup,
} from '../src/catalogue'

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

  it('provides concise zh and en summaries instead of upstream prose', () => {
    expect(SKILL_DESCRIPTIONS.how).toEqual({
      zh: '看懂代码结构、运行流程与职责归属',
      en: 'Understand code structure, execution flow, and ownership',
    })
    expect(SKILL_DESCRIPTIONS.bro).toEqual({
      zh: '用大白话重述上一条回复',
      en: 'Rephrase the last reply in plain language',
    })
    expect(isKnownSkill('how')).toBe(true)
    expect(isKnownSkill('unknown-future-skill')).toBe(false)
  })

  it('covers every known skill with short descriptions in both languages', () => {
    expect(Object.keys(SKILL_DESCRIPTIONS)).toHaveLength(59)
    for (const [name, text] of Object.entries(SKILL_DESCRIPTIONS)) {
      expect(isKnownSkill(name)).toBe(true)
      expect(text.zh).toMatch(/[\u4E00-\u9FFF]/u)
      expect(text.en).toMatch(/[A-Za-z]/u)
      expect(text.zh).not.toContain(' / ')
      expect(text.en).not.toContain(' / ')
    }
    for (const group of SKILL_GROUP_ORDER) {
      expect(SKILL_GROUP_LABELS[group].zh.length).toBeGreaterThan(0)
      expect(SKILL_GROUP_LABELS[group].en.length).toBeGreaterThan(0)
    }
  })

  it('orders commands by functional group and name', () => {
    const ordered = orderedSkillNames()
    expect(ordered).toHaveLength(59)
    expect(ordered.slice(0, 6)).toEqual(['architect', 'arena', 'figure-it-out', 'interrogate', 'poteto-mode', 'swarm'])
    expect(ordered[ordered.length - 1]).toBe('make-bot-ui')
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
  })
})
