import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { PACKAGE_NAME } from '../shared'
import { createPstackLiteApi } from './remote'
import { PstackLiteSettings } from './settings-page'
import { mountStyles } from './styles'

export const inject = ['slots', 'connection']

export function apply(ctx: Context): void {
  ctx.effect(mountStyles)
  const api = createPstackLiteApi(ctx)
  ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
    name: 'plugins.bundle.config',
    key: PACKAGE_NAME,
    inject: () => ({ api }),
  }, PstackLiteSettings))
}
