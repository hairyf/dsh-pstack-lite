import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-commands/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { orderedSkillNames } from '../catalogue'
import { PACKAGE_NAME } from '../shared'
import { routeToSkill } from './commands'
import { PstackLiteConflictPrompt } from './conflict-dialog'
import { dicts, NS } from './locales'
import { createPstackLiteApi } from './remote'
import { PstackLiteSettings } from './settings-page'
import { createSkillAvailability, trackSnapshots } from './state'
import { mountStyles } from './styles'

export const inject = ['slots', 'connection', 'locale', 'commandUi', 'sessions', 'conversation']

export function apply(ctx: Context): void {
  ctx.effect(mountStyles)
  ctx.effect(() => ctx.locale.register(NS, dicts), 'pstack-lite: locale')
  const t = ctx.locale.bind(NS)
  const availability = createSkillAvailability()
  const api = trackSnapshots(createPstackLiteApi(ctx), availability)
  void api.state().catch(() => {})

  ctx.effect(() => {
    const disposers = orderedSkillNames().map(name => ctx.commandUi.register({
      name,
      description: () => t(`skill.${name}`),
      available: () => availability.isAvailable(name),
      ui: {
        kind: 'action',
        run: (session) => {
          void routeToSkill(ctx, session.sessionId, name)
        },
      },
    }))
    return () => {
      for (const dispose of disposers)
        dispose()
    }
  }, 'pstack-lite: commands')

  ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
    name: 'plugins.bundle.config',
    key: PACKAGE_NAME,
    locale: NS,
    inject: () => ({ api }),
  }, PstackLiteSettings))
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay',
    id: 'pstack-lite.conflicts',
    locale: NS,
    inject: () => ({ api }),
  }, PstackLiteConflictPrompt))
}
