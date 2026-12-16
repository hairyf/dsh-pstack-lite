import type { Snapshot } from '../src/types'
import { describe, expect, it } from 'vitest'
import { SKILL_DESCRIPTIONS } from '../src/catalogue'
import { dicts } from '../src/client/locales'
import { createSkillAvailability } from '../src/client/state'
import { createPstackTriggerSource } from '../src/client/trigger-source'

type Translate = (key: string, params?: Record<string, string | number>) => string

const t: Translate = (key, params) => {
  let value = dicts.zh[key as keyof typeof dicts.zh] ?? key
  for (const [name, replacement] of Object.entries(params ?? {}))
    value = value.replaceAll(`{${name}}`, String(replacement))
  return value
}

function snapshot(enabled: Record<string, boolean> = {}): Snapshot {
  return {
    source: { name: 'backnotprop/pstack', url: '', installed: null, latest: null, outdated: false },
    skills: Object.keys(SKILL_DESCRIPTIONS).map(name => ({
      name,
      description: '',
      enabled: enabled[name] ?? true,
      conflict: false,
    })),
    conflicts: [],
    conflictsDismissed: true,
    roles: [],
    allowAllProviders: false,
  }
}

function request(query: string) {
  return { query, position: 'leading' as const, drilled: false, signal: new AbortController().signal }
}

describe('pstack slash trigger source', () => {
  it('maps every user skill into its localized command group', async () => {
    const availability = createSkillAvailability()
    availability.update(snapshot())
    const source = createPstackTriggerSource(t, availability, Promise.resolve())
    const rows = await source.candidates({ sessionId: 'session' } as never, request(''))
    expect(source.order).toBe(-1)
    expect(source.showGroupTitle).toBe(false)
    expect(rows).toHaveLength(59)
    expect(rows[0]).toMatchObject({ name: 'architect', section: '工作流', description: '先设计类型、接口与模块边界' })
    expect(rows.find(row => row.name === 'how')).toMatchObject({ section: '理解代码与解释', description: '看懂代码结构、运行流程与职责归属' })
    expect(rows.find(row => row.name === 'principle-prove-it-works')).toMatchObject({ section: '原则' })
    expect(new Set(rows.map(row => row.section))).toEqual(new Set(['工作流', '理解代码与解释', '澄清目标与要求', '恢复上下文与复盘', '验证行为与改动', '写作', '原则', '帮助', '其他']))
  })

  it('filters by command name or localized description and hides disabled skills', async () => {
    const availability = createSkillAvailability()
    availability.update(snapshot({ how: false }))
    const source = createPstackTriggerSource(t, availability, Promise.resolve())
    const filtered = await source.candidates({ sessionId: 'session' } as never, request('大白话'))
    expect(filtered.map(row => row.name)).toEqual(['bro'])
    const rows = await source.candidates({ sessionId: 'session' } as never, request(''))
    expect(rows.some(row => row.name === 'how')).toBe(false)
    expect(rows).toHaveLength(58)
  })

  it('picks a row as a literal skill route for the official loader', async () => {
    const availability = createSkillAvailability()
    availability.update(snapshot())
    const source = createPstackTriggerSource(t, availability, Promise.resolve())
    const rows = await source.candidates({ sessionId: 'session' } as never, request(''))
    const how = rows.find(row => row.name === 'how')!
    expect(source.onPick({ candidate: how } as never)).toEqual({ text: '/how ' })
  })
})
