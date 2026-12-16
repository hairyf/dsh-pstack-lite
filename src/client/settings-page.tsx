import type { ModelCatalog } from '@deepseek-ai/dsh-api-settings-controller'
import type { PluginConfigViewProps } from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type { ModelMetadataTable, ModelSelectionValue } from 'dsh-unified-model'
import type { ReactElement } from 'react'
import type { RoleName } from '../roles'
import type { SkillView, Snapshot } from '../types'
import type { PstackLiteTranslate } from './locales'
import type { PstackLiteApi } from './remote'
import { ModelSelect } from 'dsh-unified-model'
import { useEffect, useMemo, useState } from 'react'
import { groupSkills, isKnownSkill } from '../catalogue'
import { ROLE_NAMES } from '../roles'
import { SOURCE_NAME, SOURCE_URL } from '../shared'
import { GitHubIcon } from './github-icon'

export interface PstackLiteSettingsProps extends PluginConfigViewProps {
  api: PstackLiteApi
  t: PstackLiteTranslate
}

const EMPTY_CATALOG: ModelCatalog = {
  default: { provider: '', model: '' },
  routableProviders: [],
  groups: [],
  failures: [],
}

const EMPTY_METADATA: ModelMetadataTable = {}

function shortHash(hash: string): string {
  return hash.slice(0, 7)
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function skillDescription(skill: SkillView, t: PstackLiteTranslate): string {
  return isKnownSkill(skill.name) ? t(`skill.${skill.name}`) : skill.description
}

export function PstackLiteSettings({ view, api, t }: PstackLiteSettingsProps): ReactElement | null {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [checking, setChecking] = useState(true)
  const [checkError, setCheckError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [updating, setUpdating] = useState(false)
  const [pendingSkill, setPendingSkill] = useState<string | null>(null)
  const [savingRole, setSavingRole] = useState<RoleName | null>(null)
  const [savingProviders, setSavingProviders] = useState(false)
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null)
  const [catalogError, setCatalogError] = useState<string | null>(null)

  const refresh = async (): Promise<void> => {
    setChecking(true)
    setCheckError(null)
    try {
      const next = await api.status()
      setSnapshot(next)
      setCheckError(null)
    }
    catch (error) {
      setCheckError(errorText(error))
    }
    finally {
      setChecking(false)
    }
  }

  useEffect(() => {
    let alive = true
    api.status().then(
      (next) => {
        if (!alive)
          return
        setSnapshot(next)
        setCheckError(null)
      },
      (error: unknown) => {
        if (alive)
          setCheckError(errorText(error))
      },
    ).finally(() => {
      if (alive)
        setChecking(false)
    })
    api.modelCatalog().then(
      (next) => {
        if (!alive)
          return
        setCatalog(next)
        setCatalogError(null)
      },
      (error: unknown) => {
        if (alive)
          setCatalogError(errorText(error))
      },
    )
    return () => {
      alive = false
    }
  }, [api])

  const update = async (): Promise<void> => {
    setUpdating(true)
    setActionError(null)
    try {
      const next = await api.update()
      setSnapshot(next)
      setCheckError(null)
    }
    catch (error) {
      setActionError(errorText(error))
    }
    finally {
      setUpdating(false)
    }
  }

  const toggleSkill = async (skill: SkillView, enabled: boolean): Promise<void> => {
    setPendingSkill(skill.name)
    setActionError(null)
    setSnapshot(previous => previous === null
      ? previous
      : {
          ...previous,
          skills: previous.skills.map(item => item.name === skill.name ? { ...item, enabled } : item),
        })
    try {
      setSnapshot(await api.setEnabled(skill.name, enabled))
    }
    catch (error) {
      setSnapshot(previous => previous === null
        ? previous
        : {
            ...previous,
            skills: previous.skills.map(item => item.name === skill.name ? { ...item, enabled: !enabled } : item),
          })
      setActionError(errorText(error))
    }
    finally {
      setPendingSkill(null)
    }
  }

  const replaceLocal = async (skill: SkillView): Promise<void> => {
    setPendingSkill(skill.name)
    setActionError(null)
    try {
      setSnapshot(await api.replaceLocal(skill.name))
    }
    catch (error) {
      setActionError(errorText(error))
    }
    finally {
      setPendingSkill(null)
    }
  }

  const saveRoleModel = async (role: RoleName, selection: ModelSelectionValue | null): Promise<boolean> => {
    setSavingRole(role)
    setActionError(null)
    try {
      const next = selection === null
        ? null
        : {
            provider: selection.provider,
            model: selection.model,
            ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: selection.reasoningEffort }),
          }
      setSnapshot(await api.setRoleModel(role, next))
      return true
    }
    catch (error) {
      setActionError(errorText(error))
      return false
    }
    finally {
      setSavingRole(null)
    }
  }

  const toggleAllowAllProviders = async (enabled: boolean): Promise<void> => {
    setSavingProviders(true)
    setActionError(null)
    setSnapshot(previous => previous === null ? previous : { ...previous, allowAllProviders: enabled })
    try {
      setSnapshot(await api.setAllowAllProviders(enabled))
    }
    catch (error) {
      setSnapshot(previous => previous === null ? previous : { ...previous, allowAllProviders: !enabled })
      setActionError(errorText(error))
    }
    finally {
      setSavingProviders(false)
    }
  }

  const groups = useMemo(() => groupSkills(snapshot?.skills ?? []), [snapshot?.skills])

  if (view === 'summary')
    return null

  const source = snapshot?.source
  const installed = source?.installed ?? null
  const latest = source?.latest ?? null
  const outdated = source?.outdated === true
  const sourceError = checkError ?? source?.error ?? null
  const upToDate = installed !== null && latest !== null && installed === latest && sourceError === null && !checking
  const busy = updating || pendingSkill !== null || savingRole !== null || savingProviders
  const defaultModel = catalog !== null && catalog.default.provider !== '' && catalog.default.model !== ''
    ? `${catalog.default.provider} / ${catalog.default.model}${catalog.default.reasoningEffort === undefined ? '' : ` · ${catalog.default.reasoningEffort}`}`
    : null

  let action: ReactElement | null = null
  if (updating) {
    action = (
      <button type="button" className="psl-button psl-button-primary" disabled>
        {installed === null ? t('action.installing') : t('action.updating')}
      </button>
    )
  }
  else if (!checking) {
    if (snapshot === null) {
      action = <button type="button" className="psl-button psl-button-outline" onClick={() => void refresh()}>{t('action.retry')}</button>
    }
    else if (installed === null) {
      action = <button type="button" className="psl-button psl-button-primary" onClick={() => void update()}>{sourceError === null ? t('action.install') : t('action.retry')}</button>
    }
    else if (outdated) {
      action = <button type="button" className="psl-button psl-button-primary" onClick={() => void update()}>{t('action.update')}</button>
    }
    else if (sourceError !== null) {
      action = <button type="button" className="psl-button psl-button-outline" onClick={() => void refresh()}>{t('action.retry')}</button>
    }
  }

  return (
    <section className="psl-root" aria-label={t('settings.label')}>
      <ul className="psl-list">
        <li className="psl-row">
          <a
            className="psl-sourceLink"
            href={SOURCE_URL}
            target="_blank"
            rel="noreferrer"
            aria-label={t('source.open', { source: SOURCE_NAME })}
            title={SOURCE_URL}
          >
            <GitHubIcon />
          </a>
          <span className="psl-rowText">
            <span className="psl-rowName">{SOURCE_NAME}</span>
            <span className="psl-sourceMeta">
              {installed !== null && <code className="psl-hash" title={installed}>{shortHash(installed)}</code>}
              {installed !== null && (checking || upToDate) && <span className="psl-dot" aria-hidden="true">·</span>}
              {checking && <span className="psl-tip">{t('status.checking')}</span>}
              {upToDate && <span className="psl-tip">{t('status.upToDate')}</span>}
              {!checking && outdated && installed !== null && latest !== null && (
                <>
                  <span className="psl-arrow" aria-hidden="true">→</span>
                  <code className="psl-hash" title={latest}>{shortHash(latest)}</code>
                </>
              )}
              {!checking && installed === null && snapshot !== null && <span className="psl-tip">{t('status.notInstalled')}</span>}
            </span>
          </span>
          {action}
        </li>
      </ul>

      {sourceError !== null && <p className="psl-error" role="alert">{sourceError}</p>}
      {actionError !== null && <p className="psl-error" role="alert">{actionError}</p>}

      {snapshot !== null && (
        <section className="psl-section">
          <h4 className="psl-sectionTitle">{t('tools.title')}</h4>
          <p className="psl-note">{t('tools.rolesHint')}</p>
          {defaultModel !== null && <p className="psl-note">{t('tools.defaultModel', { model: defaultModel })}</p>}
          {catalogError !== null && <p className="psl-error" role="alert">{catalogError}</p>}
          <ul className="psl-list">
            {ROLE_NAMES.map((role) => {
              const model = snapshot.roles.find(item => item.name === role)?.model ?? null
              const description = t(`role.${role}`)
              return (
                <li className="psl-row psl-roleRow" key={role}>
                  <span className="psl-rowText">
                    <span className="psl-rowName" title={role}>{t(`roleLabel.${role}`)}</span>
                    <span className="psl-rowMeta" title={description}>{description}</span>
                  </span>
                  <span className="psl-roleControl">
                    {model !== null && (
                      <button
                        type="button"
                        className="psl-button psl-button-outline"
                        disabled={busy}
                        onClick={() => void saveRoleModel(role, null)}
                      >
                        {t('action.followDefault')}
                      </button>
                    )}
                    <ModelSelect
                      variant="outline"
                      catalog={catalog ?? EMPTY_CATALOG}
                      metadata={EMPTY_METADATA}
                      value={model}
                      loading={catalog === null && catalogError === null}
                      disabled={busy || catalog === null}
                      reasoningSlider={false}
                      onChange={selection => saveRoleModel(role, selection)}
                    />
                  </span>
                </li>
              )
            })}
            <li className="psl-row">
              <span className="psl-rowText">
                <span className="psl-rowName">{t('tools.allowAllProviders')}</span>
                <span className="psl-rowMeta" title={t('tools.allowAllProvidersHelp')}>{t('tools.allowAllProvidersHelp')}</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={snapshot.allowAllProviders}
                aria-label={t('tools.allowAllProviders')}
                className="psl-switch"
                disabled={busy}
                onClick={() => void toggleAllowAllProviders(!snapshot.allowAllProviders)}
              >
                <span className="psl-switch-thumb" />
              </button>
            </li>
          </ul>
        </section>
      )}

      {groups.map(({ group, skills }) => (
        <section className="psl-section" key={group}>
          <h4 className="psl-sectionTitle">{t(`group.${group}`)}</h4>
          <ul className="psl-list">
            {skills.map((skill) => {
              const description = skillDescription(skill, t)
              return (
                <li className="psl-row" key={skill.name}>
                  <span className="psl-rowText">
                    <span className="psl-rowName">{skill.name}</span>
                    <span className="psl-rowMeta" title={description}>{description}</span>
                  </span>
                  {skill.conflict
                    ? (
                        <span className="psl-actions">
                          <span className="psl-conflict">{t('conflict.label')}</span>
                          <button
                            type="button"
                            className="psl-button psl-button-outline"
                            disabled={busy}
                            onClick={() => void replaceLocal(skill)}
                          >
                            {pendingSkill === skill.name ? t('action.replacing') : t('action.replaceLocal')}
                          </button>
                        </span>
                      )
                    : (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={skill.enabled}
                          aria-label={t('switch.load', { skill: skill.name })}
                          className="psl-switch"
                          disabled={busy}
                          onClick={() => void toggleSkill(skill, !skill.enabled)}
                        >
                          <span className="psl-switch-thumb" />
                        </button>
                      )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </section>
  )
}
