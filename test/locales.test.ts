import { describe, expect, it } from 'vitest'
import { dicts } from '../src/client/locales'

describe('plugin locale dictionaries', () => {
  it('keeps zh and en keys aligned', () => {
    expect(Object.keys(dicts.zh).sort()).toEqual(Object.keys(dicts.en).sort())
  })

  it('localizes command and settings descriptions per language', () => {
    expect(dicts.zh['skill.how']).toBe('看懂代码结构、运行流程与职责归属')
    expect(dicts.en['skill.how']).toBe('Understand code structure, execution flow, and ownership')
    expect(dicts.zh['skill.bro']).toBe('用大白话重述上一条回复')
    expect(dicts.en['skill.bro']).toBe('Rephrase the last reply in plain language')
    expect(dicts.zh['group.workflow']).toBe('工作流')
    expect(dicts.en['group.workflow']).toBe('Workflow')
  })

  it('uses the single-action conflict wording', () => {
    expect(dicts.zh['dialog.question']).toBe('是否替换本地？删除本地并改由 DSH Pstack 插件管理。')
    expect(dicts.zh['action.replaceLocal']).toBe('替换本地')
    expect(dicts.zh['dialog.title']).toBe('本地技能冲突')
  })

  it('labels roles and recommends a capability profile for each role', () => {
    expect(dicts.zh['roleLabel.general']).toBe('General')
    expect(dicts.zh['roleLabel.poteto-agent']).toBe('Poteto Agent')
    expect(dicts.zh['roleLabel.comment-sicko']).toBe('Comment Sicko')
    expect(dicts.zh['roleLabel.readonly']).toBe('Readonly')
    expect(dicts.zh['role.general']).toContain('综合能力')
    expect(dicts.zh['role.poteto-agent']).toContain('代码能力')
    expect(dicts.zh['role.comment-sicko']).toContain('审查分析')
    expect(dicts.zh['role.readonly']).toContain('长上下文')
    expect(dicts.en['roleLabel.general']).toBe('General')
    expect(dicts.en['role.poteto-agent']).toContain('coding model')
  })
})
