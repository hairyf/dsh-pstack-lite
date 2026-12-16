import type { Snapshot } from '../types'
import type { PstackLiteApi } from './remote'

export interface SkillAvailability {
  isAvailable: (name: string) => boolean
  update: (snapshot: Snapshot) => void
}

export function createSkillAvailability(): SkillAvailability {
  let available = new Set<string>()
  return {
    isAvailable: name => available.has(name),
    update(snapshot) {
      available = new Set(snapshot.skills.filter(skill => skill.enabled || skill.conflict).map(skill => skill.name))
    },
  }
}

export function trackSnapshots(api: PstackLiteApi, availability: SkillAvailability): PstackLiteApi {
  const wrap = (call: () => Promise<Snapshot>): Promise<Snapshot> => call().then((snapshot) => {
    availability.update(snapshot)
    return snapshot
  })
  return {
    status: () => wrap(() => api.status()),
    state: () => wrap(() => api.state()),
    update: () => wrap(() => api.update()),
    setEnabled: (name, enabled) => wrap(() => api.setEnabled(name, enabled)),
    replaceLocal: name => wrap(() => api.replaceLocal(name)),
    replaceAllLocal: () => wrap(() => api.replaceAllLocal()),
    keepLocal: () => wrap(() => api.keepLocal()),
    setRoleModel: (role, model) => wrap(() => api.setRoleModel(role, model)),
    setAllowAllProviders: enabled => wrap(() => api.setAllowAllProviders(enabled)),
    modelCatalog: () => api.modelCatalog(),
  }
}
