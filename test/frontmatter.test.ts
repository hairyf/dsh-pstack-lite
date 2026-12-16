import { describe, expect, it } from 'vitest'
import { isUserOnlySkill, parseSkillFile } from '../src/lib/frontmatter'

describe('skill frontmatter', () => {
  it('parses quoted descriptions and invocation flags', () => {
    const metadata = parseSkillFile([
      '---',
      'name: how',
      'description: "Use for \\"how does X work\\" and walkthroughs."',
      'disable-model-invocation: true',
      '---',
      '',
      '# How',
    ].join('\n'))
    expect(metadata).toEqual({
      name: 'how',
      description: 'Use for "how does X work" and walkthroughs.',
      modelInvocable: false,
      userInvocable: true,
    })
    expect(isUserOnlySkill(metadata!)).toBe(true)
  })

  it('parses folded block descriptions', () => {
    const metadata = parseSkillFile([
      '---',
      'name: make-bot-ui',
      'description: >-',
      '  Use when building a custom UI.',
      '  The bot wakes with that JSON.',
      'disable-model-invocation: true',
      '---',
    ].join('\n'))
    expect(metadata?.description).toBe('Use when building a custom UI. The bot wakes with that JSON.')
    expect(metadata?.modelInvocable).toBe(false)
  })

  it('accepts the YAML boolean spellings DeepSeek Harness accepts', () => {
    const metadata = parseSkillFile([
      '---',
      'name: sample',
      'description: Sample',
      'disable-model-invocation: yes',
      'user-invocable: off',
      '---',
    ].join('\n'))
    expect(metadata).toMatchObject({ modelInvocable: false, userInvocable: false })
    expect(isUserOnlySkill(metadata!)).toBe(false)
  })

  it('treats omitted invocation keys as allowed', () => {
    const metadata = parseSkillFile([
      '---',
      'name: setup-pstack',
      'description: Setup',
      '---',
    ].join('\n'))
    expect(metadata).toMatchObject({ modelInvocable: true, userInvocable: true })
    expect(isUserOnlySkill(metadata!)).toBe(false)
  })

  it('rejects invalid invocation values and files without frontmatter', () => {
    expect(parseSkillFile('---\nname: bad\ndescription: Bad\ndisable-model-invocation: sometimes\n---')).toBeNull()
    expect(parseSkillFile('# no frontmatter')).toBeNull()
    expect(parseSkillFile('---\nname: missing-description\n---')).toBeNull()
  })
})
