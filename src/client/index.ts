import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-input-trigger/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { PACKAGE_NAME } from '../shared'
import { PstackLiteConflictPrompt } from './conflict-dialog'
import { dicts, NS } from './locales'
import { createPstackLiteApi } from './remote'
import { PstackLiteSettings } from './settings-page'
import { createSkillAvailability, trackSnapshots } from './state'
import { mountStyles } from './styles'
import { createPstackTriggerSource } from './trigger-source'

export const inject = ['slots', 'connection', 'locale', 'inputTriggers']

export function apply(ctx: Context): void {
  ctx.effect(mountStyles)
  ctx.effect(() => ctx.locale.register(NS, dicts), 'pstack-lite: locale')
  const t = ctx.locale.bind(NS)
  const availability = createSkillAvailability()
  const api = trackSnapshots(createPstackLiteApi(ctx), availability)
  const ready = api.state().then(() => undefined, () => undefined)
  const source = createPstackTriggerSource(t, availability, ready)
  ctx.effect(() => ctx.inputTriggers.registerSource(source), 'pstack-lite: slash source')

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
