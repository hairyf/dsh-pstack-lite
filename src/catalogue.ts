export type SkillGroup = 'workflow' | 'understand' | 'clarify' | 'resume' | 'verify' | 'writing' | 'principles' | 'help' | 'other'

export interface LocalizedSkillText {
  readonly zh: string
  readonly en: string
}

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

export const SKILL_GROUP_LABELS: Record<SkillGroup, LocalizedSkillText> = {
  workflow: { zh: '工作流', en: 'Workflow' },
  understand: { zh: '理解代码与解释', en: 'Understand code and explanations' },
  clarify: { zh: '澄清目标与要求', en: 'Clarify goals and requirements' },
  resume: { zh: '恢复上下文与复盘', en: 'Resume and retrospect' },
  verify: { zh: '验证行为与改动', en: 'Verify behavior and changes' },
  writing: { zh: '写作', en: 'Writing' },
  principles: { zh: '原则', en: 'Principles' },
  help: { zh: '帮助', en: 'Help' },
  other: { zh: '其他', en: 'Other' },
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

export const SKILL_DESCRIPTIONS = {
  'poteto-mode': {
    zh: '深度工作流模式，落实原则、子代理与验证',
    en: 'Run the disciplined pstack workflow with principles, delegation, and verification',
  },
  'architect': {
    zh: '先设计类型、接口与模块边界',
    en: 'Design types, signatures, and module boundaries before coding',
  },
  'arena': {
    zh: '并行比较多个候选方案并融合优点',
    en: 'Compare parallel candidates and merge their strongest parts',
  },
  'swarm': {
    zh: '并行分派多名工作者并汇总结果',
    en: 'Fan out workers in parallel and return one combined report',
  },
  'interrogate': {
    zh: '从多个对抗视角审查设计与改动',
    en: 'Challenge a design or diff from adversarial perspectives',
  },
  'figure-it-out': {
    zh: '为复杂任务设计可审查的执行手册',
    en: 'Design an auditable playbook for complex work',
  },

  'how': {
    zh: '看懂代码结构、运行流程与职责归属',
    en: 'Understand code structure, execution flow, and ownership',
  },
  'why': {
    zh: '追溯设计动机、历史与数据依据',
    en: 'Trace design rationale, history, and evidence',
  },
  'teach': {
    zh: '用平实语言讲清一个改动或系统',
    en: 'Explain how and why a change or system works',
  },
  'bro': {
    zh: '用大白话重述上一条回复',
    en: 'Rephrase the last reply in plain language',
  },

  'reframe': {
    zh: '用准确的领域术语重写需求',
    en: 'Rewrite a request with precise domain terminology',
  },
  'sharpen': {
    zh: '为任务补足方法、约束与验收条件',
    en: 'Deepen a task with methods, constraints, and checks',
  },
  'in-your-own-words': {
    zh: '复述目标与问题以确认理解',
    en: 'Restate goals and the problem to confirm understanding',
  },

  'recall': {
    zh: '从近期工作与状态恢复上下文',
    en: 'Reconstruct working context from recent work and state',
  },
  'ketchup': {
    zh: '用简短文字与图示回顾会话进展',
    en: 'Recap session progress with concise text and visuals',
  },
  'ketchup-video': {
    zh: '用带字幕的短视频回顾会话',
    en: 'Recap the session with a short subtitled video',
  },
  'reflect': {
    zh: '把会话经验落实到技能修改',
    en: 'Turn session lessons into concrete skill edits',
  },
  'correct': {
    zh: '防止智能体重复犯错',
    en: 'Prevent recurring agent mistakes with durable checks',
  },
  'automate-me': {
    zh: '把个人工作习惯整理成模式技能',
    en: 'Turn personal working habits into a reusable mode skill',
  },
  'show-me-your-work': {
    zh: '为长时间工作保留可审查的决策记录',
    en: 'Keep a reviewable decision trail for long-running work',
  },

  'blast-radius': {
    zh: '评估改动在其他位置的影响并验证',
    en: 'Find and verify what a change could affect elsewhere',
  },
  'no-prose': {
    zh: '审查并精简面向智能体的说明文字',
    en: 'Audit and prune agent-facing prose',
  },
  'create-verification-skill': {
    zh: '生成按用户路径验证应用的技能',
    en: 'Generate a skill that verifies the app like a user',
  },
  'maintain-verification-skill': {
    zh: '校准应用的验证技能与功能地图',
    en: 'Keep the verification skill and feature map current',
  },
  'create-formal-verification-skill': {
    zh: '为高风险代码建立形式化验证',
    en: 'Set up formal verification for high-risk code',
  },
  'maintain-formal-verification-skill': {
    zh: '随代码变更更新形式化验证',
    en: 'Update formal verification after code changes',
  },
  'statechart': {
    zh: '检查 TLA+ 或 Lean 模型并输出图示',
    en: 'Check TLA+ models or Lean proofs and render diagrams',
  },
  'tdd': {
    zh: '先写失败测试，再做最小实现',
    en: 'Write a failing test first, then make the minimal fix',
  },
  'benchmark-checklist': {
    zh: '汇报性能数字前检查测量是否可靠',
    en: 'Vet performance measurements before trusting or reporting them',
  },
  'no-comments': {
    zh: '清理无价值注释并标出需重构代码',
    en: 'Remove low-value comments and flag code that needs refactoring',
  },
  'typescript-best-practices': {
    zh: '遵循 TypeScript 类型与建模实践',
    en: 'Follow TypeScript typing and modeling best practices',
  },

  'technical-writing': {
    zh: '按技术写作规范组织文档与说明',
    en: 'Write clear technical docs and explanations',
  },
  'unslop': {
    zh: '去除文字中的 AI 腔与冗余',
    en: 'Cut AI tells and filler from writing',
  },

  'principle-attack-the-premise': {
    zh: '反复失败时先检验共同前提',
    en: 'Test the shared premise when repeated fixes keep failing',
  },
  'principle-boundary-discipline': {
    zh: '边界处校验，内部信任类型',
    en: 'Validate at system boundaries and trust types inside',
  },
  'principle-build-the-lever': {
    zh: '先造能完成或验证工作的工具',
    en: 'Build a tool that performs or proves the work',
  },
  'principle-encode-lessons-in-structure': {
    zh: '用结构而不是重复说明固化经验',
    en: 'Encode recurring lessons as structure, not repeated prose',
  },
  'principle-exhaust-the-design-space': {
    zh: '无先例时先做多个原型比较',
    en: 'Compare competing prototypes for novel decisions',
  },
  'principle-experience-first': {
    zh: '在取舍时优先用户体验',
    en: 'Choose user experience over implementation convenience',
  },
  'principle-explain-the-number': {
    zh: '弄清数字的来源与限制再汇报',
    en: 'Explain what a measured number means and what limits it',
  },
  'principle-fix-root-causes': {
    zh: '从首次出错的位置修复根因',
    en: 'Fix the first point where the system went wrong',
  },
  'principle-foundational-thinking': {
    zh: '写逻辑前先定核心类型与数据形状',
    en: 'Define core types and data shapes before writing logic',
  },
  'principle-guard-the-context-window': {
    zh: '上下文膨胀时把细节交给子代理',
    en: 'Route bulky detail to subagents and keep summaries',
  },
  'principle-laziness-protocol': {
    zh: '优先删除与最小改动，避免多余抽象',
    en: 'Prefer deletion and the smallest sufficient change',
  },
  'principle-make-operations-idempotent': {
    zh: '让命令与重试最终收敛到同一状态',
    en: 'Make commands and retries converge to one end state',
  },
  'principle-migrate-callers-then-delete-legacy-apis': {
    zh: '迁移调用方后立即删除旧接口',
    en: 'Migrate callers, then delete legacy APIs in the same wave',
  },
  'principle-minimize-reader-load': {
    zh: '减少层级与隐藏状态，降低阅读负担',
    en: 'Reduce layers and hidden state to lower reader load',
  },
  'principle-model-the-domain': {
    zh: '用显式模型代替重复的条件分支',
    en: 'Model the domain explicitly instead of scattered conditionals',
  },
  'principle-never-block-on-the-human': {
    zh: '可逆工作直接推进，让用户事后纠正',
    en: 'Proceed on reversible work and let the human course-correct',
  },
  'principle-outcome-oriented-execution': {
    zh: '重构与迁移直奔目标架构',
    en: 'Converge migrations on the target architecture',
  },
  'principle-prove-it-works': {
    zh: '用真实产物验证完成度',
    en: 'Verify completion against the real artifact',
  },
  'principle-redesign-from-first-principles': {
    zh: '新需求到来时从根上重做设计',
    en: 'Redesign from first principles when requirements change',
  },
  'principle-separate-before-serializing-shared-state': {
    zh: '先消除共享，再考虑串行化',
    en: 'Eliminate shared state before serializing access',
  },
  'principle-sequence-verifiable-units': {
    zh: '把多步工作拆成可验证的小单元',
    en: 'Break multi-step work into verifiable units',
  },
  'principle-subtract-before-you-add': {
    zh: '先删旧负担，再添加新东西',
    en: 'Remove dead weight before adding something new',
  },
  'principle-test-behavior-not-implementation': {
    zh: '测试可观察行为而非实现细节',
    en: 'Test observable behavior, not implementation details',
  },
  'principle-type-system-discipline': {
    zh: '用类型让非法状态无法表达',
    en: 'Use types to make illegal states unrepresentable',
  },

  'poteto-help': {
    zh: '解答 pstack 配置、命令与技能选择',
    en: 'Answer pstack setup, command, and skill-selection questions',
  },
  'make-bot-ui': {
    zh: '搭建能通过 webhook 唤醒机器人的页面',
    en: 'Build a custom page that wakes a bot through a webhook',
  },
} satisfies Record<string, LocalizedSkillText>

export type KnownSkillName = keyof typeof SKILL_DESCRIPTIONS

export const SKILL_NAMES = Object.keys(SKILL_DESCRIPTIONS) as KnownSkillName[]

export function skillGroup(name: string): SkillGroup {
  return SKILL_GROUP_MAP[name] ?? 'other'
}

export function isKnownSkill(name: string): name is KnownSkillName {
  return Object.hasOwn(SKILL_DESCRIPTIONS, name)
}

export function orderedSkillNames(): KnownSkillName[] {
  const groupIndex = new Map<SkillGroup, number>(SKILL_GROUP_ORDER.map((group, index) => [group, index]))
  return [...SKILL_NAMES].sort((left, right) => {
    const groupDelta = (groupIndex.get(skillGroup(left)) ?? 0) - (groupIndex.get(skillGroup(right)) ?? 0)
    return groupDelta !== 0 ? groupDelta : left.localeCompare(right)
  })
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
