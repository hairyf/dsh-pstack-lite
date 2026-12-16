import type { KnownSkillName, SkillGroup } from '../catalogue'
import type { RoleName } from '../roles'
import { SKILL_DESCRIPTIONS, SKILL_GROUP_LABELS, SKILL_GROUP_ORDER } from '../catalogue'
import { ROLE_NAMES } from '../roles'

export const NS = 'pstackLite' as const

const uiZh = {
  'settings.label': 'PStack Lite 设置',
  'source.open': '在 GitHub 打开 {source}',
  'status.checking': '检查中…',
  'status.upToDate': '已是最新',
  'status.notInstalled': '未安装',
  'action.install': '安装',
  'action.installing': '安装中…',
  'action.update': '更新',
  'action.updating': '更新中…',
  'action.retry': '重试',
  'action.replaceLocal': '替换本地',
  'action.replacing': '替换中…',
  'conflict.label': '本地冲突',
  'switch.load': '加载 {skill}',
  'dialog.title': '本地技能冲突',
  'dialog.description': '检测到本地已安装的 pstack 技能与 dsh-pstack-lite 冲突。',
  'dialog.question': '是否替换本地？删除本地并改由 DSH Pstack 插件管理。',
  'dialog.close': '关闭',
  'dialog.conflictsLabel': '冲突技能',
  'tools.title': '子代理',
  'tools.rolesHint': '角色只配置模型，不是 DSH 预设；未设置时跟随统一模型默认。',
  'tools.defaultModel': '统一模型默认：{model}',
  'tools.allowAllProviders': '允许模型访问所有可用提供商',
  'tools.allowAllProvidersHelp': '关闭时只能使用角色已配置的模型；打开后模型可以访问全部可用提供商、模型和推理强度。',
  'action.followDefault': '跟随默认',
} as const

type UiKey = keyof typeof uiZh

const uiEn: Record<UiKey, string> = {
  'settings.label': 'PStack Lite settings',
  'source.open': 'Open {source} on GitHub',
  'status.checking': 'Checking…',
  'status.upToDate': 'Up to date',
  'status.notInstalled': 'Not installed',
  'action.install': 'Install',
  'action.installing': 'Installing…',
  'action.update': 'Update',
  'action.updating': 'Updating…',
  'action.retry': 'Retry',
  'action.replaceLocal': 'Replace local',
  'action.replacing': 'Replacing…',
  'conflict.label': 'Local conflict',
  'switch.load': 'Load {skill}',
  'dialog.title': 'Local skill conflict',
  'dialog.description': 'Locally installed pstack skills conflict with dsh-pstack-lite.',
  'dialog.question': 'Replace local copies? Delete them and let the DSH Pstack plugin manage these skills.',
  'dialog.close': 'Close',
  'dialog.conflictsLabel': 'Conflicting skills',
  'tools.title': 'Subagent',
  'tools.rolesHint': 'Roles only configure a model, not a DSH preset. Unset roles follow the unified-model default.',
  'tools.defaultModel': 'Unified-model default: {model}',
  'tools.allowAllProviders': 'Allow the model to access all available providers',
  'tools.allowAllProvidersHelp': 'When off, only role-configured models are available; when on, all providers, models, and reasoning efforts are accessible.',
  'action.followDefault': 'Use default',
}

export type SkillLocaleKey = `skill.${KnownSkillName}`
export type GroupLocaleKey = `group.${SkillGroup}`
export type RoleLocaleKey = `role.${RoleName}`
export type RoleLabelLocaleKey = `roleLabel.${RoleName}`
export type PstackLiteKey = UiKey | SkillLocaleKey | GroupLocaleKey | RoleLocaleKey | RoleLabelLocaleKey
export type PstackLiteTranslate = (key: PstackLiteKey, params?: Record<string, string | number>) => string

const ROLE_LABELS = {
  'general': 'General',
  'poteto-agent': 'Poteto Agent',
  'comment-sicko': 'Comment Sicko',
  'readonly': 'Readonly',
} satisfies Record<RoleName, string>

function buildDicts(language: 'zh' | 'en'): Record<PstackLiteKey, string> {
  const skills = Object.fromEntries(
    Object.entries(SKILL_DESCRIPTIONS).map(([name, text]) => [`skill.${name}`, text[language]]),
  ) as Record<SkillLocaleKey, string>
  const groups = Object.fromEntries(
    SKILL_GROUP_ORDER.map(group => [`group.${group}`, SKILL_GROUP_LABELS[group][language]]),
  ) as Record<GroupLocaleKey, string>
  const roleDescriptions = {
    'general': language === 'zh'
      ? '通用委派使用；默认跟随统一模型，推荐综合能力强的模型。'
      : 'Used for general delegation; follows the unified model by default. A strong all-round model is recommended.',
    'poteto-agent': language === 'zh'
      ? 'poteto-mode 实现委派使用的模型角色；推荐代码能力强的模型。'
      : 'Model role for poteto-mode implementation delegates; a strong coding model is recommended.',
    'comment-sicko': language === 'zh'
      ? '注释审查委派使用的模型角色；推荐审查分析能力强的模型。'
      : 'Model role for comment review delegates; a strong review and analysis model is recommended.',
    'readonly': language === 'zh'
      ? '只读研究委派使用的模型角色；推荐长上下文、成本低的模型。'
      : 'Model role for read-only research delegates; a long-context, low-cost model is recommended.',
  } satisfies Record<RoleName, string>
  return {
    ...(language === 'zh' ? uiZh : uiEn),
    ...groups,
    ...Object.fromEntries(ROLE_NAMES.map(role => [`role.${role}`, roleDescriptions[role]])),
    ...Object.fromEntries(ROLE_NAMES.map(role => [`roleLabel.${role}`, ROLE_LABELS[role]])),
    ...skills,
  } as Record<PstackLiteKey, string>
}

export const dicts = {
  zh: buildDicts('zh'),
  en: buildDicts('en'),
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    pstackLite: PstackLiteKey
  }
}
