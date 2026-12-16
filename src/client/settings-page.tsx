import type { PluginConfigViewProps } from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type { ReactElement } from 'react'
import type { SkillView, Snapshot } from '../types'
import type { PstackLiteTranslate } from './locales'
import type { PstackLiteApi } from './remote'
import { useEffect, useMemo, useState } from 'react'
import { groupSkills, isKnownSkill } from '../catalogue'
import { SOURCE_NAME, SOURCE_URL } from '../shared'
import { GitHubIcon } from './github-icon'

export interface PstackLiteSettingsProps extends PluginConfigViewProps {
  api: PstackLiteApi
  t: PstackLiteTranslate
}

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

  const groups = useMemo(() => groupSkills(snapshot?.skills ?? []), [snapshot?.skills])

  if (view === 'summary')
    return null

  const source = snapshot?.source
  const installed = source?.installed ?? null
  const latest = source?.latest ?? null
  const outdated = source?.outdated === true
  const sourceError = checkError ?? source?.error ?? null
  const upToDate = installed !== null && latest !== null && installed === latest && sourceError === null && !checking
  const busy = updating || pendingSkill !== null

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
