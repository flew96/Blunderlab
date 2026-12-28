import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { useI18n } from '../i18n/context.ts'
import { getHistory, historyVersion, subscribeHistory } from '../sources/history.ts'
import { SITES, SITE_NAMES, fetchPlayer, type Player, type Site } from '../sources/sites.ts'
import { listProfiles, setProfile, subscribeProfiles } from '../store/profiles.ts'
import { read } from '../store/storage.ts'
import { useErrorText } from './useErrorText.ts'

/** Привязка ников. Владельца не проверяем: по нику видны только открытые партии. */
export function ProfileLinks() {
  const profiles = useSyncExternalStore(subscribeProfiles, listProfiles)
  return (
    <ul className="profiles">
      {SITES.map((site) => <ProfileRow key={site} site={site} name={profiles[site]} />)}
    </ul>
  )
}

function ProfileRow({ site, name }: { site: Site; name?: string }) {
  const { t } = useI18n()
  const errorText = useErrorText()
  const [text, setText] = useState(() => read<string>(`user.${site}`) ?? '')
  const [player, setPlayer] = useState<Player | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const input = useRef<HTMLInputElement>(null)
  const known = player?.name === name
  // После новой партии рейтинг другой: берём оттуда же, откуда статистика рядом.
  useSyncExternalStore(subscribeHistory, historyVersion)
  const ratings = (name && getHistory(site, name).ratings) || (known && player?.ratings) || []

  // Рейтинги только для справки: если сайт не ответил, показываем один ник.
  useEffect(() => {
    if (!name || known) return
    let left = false
    fetchPlayer(site, name).then((found) => { if (!left) setPlayer({ ...found, name }) }, () => {})
    return () => { left = true }
  }, [site, name, known])

  if (name) {
    return (
      <li className="profile">
        <span className="muted">{SITE_NAMES[site]}</span>
        <strong>{name}</strong>
        <button className="link" onClick={() => setProfile(site, null)} aria-label={`${t.profiles.unlink} ${name}, ${SITE_NAMES[site]}`}>{t.profiles.unlink}</button>
        {ratings.length > 0 && (
          <p className="profile-ratings">{ratings.map((r) => <span key={r.speed}>{t.speed[r.speed]} <b>{r.rating}</b></span>)}</p>
        )}
      </li>
    )
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return input.current?.focus()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const found = await fetchPlayer(site, text)
      setPlayer(found)
      setProfile(site, found.name)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <li>
      <form className="profile-form" onSubmit={submit}>
        <label>
          <span>{t.source.username(SITE_NAMES[site])}</span>
          <input ref={input} value={text} onChange={(e) => setText(e.target.value)} autoCapitalize="none" autoComplete="off" spellCheck={false} />
        </label>
        <button className="button" disabled={busy} aria-label={`${t.profiles.link}: ${SITE_NAMES[site]}`}>{busy ? t.profiles.checking : t.profiles.link}</button>
      </form>
      {error !== null && <p className="error" role="alert">{errorText(error)}</p>}
    </li>
  )
}
