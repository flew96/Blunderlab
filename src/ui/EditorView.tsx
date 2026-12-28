import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { emptyGrid, enPassantSquares, gridFromFen, guessFlipped, orient, parseFen, possibleCastling, problems, toFen, type Grid, type Position } from '../chess/position.ts'
import type { Color } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'
import type { Recognition } from '../vision/recognize.ts'
import { CopyButton } from './CopyButton.tsx'
import { Icon } from './Icon.tsx'
import { pieceUrl } from './pieces.ts'
import { Segmented } from './Segmented.tsx'
import { Squares } from './Squares.tsx'
import { useKeys } from './useKeys.ts'

export interface EditorInput {
  /** Меняется с каждой новой картинкой, чтобы редактор начал заново */
  key: number
  recognition?: Recognition
  fen?: string
  side?: Color
}

interface Props {
  input: EditorInput
  onAnalyze: (fen: string, side: Color) => void
}

const DOUBT = 0.8
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'
const PIECES = ['k', 'q', 'r', 'b', 'n', 'p']

/** Возможные рокировки, которые человек запретил */
const forbidden = ({ board, castling }: Position) => [...possibleCastling(board)].filter((right) => !castling.includes(right)).join('')

type Brush = string | 'erase' | null

interface Drag {
  letter: string
  from: number | null
  x: number
  y: number
  /** Где нажали: от этой точки считается, сдвинулась ли фигура */
  startX: number
  startY: number
  moved: boolean
}

