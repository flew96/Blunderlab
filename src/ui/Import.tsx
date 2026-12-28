import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Chess } from 'chess.js'
import { ImportError, parseGame, splitPgn } from '../chess/pgn.ts'
import type { Color } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'
import { PAUSE, SITES, SITE_NAMES, fetchByLink, fetchLatest, unknownTo, type GameSummary, type Page, type Site } from '../sources/sites.ts'
import { listProfiles } from '../store/profiles.ts'
import { read, write } from '../store/storage.ts'
import { dayTime, pgnDate, resultLabel } from './format.ts'
import { GameRow } from './GameRow.tsx'
import { Icon } from './Icon.tsx'
import { Segmented } from './Segmented.tsx'
import { useErrorText } from './useErrorText.ts'
import { useReturn } from './useReturn.ts'
import { useWatch } from './useWatch.ts'

interface Props {
  onGame: (pgn: string, side?: Color) => void
  onPosition: (fen: string) => void
  onImage: (image: Blob) => void
  onSetUp: () => void
  /** Что сейчас происходит с картинкой */
  imageStatus: string | null
  imageError: string | null
}

const PASTE_KEY = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'

/** Все способы видны сразу: ник сверху, остальные строками под ним. */
export function Import({ onGame, onPosition, onImage, onSetUp, imageStatus, imageError }: Props) {
  const { t } = useI18n()
  const [site, setSiteState] = useState<Site>(() => (read<string>('source') === 'lichess' ? 'lichess' : 'chesscom'))
  const [pasting, setPasting] = useState(false)
  const dragging = useFileDrag()
  const setSite = (next: Site) => {
    setSiteState(next)
    write('source', next)
  }

  return (
    <section className="import panel" aria-label={t.source.label}>
      <div className="by-nick">
        <Segmented label={t.source.site} value={site} onChange={setSite} options={SITES.map((s) => ({ value: s, label: SITE_NAMES[s] }))} />
        <SiteGames key={site} site={site} onGame={onGame} />
      </div>
      <ul className="ways">
        <li>
          <button className="way" aria-expanded={pasting} onClick={() => setPasting(!pasting)}>
            <Icon name="text" /><span>{t.source.paste}</span><Icon name="chevron" />
          </button>
          {pasting && <PgnText onGame={onGame} onPosition={onPosition} />}
        </li>
        <li>
          <label className={dragging ? 'way over' : 'way'}>
            <Icon name="image" />
            <span>{imageStatus ?? t.source.image}</span>
            <span className="way-hint"><kbd>{PASTE_KEY}</kbd><kbd>V</kbd> {t.source.orDrop}</span>
            <input type="file" accept="image/*" className="visually-hidden" onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) onImage(file)
            }} />
          </label>
          {imageError && <p className="error" role="alert">{imageError}</p>}
        </li>
        <li>
          <button className="way" onClick={onSetUp}><Icon name="board" /><span>{t.source.setUp}</span></button>
        </li>
      </ul>
    </section>
  )
}

/** Над окном держат файл: подсвечиваем строку, которая его примет. */
function useFileDrag(): boolean {
  const [over, setOver] = useState(false)
  useEffect(() => {
    const enter = () => setOver(true)
    const leave = (e: DragEvent) => { if (e.type === 'drop' || !e.relatedTarget) setOver(false) }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', leave)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', leave)
    }
  }, [])
  return over
}

