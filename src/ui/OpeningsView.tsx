import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Chess } from 'chess.js'
import { commonMoves, dueOf, isDue, linesOf, ownerOf, variationOf, type Marks, type Repertoire, type TrainingLine } from '../chess/training.ts'
import type { Color, OpeningBook, OpeningTree } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'
import { storedGames } from '../sources/history.ts'
import { listProfiles, subscribeProfiles } from '../store/profiles.ts'
import type { SiteGame } from '../store/siteGames.ts'
import { resultsOf } from '../store/stats.ts'
import { listMarks, subscribeMarks } from '../store/training.ts'
import { Board } from './Board.tsx'
import { Drill } from './Drill.tsx'
import { useDrawings } from './drawing.ts'
import { ALL_LINES, openingUrl } from './format.ts'
import { MiniBoard } from './MiniBoard.tsx'
import { Segmented } from './Segmented.tsx'

const REVIEW = 'review'
const PAGE = 24
const OWN = 6
const SIDES = ['w', 'b'] as const

let loaded: Repertoire | undefined

/** Варианты весят немало, поэтому загружаются только здесь. null — загрузить не вышло. */
function useRepertoire(): Repertoire | null | undefined {
  const [all, setAll] = useState<Repertoire | null | undefined>(loaded)
  useEffect(() => {
    if (loaded) return
    let left = false
    import('../data/lines.json').then((m) => {
      loaded = m.default as unknown as Repertoire
      if (!left) setAll(loaded)
    }, () => { if (!left) setAll(null) })
    return () => { left = true }
  }, [])
  return all
}

const fenAfter = (moves: string[]) => {
  const chess = new Chess()
  for (const san of moves) chess.move(san)
  return chess.fen()
}

/** path: дебют, сторона и вариант из адреса. Без дебюта показываем список. */
export function OpeningsView({ path: [family, side, variation], book }: { path: string[]; book: OpeningBook }) {
  const { t } = useI18n()
  const all = useRepertoire()
  const message = (text: string, action?: ReactNode) => <main className="missing"><p>{text}</p>{action}</main>

  if (all === null) return message(t.openings.failed, <button className="button primary" onClick={() => location.reload()}>{t.review.retry}</button>)
  if (!all) return <main className="missing"><p className="muted" role="status">{t.openings.loading}</p></main>
  if (!family) return <List all={all} />
  if (family === REVIEW) return <Review all={all} book={book} />

  const tree = Object.hasOwn(all, family) ? all[family] : undefined
  const color = side === 'w' || side === 'b' ? side : tree && ownerOf(family, tree)
  const lines = tree && color && linesOf(tree, color, variation === ALL_LINES ? undefined : variation)
  if (!lines || (variation && !lines.length)) return message(t.openings.unknown, <a className="button primary" href="#/openings">{t.openings.all}</a>)
  if (variation) return <Drill lines={lines} all={all} book={book} back={openingUrl(family, color)} backLabel={t.openings.back} />
  return <Opening name={family} tree={tree} side={color} lines={lines} />
}

/** Всё, что пора повторить, из любых дебютов. */
function Review({ all, book }: { all: Repertoire; book: OpeningBook }) {
  const { t } = useI18n()
  const [lines] = useState(() => dueOf(everyLine(all), listMarks(), Date.now()))
  return <Drill lines={lines} all={all} book={book} back="#/openings" backLabel={t.openings.backToAll} />
}

const everyLine = (all: Repertoire) => Object.values(all).flatMap((tree) => SIDES.flatMap((side) => linesOf(tree, side)))
const learnedOf = (lines: TrainingLine[], marks: Marks) => lines.filter((l) => marks[l.id]?.level).length

/** «Сицилианская защита: вариант Найдорфа» → «Вариант Найдорфа» */
function shortName(name: string): string {
  const detail = name.split(': ').slice(1).join(': ')
  return detail ? detail[0].toUpperCase() + detail.slice(1) : name
}

/** Без регистра и значков над буквами: «Рети» находит Réti, «Грюнфельд» и «е» вместо «ё» тоже работают. */
const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

