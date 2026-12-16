import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type { ModelCatalog, ModelCatalogFailure, ModelProviderGroup } from '@deepseek-ai/dsh-api-settings-controller'

async function fallbackCatalog(ctx: Context): Promise<ModelCatalog> {
  const llm = ctx.get('llm')
  const defaultModel = ctx.get('agentDefaultModel')
  if (llm === undefined || defaultModel === undefined)
    throw new Error('模型目录服务不可用')

  const entries = await Promise.all(llm.listProviders().map(async (provider): Promise<{ group?: ModelProviderGroup, failure?: ModelCatalogFailure }> => {
    try {
      const models = await llm.listModels(provider.id)
      const resolved = await Promise.all(models.map(async (model) => {
        const info = await llm.resolveModelInfo(provider.id, model.id)
        const reasoning = info.reasoning === undefined
          ? undefined
          : {
              efforts: info.reasoning.efforts.map(effort => ({
                id: String(effort.id),
                name: effort.name,
                ...(effort.description === undefined ? {} : { description: effort.description }),
              })),
              ...(info.reasoning.defaultEffort === undefined ? {} : { defaultEffort: String(info.reasoning.defaultEffort) }),
            }
        return {
          id: model.id,
          name: model.name,
          ...(model.description === undefined ? {} : { description: model.description }),
          ...(reasoning === undefined ? {} : { reasoning }),
          ...(model.badge === undefined ? {} : { badge: model.badge }),
        }
      }))
      return { group: { id: provider.id, name: provider.name, models: resolved } }
    }
    catch (error) {
      return {
        failure: {
          id: provider.id,
          name: provider.name,
          message: error instanceof Error ? error.message : String(error),
        },
      }
    }
  }))

  const groups = entries.flatMap(entry => entry.group !== undefined && entry.group.models.length > 0 ? [entry.group] : [])
  const failures = entries.flatMap(entry => entry.failure === undefined ? [] : [entry.failure])
  const selection = defaultModel.currentSelection()
  return {
    default: {
      provider: selection.provider,
      model: selection.model,
      ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: String(selection.reasoningEffort) }),
    },
    routableProviders: groups.map(group => group.id),
    groups,
    failures,
  }
}

export async function readModelCatalog(ctx: Context): Promise<ModelCatalog> {
  const controller = ctx.get('modelController') as Context['modelController'] | undefined
  if (controller !== undefined) {
    try {
      return await controller.catalog()
    }
    catch {
      // Fall through to the LLM registry when the settings controller is not usable.
    }
  }
  return fallbackCatalog(ctx)
}