export function EditorView({ input, onAnalyze }: Props) {
  const { t } = useI18n()
  const { recognition } = input
  const board = useRef<HTMLDivElement>(null)
  const [given] = useState(() => (input.fen ? parseFen(input.fen) : null))

  // Доска хранится так, как видна: строка 0 — верх. У скриншота «Внизу» меняет только имена клеток, поэтому правки не теряются.
  const [grid, setGrid] = useState<Grid>(() => {
    if (recognition) return recognition.picture
    const own = gridFromFen(input.fen ?? START)
    return orient(own, input.side === 'b')
  })
  const [bottom, setBottom] = useState<Color>(() => (recognition ? (guessFlipped(recognition.picture) ? 'b' : 'w') : (input.side ?? 'w')))
  const [turn, setTurn] = useState<Color>(given?.turn ?? 'w')
  const [denied, setDenied] = useState(given ? forbidden(given) : '')
  const [passed, setPassed] = useState(given?.enPassant ?? '')
  const [edited, setEdited] = useState<ReadonlySet<number>>(new Set())
  /** Доска повёрнута относительно картинки */
  const [turned, setTurned] = useState(false)
  const [brush, setBrush] = useState<Brush>(null)
  const [drag, setDrag] = useState<Drag | null>(null)

  const flipped = bottom === 'b'
  const oriented = orient(grid, flipped)
  // С доски фигура поднимается сразу при нажатии. Если выбрана кисть или фигура из лотка, ждём сдвига: это может быть просто щелчок.
  const lifting = drag && (drag.moved || (drag.from !== null && !brush))
  const issues = problems(oriented, turn)
  const possible = possibleCastling(oriented)
  const castling = [...possible].filter((right) => !denied.includes(right)).join('')
  const passable = enPassantSquares(oriented, turn)
  const enPassant = passable.includes(passed) ? passed : ''
  const fen = toFen(oriented, turn, castling, enPassant)
  const name = (i: number) => {
    const r = Math.floor(i / 8)
    const c = i % 8
    return 'abcdefgh'[flipped ? 7 - c : c] + (flipped ? r + 1 : 8 - r)
  }
  const doubtful = recognition ? recognition.confidence.flat().flatMap((p, k) => {
    const i = turned ? 63 - k : k
    return p < DOUBT && !edited.has(i) ? [i] : []
  }) : []

  const original = useRef<HTMLImageElement>(null)
  useEffect(() => {
    if (!recognition) return
    const url = URL.createObjectURL(recognition.crop)
    original.current!.src = url
    return () => URL.revokeObjectURL(url)
  }, [recognition])

  const put = (changes: [index: number, letter: string][]) => {
    const next = grid.map((row) => [...row])
    for (const [i, letter] of changes) next[Math.floor(i / 8)][i % 8] = letter
    setGrid(next)
    setEdited(new Set([...edited, ...changes.map(([i]) => i)]))
  }

  const replace = (next: Grid) => {
    setGrid(next)
    setEdited(new Set(Array.from({ length: 64 }, (_, i) => i)))
    setDenied('')
    setPassed('')
  }

  const enter = (next: Position) => {
    replace(orient(next.board, flipped))
    setTurn(next.turn)
    setDenied(forbidden(next))
    setPassed(next.enPassant)
  }

  /** Показывает ту же позицию с другой стороны. */
  const flip = () => {
    setDrag(null)
    setGrid(orient(grid, true))
    setEdited(new Set([...edited].map((i) => 63 - i)))
    setTurned(!turned)
    setBottom(flipped ? 'w' : 'b')
  }
  useKeys((e) => { if (e.code === 'KeyF') flip() })

  const locate = (e: PointerEvent) => {
    const rect = board.current!.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 8
    const y = ((e.clientY - rect.top) / rect.height) * 8
    const inside = x >= 0 && y >= 0 && x < 8 && y < 8
    return { x, y, index: inside ? Math.floor(y) * 8 + Math.floor(x) : null }
  }

  const start = (e: PointerEvent, letter: string, from: number | null) => {
    if (e.button > 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const { x, y } = locate(e)
    setDrag({ letter, from, x, y, startX: x, startY: y, moved: false })
  }

  const move = (e: PointerEvent) => {
    if (!drag) return
    const { x, y } = locate(e)
    setDrag({ ...drag, x, y, moved: drag.moved || Math.hypot(x - drag.startX, y - drag.startY) > 0.12 })
  }

  const drop = (e: PointerEvent) => {
    if (!drag) return
    const { index } = locate(e)
    setDrag(null)
    if (!drag.moved) {
      if (drag.from === null) setBrush(brush === drag.letter ? null : drag.letter)
      else paint(drag.from)
      return
    }
    if (index === drag.from) return
    const changes: [number, string][] = []
    if (drag.from !== null) changes.push([drag.from, ''])
    if (index !== null) changes.push([index, drag.letter])
    if (changes.length) put(changes)
  }

  const paint = (index: number) => {
    if (!brush) return
    const current = grid[Math.floor(index / 8)][index % 8]
    put([[index, brush === 'erase' || brush === current ? '' : brush]])
  }

  const tray = (color: Color) => (
    <div className="tray" onPointerMove={move} onPointerUp={drop} onPointerCancel={() => setDrag(null)}>
      {PIECES.map((p) => {
        const letter = color === 'w' ? p.toUpperCase() : p
        return (
          <button key={letter} aria-label={`${t.piece(p)}, ${t.side[color].toLowerCase()}`} aria-pressed={brush === letter}
            onPointerDown={(e) => start(e, letter, null)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setBrush(brush === letter ? null : letter) } }}>
            <img src={pieceUrl(letter)} alt="" draggable={false} />
          </button>
        )
      })}
      <button aria-label={t.editor.erase} title={t.editor.erase} aria-pressed={brush === 'erase'} onClick={() => setBrush(brush === 'erase' ? null : 'erase')}>
        <Icon name="erase" size={26} />
      </button>
    </div>
  )

  const far: Color = flipped ? 'w' : 'b'
  return (
    <main className="review editor">
      <section className="stage">
        <div className="stage-board">
          {tray(far)}
          <div className={`board editing ${brush ? 'brushing' : ''} ${lifting ? 'dragging' : ''}`} ref={board} onPointerMove={move} onPointerUp={drop} onPointerCancel={() => setDrag(null)}>
            <Squares />
            {grid.flat().map((letter, i) => {
              const lifted = lifting && drag.from === i
              return (
                <button key={i} className={doubtful.includes(i) ? 'cell doubt' : 'cell'} aria-label={`${name(i)}${letter ? `, ${t.piece(letter.toLowerCase())}, ${t.side[letter === letter.toUpperCase() ? 'w' : 'b'].toLowerCase()}` : ''}`}
                  onPointerDown={(e) => (letter ? start(e, letter, i) : paint(i))}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); paint(i) } }}>
                  {letter && <img src={pieceUrl(letter)} alt="" draggable={false} style={lifted ? { opacity: 0.25 } : undefined} />}
                </button>
              )
            })}
            {Array.from({ length: 8 }, (_, i) => (
              <span key={`f${i}`} className={`coord file ${i % 2 ? 'on-light' : 'on-dark'}`} style={{ left: `${(i + 1) * 12.5}%` }}>{name(56 + i)[0]}</span>
            ))}
            {Array.from({ length: 8 }, (_, i) => (
              <span key={`r${i}`} className={`coord rank ${i % 2 ? 'on-dark' : 'on-light'}`} style={{ top: `${i * 12.5}%` }}>{name(i * 8)[1]}</span>
            ))}
            {lifting && <img className="piece lifted" src={pieceUrl(drag.letter)} alt="" style={{ transform: `translate(${(drag.x - 0.5) * 100}%, ${(drag.y - 0.5) * 100}%)` }} />}
          </div>
          {tray(bottom)}
        </div>
      </section>

      <section className="panel">
        <div className="panel-body">
          <h1 className="panel-title">{recognition ? t.editor.fromImage : t.editor.title}</h1>
          <p>{t.editor.hint}</p>
          <div className="field">
            <span>{t.editor.turn}</span>
            <Segmented label={t.editor.turn} value={turn} onChange={setTurn} options={[{ value: 'w', label: t.side.w }, { value: 'b', label: t.side.b }]} />
          </div>
          <div className="field">
            <span>{t.editor.bottom}</span>
            <Segmented label={t.editor.bottom} value={bottom} onChange={(side) => (recognition ? setBottom(side) : side !== bottom && flip())}
              options={[{ value: 'w', label: t.side.w }, { value: 'b', label: t.side.b }]} />
            <button className="icon-button" aria-label={t.controls.flip} title={t.controls.flip} onClick={flip}><Icon name="flip" /></button>
          </div>
          <div className="field">
            <span>{t.editor.castling}</span>
            <div className="castling">
              {(['w', 'b'] as const).map((c) => (
                <div key={c}>
                  <span className={`swatch ${c}`} />
                  {(['k', 'q'] as const).map((side) => {
                    const right = c === 'w' ? side.toUpperCase() : side
                    const label = side === 'k' ? 'O-O' : 'O-O-O'
                    return (
                      <label key={side} className="switch">
                        <input type="checkbox" aria-label={`${t.side[c]}, ${label}`} checked={castling.includes(right)} disabled={!possible.includes(right)}
                          onChange={() => setDenied(denied.includes(right) ? denied.replace(right, '') : denied + right)} />
                        <span>{label}</span>
                      </label>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
          {passable.length > 0 && (
            <div className="field">
              <span>{t.editor.enPassant}</span>
              <Segmented label={t.editor.enPassant} value={enPassant} onChange={setPassed}
                options={[{ value: '', label: t.editor.noEnPassant }, ...passable.map((s) => ({ value: s, label: s }))]} />
            </div>
          )}
          <ul className="issues">
            {recognition && !recognition.boardFound && <li>{t.editor.noGrid}</li>}
            {doubtful.length > 0 && <li>{t.editor.doubtful(doubtful.map(name).join(', '))}</li>}
            {issues.map((p) => <li key={p} className="error">{t.problems[p]}</li>)}
          </ul>
          <button className="button primary" disabled={issues.length > 0} onClick={() => onAnalyze(fen, bottom)}>{t.editor.analyze}</button>
          <div className="text-actions">
            {recognition && (
              <button className="link" onClick={() => { setGrid(recognition.picture); setEdited(new Set()); setTurned(false); setDenied(''); setPassed(''); setBottom(guessFlipped(recognition.picture) ? 'b' : 'w') }}>{t.editor.reset}</button>
            )}
            <button className="link" onClick={() => replace(orient(gridFromFen(START), flipped))}>{t.editor.initial}</button>
            <button className="link" onClick={() => replace(emptyGrid())}>{t.editor.clear}</button>
          </div>
          <FenField fen={fen} onEnter={enter} />
          {recognition && (
            <figure className="original">
              <img ref={original} alt="" />
              <figcaption>{t.editor.original}</figcaption>
            </figure>
          )}
        </div>
      </section>
    </main>
  )
}

/** FEN позиции на доске. Его можно скопировать или заменить своим. */
function FenField({ fen, onEnter }: { fen: string; onEnter: (position: Position) => void }) {
  const { t } = useI18n()
  /** Пока текст набирают, он может отличаться от FEN доски. Как только доска меняется, он устарел. */
  const [draft, setDraft] = useState<{ text: string; fen: string; bad: boolean } | null>(null)
  const typed = draft?.fen === fen ? draft : null

  const type = (text: string) => {
    const next = parseFen(text)
    setDraft({ text, fen: next ? toFen(next.board, next.turn, next.castling, next.enPassant) : fen, bad: !next })
    if (next) onEnter(next)
  }

  return (
    <div>
      <div className="fen">
        <input aria-label="FEN" value={typed?.text ?? fen} onChange={(e) => type(e.target.value)} onFocus={(e) => e.target.select()} onBlur={() => setDraft(null)}
          aria-invalid={typed?.bad} autoCapitalize="none" autoComplete="off" spellCheck={false} />
        <CopyButton text={fen} label={t.position.copyFen} />
      </div>
      {typed?.bad && <p className="error" role="alert">{t.editor.badFen}</p>}
    </div>
  )
}
