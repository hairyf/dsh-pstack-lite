import type { Context } from '@deepseek-ai/cordis'
import { installAgentTools } from './agent-tools'
import { resolvePaths } from './lib/home'
import { PstackLiteInstaller } from './lib/installer'
import { providePstackLiteRemote } from './remote'
import { PACKAGE_NAME } from './shared'

export const name = PACKAGE_NAME

export function apply(ctx: Context): void {
  const installer = new PstackLiteInstaller({
    paths: resolvePaths(),
    log: message => console.warn(`[${PACKAGE_NAME}] ${message}`),
  })
  void installer.start()
  installAgentTools(ctx, installer)
  providePstackLiteRemote(ctx, installer)
}
