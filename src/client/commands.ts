import type { Context } from '@deepseek-ai/cordis'
import type { KnownSkillName } from '../catalogue'

export async function routeToSkill(
  ctx: Context,
  sessionId: Parameters<Context['sessions']['scope']>[0],
  name: KnownSkillName,
): Promise<void> {
  const scope = ctx.sessions.scope(sessionId)
  if (scope === undefined)
    return
  const conversation = scope.get('conversation')
  if (conversation === undefined)
    return
  try {
    await conversation.send(`/${name}`)
  }
  catch (error) {
    conversation.input.for(scope).notify('error', error instanceof Error ? error.message : String(error))
  }
}