interface Entry {
  family: string
  side: Color
  variation?: string
}

// ---------- список

function List({ all }: { all: Repertoire }) {
  const { t } = useI18n()
  const marks = useSyncExternalStore(subscribeMarks, listMarks)
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [now] = useState(Date.now)
  const due = useMemo(() => dueOf(everyLine(all), marks, now).length, [all, marks, now])

  /** Сначала дебюты, у которых совпало само название, за ними отдельные варианты. */
  const index = useMemo(() => {
    const titleOf = (family: string) => fold(`${t.opening(family)} ${family}`)
    const families = Object.entries(all).map(([family, tree]) => ({ entry: { family, side: ownerOf(family, tree) } as Entry, text: titleOf(family) }))
    const variations = Object.entries(all).flatMap(([family, tree]) => {
      const owner = ownerOf(family, tree)
      const found = new Map<string, Color>()
      for (const side of [owner, owner === 'w' ? 'b' : 'w'] as const) {
        for (const [name] of tree[side]) if (!found.has(variationOf(name))) found.set(variationOf(name), side)
      }
      return [...found].filter(([variation]) => variation !== family)
        .map(([variation, side]) => ({ entry: { family, side, variation } as Entry, text: fold(`${shortName(t.opening(variation))} ${shortName(variation)}`), title: titleOf(family) }))
    })
    return { families, variations }
  }, [all, t])

  const words = fold(query).split(/\s+/).filter(Boolean)
  const has = (text: string) => (word: string) => text.includes(word)
  // «итальянская эванс» находит гамбит Эванса, а просто «итальянская» не вываливает все её варианты.
  const found = (words.length ? [
    ...index.families.filter(({ text }) => words.every(has(text))),
    ...index.variations.filter(({ text, title }) => words.some(has(text)) && words.every(has(`${title} ${text}`))),
  ] : index.families).map((f) => f.entry)

  return (
    <main className="openings">
      <header>
        <h1>{t.openings.title}</h1>
        <p className="muted">{t.openings.how} {t.openings.local}</p>
      </header>
      {due > 0 && (
        <section className="panel due">
          <p>{t.openings.due(due)}</p>
          <a className="button primary" href={`#/openings/${REVIEW}`}>{t.openings.review}</a>
        </section>
      )}
      {!words.length && <Own all={all} marks={marks} />}
      <section>
        <div className="games-head">
          <h2>{t.openings.all}</h2>
          <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE) }} placeholder={t.openings.search} aria-label={t.openings.search}
            autoCapitalize="none" autoComplete="off" spellCheck={false} />
        </div>
        <p className="muted" role="status">{!found.length && t.openings.notFound(query.trim())}</p>
        <ul className="reviews">
          {found.slice(0, limit).map((entry) => <Card key={`${entry.family} ${entry.variation}`} entry={entry} tree={all[entry.family]} marks={marks} />)}
        </ul>
        {found.length > limit && <button className="button" onClick={() => setLimit(limit + PAGE)}>{t.source.more}</button>}
      </section>
    </main>
  )
}

function Card({ entry: { family, side, variation }, tree, marks, children }: { entry: Entry; tree: OpeningTree; marks: Marks; children?: ReactNode }) {
  const { t } = useI18n()
  const lines = useMemo(() => linesOf(tree, side, variation), [tree, side, variation])
  const fen = useMemo(() => (variation ? fenAfter(commonMoves(lines)) : tree.fen), [tree, lines, variation])
  const learned = learnedOf(lines, marks)
  return (
    <li>
      <a className="review-card" href={openingUrl(family, side, variation)}>
        <MiniBoard fen={fen} orientation={side} />
        <span className="review-info">
          <span className="opening-name">{t.opening(variation ?? family)}</span>
          <span className="muted">{children ?? `${t.openings.lines(lines.length)} ${t.openings.as[side]}`}</span>
          {learned > 0 && <span className="muted">{t.openings.learned(learned, lines.length)}</span>}
        </span>
      </a>
    </li>
  )
}

