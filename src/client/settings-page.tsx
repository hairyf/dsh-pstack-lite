import type { PluginConfigViewProps } from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type { ReactElement } from 'react'
import type { SkillView, Snapshot } from '../types'
import type { PstackLiteApi } from './remote'
import { useEffect, useMemo, useState } from 'react'
import { describeSkill, groupSkills, SKILL_GROUP_LABELS } from '../catalogue'
import { SOURCE_NAME, SOURCE_URL } from '../shared'
import { GitHubIcon } from './github-icon'

export interface PstackLiteSettingsProps extends PluginConfigViewProps {
  api: PstackLiteApi
}

function shortHash(hash: string): string {
  return hash.slice(0, 7)
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function PstackLiteSettings({ view, api }: PstackLiteSettingsProps): ReactElement | null {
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
        {installed === null ? '安装中…' : '更新中…'}
      </button>
    )
  }
  else if (!checking) {
    if (snapshot === null) {
      action = <button type="button" className="psl-button psl-button-outline" onClick={() => void refresh()}>重试</button>
    }
    else if (installed === null) {
      action = <button type="button" className="psl-button psl-button-primary" onClick={() => void update()}>{sourceError === null ? '安装' : '重试'}</button>
    }
    else if (outdated) {
      action = <button type="button" className="psl-button psl-button-primary" onClick={() => void update()}>更新</button>
    }
    else if (sourceError !== null) {
      action = <button type="button" className="psl-button psl-button-outline" onClick={() => void refresh()}>重试</button>
    }
  }

  return (
    <section className="psl-root" aria-label="PStack Lite 设置">
      <ul className="psl-list">
        <li className="psl-row">
          <a
            className="psl-sourceLink"
            href={SOURCE_URL}
            target="_blank"
            rel="noreferrer"
            aria-label={`在 GitHub 打开 ${SOURCE_NAME}`}
            title={SOURCE_URL}
          >
            <GitHubIcon />
          </a>
          <span className="psl-rowText">
            <span className="psl-rowName">{SOURCE_NAME}</span>
            <span className="psl-sourceMeta">
              {installed !== null && <code className="psl-hash" title={installed}>{shortHash(installed)}</code>}
              {installed !== null && (checking || upToDate) && <span className="psl-dot" aria-hidden="true">·</span>}
              {checking && <span className="psl-tip">检查中…</span>}
              {upToDate && <span className="psl-tip">已是最新</span>}
              {!checking && outdated && installed !== null && latest !== null && (
                <>
                  <span className="psl-arrow" aria-hidden="true">→</span>
                  <code className="psl-hash" title={latest}>{shortHash(latest)}</code>
                </>
              )}
              {!checking && installed === null && snapshot !== null && <span className="psl-tip">未安装</span>}
            </span>
          </span>
          {action}
        </li>
      </ul>

      {sourceError !== null && <p className="psl-error" role="alert">{sourceError}</p>}
      {actionError !== null && <p className="psl-error" role="alert">{actionError}</p>}
      {snapshot !== null && snapshot.conflicts.length > 0 && (
        <p className="psl-note">
          同名技能已存在，本插件未接管：
          {snapshot.conflicts.join('、')}
        </p>
      )}

      {groups.map(({ group, skills }) => (
        <section className="psl-section" key={group}>
          <h4 className="psl-sectionTitle">{SKILL_GROUP_LABELS[group]}</h4>
          <ul className="psl-list">
            {skills.map(skill => (
              <li className="psl-row" key={skill.name}>
                <span className="psl-rowText">
                  <span className="psl-rowName">{skill.name}</span>
                  <span className="psl-rowMeta" title={skill.description}>{describeSkill(skill)}</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={skill.enabled}
                  aria-label={`加载 ${skill.name}`}
                  className="psl-switch"
                  disabled={busy}
                  onClick={() => void toggleSkill(skill, !skill.enabled)}
                >
                  <span className="psl-switch-thumb" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  )
}
