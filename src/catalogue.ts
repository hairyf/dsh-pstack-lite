export type SkillGroup = 'workflow' | 'understand' | 'clarify' | 'resume' | 'verify' | 'writing' | 'principles' | 'help' | 'other'

export const SKILL_GROUP_ORDER: readonly SkillGroup[] = [
  'workflow',
  'understand',
  'clarify',
  'resume',
  'verify',
  'writing',
  'principles',
  'help',
  'other',
]

export const SKILL_GROUP_LABELS: Record<SkillGroup, string> = {
  workflow: '工作流',
  understand: '理解代码与解释',
  clarify: '澄清目标与要求',
  resume: '恢复上下文与复盘',
  verify: '验证行为与改动',
  writing: '写作',
  principles: '原则',
  help: '帮助',
  other: '其他',
}

const SKILL_GROUP_MAP: Record<string, SkillGroup> = {
  'poteto-mode': 'workflow',
  'architect': 'workflow',
  'arena': 'workflow',
  'swarm': 'workflow',
  'interrogate': 'workflow',
  'figure-it-out': 'workflow',

  'how': 'understand',
  'why': 'understand',
  'teach': 'understand',
  'bro': 'understand',

  'reframe': 'clarify',
  'sharpen': 'clarify',
  'in-your-own-words': 'clarify',

  'recall': 'resume',
  'ketchup': 'resume',
  'ketchup-video': 'resume',
  'reflect': 'resume',
  'correct': 'resume',
  'automate-me': 'resume',
  'show-me-your-work': 'resume',

  'blast-radius': 'verify',
  'no-prose': 'verify',
  'create-verification-skill': 'verify',
  'maintain-verification-skill': 'verify',
  'create-formal-verification-skill': 'verify',
  'maintain-formal-verification-skill': 'verify',
  'statechart': 'verify',
  'tdd': 'verify',
  'benchmark-checklist': 'verify',
  'no-comments': 'verify',
  'typescript-best-practices': 'verify',

  'technical-writing': 'writing',
  'unslop': 'writing',

  'principle-attack-the-premise': 'principles',
  'principle-boundary-discipline': 'principles',
  'principle-build-the-lever': 'principles',
  'principle-encode-lessons-in-structure': 'principles',
  'principle-exhaust-the-design-space': 'principles',
  'principle-experience-first': 'principles',
  'principle-explain-the-number': 'principles',
  'principle-fix-root-causes': 'principles',
  'principle-foundational-thinking': 'principles',
  'principle-guard-the-context-window': 'principles',
  'principle-laziness-protocol': 'principles',
  'principle-make-operations-idempotent': 'principles',
  'principle-migrate-callers-then-delete-legacy-apis': 'principles',
  'principle-minimize-reader-load': 'principles',
  'principle-model-the-domain': 'principles',
  'principle-never-block-on-the-human': 'principles',
  'principle-outcome-oriented-execution': 'principles',
  'principle-prove-it-works': 'principles',
  'principle-redesign-from-first-principles': 'principles',
  'principle-separate-before-serializing-shared-state': 'principles',
  'principle-sequence-verifiable-units': 'principles',
  'principle-subtract-before-you-add': 'principles',
  'principle-test-behavior-not-implementation': 'principles',
  'principle-type-system-discipline': 'principles',

  'poteto-help': 'help',
  'make-bot-ui': 'other',
}

const SKILL_PURPOSE_MAP: Record<string, string> = {
  'how': '看懂代码结构和运行流程',
  'teach': '讲清改动怎么做、为何这么做',
  'bro': '用大白话重述上一条回复',
  'reframe': '用专业术语重写需求描述',
  'sharpen': '为任务提示补足做法和验收条件',
  'in-your-own-words': '复述目标和待解决的问题',
  'recall': '从近期工作恢复上下文',
  'reflect': '把会话经验落实到技能中',
  'correct': '防止智能体重复犯错',
  'statechart': '把 TLA+ 模型或 Lean 证明画成图',
  'automate-me': '把你的工作习惯写成技能',
  'blast-radius': '找出并验证改动的外部影响',
  'no-prose': '审查并精简智能体指引',
  'ketchup-video': '用短视频回顾本次会话',
  'create-verification-skill': '创建验证应用行为的技能',
  'maintain-verification-skill': '校准应用的验证步骤',
  'create-formal-verification-skill': '为关键代码建立形式化验证',
  'maintain-formal-verification-skill': '随代码变更更新形式化验证',
  'poteto-help': '查看配置方法与技能用法',
}

export function skillGroup(name: string): SkillGroup {
  return SKILL_GROUP_MAP[name] ?? 'other'
}

export function describeSkill(skill: { name: string, description: string }): string {
  return SKILL_PURPOSE_MAP[skill.name] ?? skill.description
}

export function groupSkills<T extends { name: string }>(skills: readonly T[]): Array<{ group: SkillGroup, skills: T[] }> {
  const byGroup = new Map<SkillGroup, T[]>()
  for (const skill of skills) {
    const group = skillGroup(skill.name)
    const bucket = byGroup.get(group)
    if (bucket === undefined)
      byGroup.set(group, [skill])
    else
      bucket.push(skill)
  }
  return SKILL_GROUP_ORDER
    .filter(group => byGroup.has(group))
    .map(group => ({
      group,
      skills: [...byGroup.get(group)!].sort((left, right) => left.name.localeCompare(right.name)),
    }))
}