/** Дебюты из своих партий. Берём те, что уже загрузил профиль. */
function Own({ all, marks }: { all: Repertoire; marks: Marks }) {
  const { t } = useI18n()
  const profiles = useSyncExternalStore(subscribeProfiles, listProfiles)
  const [games, setGames] = useState<SiteGame[]>([])
  useEffect(() => {
    let left = false
    void storedGames(profiles).then((stored) => { if (!left) setGames(stored) })
    return () => { left = true }
  }, [profiles])

  const played = useMemo(() => SIDES
    .flatMap((side) => resultsOf(games.filter((g) => g.side === side)).openings.map((o) => ({ ...o, side })))
    .filter((o) => all[o.name]?.[o.side].length)
    .sort((a, b) => b.games - a.games).slice(0, OWN), [games, all])

  if (!Object.keys(profiles).length) return <p className="search-hint">{t.openings.linkHint} <a href="#/profile">{t.home.linkHintLink}</a></p>
  if (!played.length) return null
  return (
    <section>
      <h2>{t.openings.yours}</h2>
      <ul className="reviews">
        {played.map(({ name, side, games, score }) => (
          <Card key={`${name} ${side}`} entry={{ family: name, side }} tree={all[name]} marks={marks}>
            {t.stats.as[side]}, {t.stats.games(games)}{score !== undefined && `, ${Math.round(score)}% ${t.stats.points}`}
          </Card>
        ))}
      </ul>
    </section>
  )
}

// ---------- один дебют

function Opening({ name, tree, side, lines }: { name: string; tree: OpeningTree; side: Color; lines: TrainingLine[] }) {
  const { t } = useI18n()
  const marks = useSyncExternalStore(subscribeMarks, listMarks)
  const [now] = useState(Date.now)
  const [peek, setPeek] = useState<string | null>(null)
  const drawOn = useDrawings()

  const variations = useMemo(() => [...new Set(lines.map((l) => variationOf(l.name)))]
    .map((variation) => ({ variation, own: lines.filter((l) => variationOf(l.name) === variation) })), [lines])
  const peeked = variations.find((v) => v.variation === peek)
  const fen = useMemo(() => (peeked ? fenAfter(commonMoves(peeked.own)) : tree.fen), [peeked, tree])
  const dueIn = (own: TrainingLine[]) => own.filter((l) => isDue(marks[l.id], now)).length

  return (
    <main className="review trainer">
      <section className="stage">
        <div className="stage-board"><Board fen={fen} orientation={side} silent {...drawOn(fen)} /></div>
      </section>
      <section className="panel">
        <div className="panel-body">
          <a className="link" href="#/openings">{t.openings.backToAll}</a>
          <h1 className="panel-title">{t.opening(name)}</h1>
          <Segmented label={t.openings.playAs} value={side} onChange={(next) => location.replace(openingUrl(name, next))}
            options={SIDES.map((value) => ({ value, label: t.side[value] }))} />
          <p className="muted">{lines.length ? t.openings.learned(learnedOf(lines, marks), lines.length) : t.openings.unknown}</p>
          <ul className="variations" onPointerLeave={() => setPeek(null)}>
            {variations.map(({ variation, own }) => {
              const due = dueIn(own)
              return (
                <li key={variation}>
                  <a href={openingUrl(name, side, variation)} onPointerEnter={(e) => e.pointerType === 'mouse' && setPeek(variation)}
                    onFocus={() => setPeek(variation)} onBlur={() => setPeek(null)}>
                    <span>{shortName(t.opening(variation))}</span>
                    {due > 0 && <span className="due-count">{t.openings.dueShort(due)}</span>}
                    <span className="muted figure">{t.openings.count(learnedOf(own, marks), own.length)}</span>
                  </a>
                </li>
              )
            })}
          </ul>
        </div>
        {lines.length > 0 && (
          <div className="panel-action">
            <a className="button primary" href={openingUrl(name, side, ALL_LINES)}>{t.openings.train}</a>
          </div>
        )}
      </section>
    </main>
  )
}
