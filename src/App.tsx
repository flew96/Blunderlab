import { use, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Chess } from 'chess.js'
import { openFromAccount, useAccount } from './account/account.ts'
import { parseGame } from './chess/pgn.ts'
import type { Color, OpeningBook } from './chess/types.ts'
import type { Strength } from './engine/analyze.ts'
import { batchState, subscribeBatch } from './engine/batch.ts'
import { useI18n, type Lang } from './i18n/context.ts'
import { finished } from './store/finish.ts'
import { getDrawings, getGame, gameId, saveGame, setDrawings, setLines } from './store/library.ts'
import { listProfiles } from './store/profiles.ts'
import { ALL_GAMES, sideOf } from './store/stats.ts'
import { read, write } from './store/storage.ts'
import { isStale } from './store/sync.ts'
import { EditorView, type EditorInput } from './ui/EditorView.tsx'
import { GameView } from './ui/GameView.tsx'
import { Home } from './ui/Home.tsx'
import { Icon } from './ui/Icon.tsx'
import { OpeningsView } from './ui/OpeningsView.tsx'
import { PlayView } from './ui/PlayView.tsx'
import { PositionView } from './ui/PositionView.tsx'
import { Privacy } from './ui/Privacy.tsx'
import { ProfileView } from './ui/ProfileView.tsx'
import { PuzzlesView } from './ui/PuzzlesView.tsx'
import { Segmented } from './ui/Segmented.tsx'
import { SharedView } from './ui/SharedView.tsx'
import { useErrorText } from './ui/useErrorText.ts'
import { recognizeImage } from './vision/recognize.ts'

const bookPromise = import('./data/openings.json').then((m) => m.default as unknown as OpeningBook)

type Route =
  | { view: 'home' }
  | { view: 'game'; id: string; ply: number }
  | { view: 'position' | 'play'; fen: string; side: Color }
  | { view: 'shared'; data: string }
  | { view: 'editor' }
  | { view: 'account' }
  | { view: 'openings'; path: string[] }
  | { view: 'puzzles'; what?: string }
  | { view: 'profile' }
  | { view: 'privacy' }

function parseRoute(hash: string): Route {
  const [, view, value, extra] = hash.split('/')
  if (view === 'game' && value) return { view, id: value, ply: Number(extra) || 0 }
  if ((view === 'position' || view === 'play') && value) return { view, fen: decodeURIComponent(value), side: extra === 'b' ? 'b' : 'w' }
  if (view === 'openings') return { view, path: hash.split('/').slice(2).filter(Boolean).map(decodeURIComponent) }
  if (view === 'shared' && value) return { view, data: value }
  if (view === 'puzzles') return { view, what: value || undefined }
  if (view === 'editor' || view === 'account' || view === 'profile' || view === 'privacy') return { view }
  return { view: 'home' }
}

const open = (hash: string) => {
  location.hash = hash
}

function onHash(changed: () => void) {
  window.addEventListener('hashchange', changed)
  return () => window.removeEventListener('hashchange', changed)
}

function useRoute(): [string, Route] {
  const hash = useSyncExternalStore(onHash, () => location.hash)
  // Фигурные скобки нужны: в новых браузерах scrollTo возвращает promise, и React принял бы его за функцию очистки.
  useEffect(() => { window.scrollTo(0, 0) }, [hash])
  return [hash, useMemo(() => parseRoute(hash), [hash])]
}

function useTheme(): [string, () => void] {
  const [theme, setTheme] = useState(() => read<string>('theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  return [theme, () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    write('theme', next)
  }]
}