function SiteGames({ site, onGame }: { site: Site; onGame: Props['onGame'] }) {
  const { t } = useI18n()
  const errorText = useErrorText()
  const [user, setUser] = useState(() => listProfiles()[site] ?? read<string>(`user.${site}`) ?? '')
  const [games, setGames] = useState<GameSummary[]>([])
  const [next, setNext] = useState<Page['next']>()
  const [late, setLate] = useState<Page['late']>()
  const [busy, setBusy] = useState(() => user.trim() !== '')
  const [error, setError] = useState<unknown>(null)
  const input = useRef<HTMLInputElement>(null)
  /** Чьи партии в списке */
  const remembered = useRef(user.trim())
  /** Когда последний раз спрашивали новые партии и какой это был запрос по счёту */
  const asked = useRef({ at: 0, turn: 0 })

  const load = async (request: () => Promise<Page>, before: GameSummary[]) => {
    asked.current.turn++
    setBusy(true)
    setError(null)
    try {
      const page = await request()
      setGames([...before, ...page.games])
      setNext(() => page.next)
      setLate(page.late)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  // Кто уже вводил ник, сразу видит свои последние партии.
  useEffect(() => {
    const name = remembered.current
    if (!name) return
    asked.current.at = Date.now()
    let stale = false
    fetchLatest(site, name)
      .then((page) => {
        if (stale) return
        setGames(page.games)
        setNext(() => page.next)
        setLate(page.late)
      })
      .catch((e: unknown) => { if (!stale) setError(e) })
      .finally(() => { if (!stale) setBusy(false) })
    return () => { stale = true }
  }, [site])

  // Ищем новые партии и добавляем их в список. Не вышло — молчим, человек ничего не просил.
  const check = async () => {
    const name = remembered.current
    if (!name || busy || Date.now() - asked.current.at < PAUSE) return
    asked.current.at = Date.now()
    const turn = ++asked.current.turn
    const page = await fetchLatest(site, name).catch(() => null)
    // Пока ждали, список могли открыть заново или продолжить.
    if (!page || turn !== asked.current.turn) return
    const added = page.games.filter(unknownTo(games))
    setError(null)
    setLate(page.late)
    if (added.length < page.games.length) return setGames([...added, ...games])
    // Со старым списком не пересеклось: между ними может быть пропуск, начинаем сначала.
    setGames(page.games)
    setNext(() => page.next)
  }
  useReturn(check)
  useWatch(check, late)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const name = user.trim()
    if (!name) return input.current?.focus()
    if (busy) return
    remembered.current = name
    asked.current.at = Date.now()
    write(`user.${site}`, name)
    setGames([])
    setNext(undefined)
    setLate(undefined)
    void load(() => fetchLatest(site, name), [])
  }

  return (
    <>
      <form className="inline-form" onSubmit={submit}>
        <input ref={input} autoFocus={!user && matchMedia('(hover: hover)').matches} value={user} onChange={(e) => setUser(e.target.value)} placeholder={t.source.username(SITE_NAMES[site])} aria-label={t.source.username(SITE_NAMES[site])}
          autoCapitalize="none" autoComplete="off" spellCheck={false} />
        <button className="button primary" disabled={busy}>{busy && !games.length ? t.source.loading : t.source.show}</button>
      </form>
      {error !== null && <p className="error" role="alert">{errorText(error)}</p>}
      {late !== undefined && <p className="muted" role="status">{t.source.late(dayTime(late, t.locale))}</p>}
      {games.length > 0 && (
        <ul className="game-list">
          {games.map((g) => <GameRow key={g.id} game={g} onClick={() => onGame(g.pgn, g.side)} />)}
          {next && <li><button className="more" disabled={busy} onClick={() => load(next, games)}>{busy ? t.source.loading : t.source.more}</button></li>}
        </ul>
      )}
    </>
  )
}

function PgnText({ onGame, onPosition }: Pick<Props, 'onGame' | 'onPosition'>) {
  const { t } = useI18n()
  const errorText = useErrorText()
  const field = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState('')
  const [several, setSeveral] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const run = async (raw: string) => {
    setError(null)
    setSeveral([])
    const value = raw.trim()
    if (!value) return field.current?.focus()
    // FEN: восемь горизонталей через косую черту, остальное может отсутствовать.
    if (/^([pnbrqk1-8]+\/){7}[pnbrqk1-8]+(\s|$)/i.test(value)) {
      const parts = value.split(/\s+/)
      const fen = [parts[0], parts[1] ?? 'w', parts[2] ?? '-', parts[3] ?? '-', parts[4] ?? '0', parts[5] ?? '1'].join(' ')
      try {
        return onPosition(new Chess(fen).fen())
      } catch {
        return setError(new ImportError('badPgn'))
      }
    }
    setBusy(true)
    try {
      const games = splitPgn((await fetchByLink(value)) ?? value)
      if (games.length > 1) setSeveral(games)
      else {
        parseGame(games[0])
        onGame(games[0])
      }
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  const choose = (pgn: string) => {
    try {
      parseGame(pgn)
      onGame(pgn)
    } catch (e) {
      setError(e)
    }
  }

  const tag = (pgn: string, name: string) => pgn.match(new RegExp(`\\[${name}\\s+"([^"]*)"\\]`))?.[1] ?? '?'

  return (
    <div className="paste">
      <label>
        <span className="visually-hidden">{t.source.paste}</span>
        <textarea ref={field} rows={5} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={t.source.placeholder} spellCheck={false} />
      </label>
      {error !== null && <p className="error" role="alert">{errorText(error)}</p>}
      <div className="row">
        <button className="button primary" disabled={busy} onClick={() => run(text)}>{busy ? t.source.loading : t.source.analyze}</button>
        <label className="button">
          {t.source.openFile}
          <input type="file" accept=".pgn,.txt,application/x-chess-pgn,text/plain" className="visually-hidden" onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            const content = await file.text()
            setText(content.length < 20000 ? content : '')
            await run(content)
          }} />
        </label>
      </div>
      {several.length > 0 && (
        <>
          <p>{t.source.several(several.length)}</p>
          <ul className="game-list">
            {several.slice(0, 500).map((pgn, i) => (
              <li key={i}>
                <button onClick={() => choose(pgn)}>
                  <span className="outcome">{resultLabel(tag(pgn, 'Result'))}</span>
                  <span className="players">
                    <span><i className="swatch w" />{tag(pgn, 'White')}</span>
                    <span><i className="swatch b" />{tag(pgn, 'Black')}</span>
                  </span>
                  <span className="when">{pgnDate(tag(pgn, 'Date'), t.locale)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