export function App() {
  const { t, lang, setLang } = useI18n()
  const errorText = useErrorText()
  const book = use(bookPromise)
  const account = useAccount()
  const [hash, route] = useRoute()
  const [theme, toggleTheme] = useTheme()
  const [editor, setEditor] = useState<EditorInput>({ key: 0 })
  const [stage, setStage] = useState<'model' | 'image' | null>(null)
  const [imageError, setImageError] = useState<unknown>(null)
  const [version, setVersion] = useState(0)
  // Живут здесь, чтобы после просмотра партии вернуться к тому же списку и тем же цифрам.
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState(ALL_GAMES)
  const batch = useSyncExternalStore(subscribeBatch, batchState)
  const latest = useRef(0)

  const startGame = (pgn: string, side?: Color, strength: Strength = 'normal') => {
    const game = parseGame(pgn)
    const id = gameId(game.pgn)
    const known = getGame(id)
    // Партия уже разобрана на другом устройстве: возьмём разбор из аккаунта.
    const inAccount = strength === 'normal' && isStale(id)
    if ((!known?.review.evals && !inAccount) || (strength === 'deep' && known?.entry.strength !== 'deep')) {
      const { white, black, result, date } = game
      saveGame({ id, savedAt: Date.now(), white, black, result, date, strength, side: side ?? known?.entry.side ?? sideOf(game, Object.values(listProfiles())) }, { pgn: game.pgn, lines: known?.review.lines })
    }
    setVersion((v) => v + 1)
    open(`#/game/${id}`)
  }

  const openEditor = (input: Omit<EditorInput, 'key'>) => {
    setEditor((e) => ({ ...input, key: e.key + 1 }))
    open('#/editor')
  }

  const handleImage = useCallback(async (image: Blob) => {
    const id = ++latest.current
    setImageError(null)
    setStage('image')
    try {
      const recognition = await recognizeImage(image, (s) => id === latest.current && setStage(s))
      if (id !== latest.current) return
      setEditor((e) => ({ recognition, key: e.key + 1 }))
      open('#/editor')
    } catch (e) {
      if (id === latest.current) setImageError(e)
    } finally {
      if (id === latest.current) setStage(null)
    }
  }, [])

  // Скриншот можно вставить или бросить на любой экран.
  useEffect(() => {
    const pick = (items: Iterable<File>) => [...items].find((f) => f.type.startsWith('image/'))
    const onPaste = (e: ClipboardEvent) => {
      const image = pick(e.clipboardData?.files ?? [])
      if (!image) return
      e.preventDefault()
      void handleImage(image)
    }
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault()
    }
    const onDrop = (e: DragEvent) => {
      if (!e.dataTransfer?.files.length) return
      e.preventDefault()
      const image = pick(e.dataTransfer.files)
      if (image) void handleImage(image)
    }
    document.addEventListener('paste', onPaste)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('drop', onDrop)
    return () => {
      document.removeEventListener('paste', onPaste)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [handleImage])

  const imageStatus = stage && (stage === 'model' ? t.source.loadingModel : t.source.recognizing)
  const imageErrorText = imageError === null ? null : errorText(imageError)

  const missing = (text: string) => (
    <main className="missing">
      <p>{text}</p>
      <a className="button primary" href="#/">{t.review.goHome}</a>
    </main>
  )

  const screen = () => {
    switch (route.view) {
      case 'home':
        return (
          <Home book={book} onOpen={open} search={search} onSearch={setSearch} onGame={(pgn, side) => startGame(pgn, side)}
            onPosition={(fen) => open(`#/position/${encodeURIComponent(fen)}/${fen.split(' ')[1]}`)}
            onImage={handleImage} onSetUp={() => openEditor({})} imageStatus={imageStatus} imageError={imageErrorText} />
        )
      case 'game':
        return <SavedGameView key={`${hash} ${version}`} id={route.id} ply={route.ply} book={book} missing={missing}
          onDeeper={(pgn, side) => startGame(pgn, side, 'deep')} />
      case 'shared':
        return <SharedView key={route.data} data={route.data} book={book} missing={missing} />
      case 'position':
      case 'play':
        try {
          new Chess(route.fen)
        } catch {
          return missing(t.position.badFen)
        }
        if (route.view === 'play') return <PlayView key={hash} fen={route.fen} side={route.side} onReview={(pgn, side) => startGame(pgn, side)} />
        return <PositionView key={hash} fen={route.fen} side={route.side} book={book} onEdit={() => openEditor({ fen: route.fen, side: route.side })} />
      case 'account':
      case 'profile':
        return <ProfileView book={book} onOpen={open} signIn={route.view === 'account'} filter={filter} onFilter={setFilter} />
      case 'openings':
        return <OpeningsView key={route.path.join('/')} path={route.path} book={book} />
      case 'puzzles':
        return <PuzzlesView key={route.what} what={route.what} book={book} />
      case 'privacy':
        return <Privacy />
      case 'editor':
        return <EditorView key={editor.key} input={editor} onAnalyze={(fen, side) => open(`#/position/${encodeURIComponent(fen)}/${side}`)} />
    }
  }

  return (
    <>
      <header className="top">
        <a className="logo" href="#/">Blunderlab</a>
        {(route.view === 'game' || route.view === 'shared' || route.view === 'position' || route.view === 'play' || route.view === 'editor') && (
          <a className="button new-review" href="#/" aria-label={t.nav.new}><Icon name="plus" size={18} /><span>{t.nav.new}</span></a>
        )}
        <nav>
          <Segmented<Lang> label={t.nav.language} value={lang} onChange={setLang} options={[{ value: 'ru', label: 'RU', hint: 'Русский' }, { value: 'en', label: 'EN', hint: 'English' }]} />
          <button className="icon-button" onClick={toggleTheme} aria-label={theme === 'dark' ? t.nav.toLight : t.nav.toDark} title={theme === 'dark' ? t.nav.toLight : t.nav.toDark}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
          <a className="nav-link" href="#/puzzles" aria-label={t.puzzles.nav} aria-current={route.view === 'puzzles' ? 'page' : undefined}>
            <Icon name="target" /><span>{t.puzzles.nav}</span>
          </a>
          <a className="nav-link" href="#/openings" aria-label={t.openings.nav} aria-current={route.view === 'openings' ? 'page' : undefined}>
            <Icon name="book" /><span>{t.openings.nav}</span>
          </a>
          <a className="nav-link" href="#/profile" title={account.email} aria-label={t.nav.profile} aria-current={route.view === 'profile' || route.view === 'account' ? 'page' : undefined}>
            <Icon name="user" /><span>{t.nav.profile}</span>
            {batch.status === 'running' && <small className="nav-count" title={t.batch.progress(batch.done, batch.total)}>{batch.done}/{batch.total}</small>}
          </a>
        </nav>
      </header>
      {screen()}
      {route.view === 'home' && (
        <footer className="bottom">{t.footer} <a href="https://github.com/flew96/Blunderlab" target="_blank" rel="noreferrer">{t.sourceCode}</a> <a href="#/privacy">{t.privacy.title}</a><p>prod by <a href="https://flew96.com/" target="_blank" rel="noreferrer">flew96</a></p></footer>
      )}
      {route.view !== 'home' && (imageStatus || imageErrorText) && <div className="toast" role="status">{imageStatus ?? imageErrorText}</div>}
    </>
  )
}

function SavedGameView({ id, ply, book, missing, onDeeper }: {
  id: string
  /** Открыть сразу на этом ходу */
  ply: number
  book: OpeningBook
  missing: (text: string) => ReactNode
  onDeeper: (pgn: string, side?: Color) => void
}) {
  const { t } = useI18n()
  const { status } = useAccount()
  const [saved, setSaved] = useState(() => (isStale(id) ? null : getGame(id)))
  const [searched, setSearched] = useState(false)
  const [drawings] = useState(() => getDrawings(id))
  const game = useMemo(() => (saved ? parseGame(saved.review.pgn) : null), [saved])

  // В браузере разбора нет или он устарел: берём из аккаунта, а без интернета показываем то, что есть.
  const waiting = !saved && !searched && status !== 'loading'
  useEffect(() => {
    if (!waiting) return
    let left = false
    void (status === 'in' ? openFromAccount(id).catch(() => null) : Promise.resolve(null)).then((found) => {
      if (left) return
      setSaved(found ?? getGame(id))
      setSearched(true)
    })
    return () => { left = true }
  }, [id, status, waiting])

  if (!saved || !game) return searched ? missing(status === 'in' ? t.account.gameFailed : t.review.gameNotFound) : <main className="missing"><p className="muted">{t.account.loadingGame}</p></main>
  const { entry, review } = saved
  const side = entry.side ?? sideOf(entry, Object.values(listProfiles()))
  return (
    <GameView game={game} evals={review.evals} book={book} strength={entry.strength} side={side} start={ply} onCancel={() => open('#/')}
      onDone={(evals, report) => saveGame(finished({ ...entry, savedAt: Date.now() }, game, evals, report), { pgn: review.pgn, evals, lines: getGame(id)?.review.lines })}
      lines={review.lines} onLines={(lines) => setLines(id, lines)}
      drawings={drawings} onDrawings={(all) => setDrawings(id, all)}
      onDeeper={() => onDeeper(review.pgn, entry.side)} />
  )
}
