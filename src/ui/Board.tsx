import { useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { Chess, type Move } from 'chess.js'
import type { Category, Color } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'
import { Glyph } from './Badge.tsx'
import { pieceUrl } from './pieces.ts'
import { Squares } from './Squares.tsx'

export interface Arrow {
  from: string
  to: string
  kind: 'better' | 'engine'
}

type Paint = 'orange' | 'red' | 'green' | 'blue'

/** Стрелка или, если from и to совпадают, отмеченное поле. Рисует пользователь правой кнопкой. */
interface Drawing {
  from: string
  to: string
  paint: Paint
}

interface Props {
  fen: string
  orientation: Color
  lastMove?: { from: string; to: string }
  mark?: { square: string; category: Category }
  arrows?: Arrow[]
  highlight?: string
  onMove?: (uci: string) => void
}

interface Placed {
  id: number
  letter: string
  square: string
}

const FILES = 'abcdefgh'

function readBoard(fen: string): Omit<Placed, 'id'>[] {
  return fen
    .split(' ')[0]
    .split('/')
    .flatMap((row, r) => {
      let file = 0
      return [...row].flatMap((c) => {
        if (/\d/.test(c)) {
          file += +c
          return []
        }
        return [{ letter: c, square: FILES[file++] + (8 - r) }]
      })
    })
}

/** Сохраняет id фигур между позициями, чтобы ход был плавным перемещением, а не подменой. */
function reconcile(previous: Placed[], fen: string): Placed[] {
  const pool = [...previous]
  let nextId = previous.reduce((max, p) => Math.max(max, p.id), 0) + 1
  const target = readBoard(fen)
  const ids = target.map((t) => {
    const i = pool.findIndex((p) => p.letter === t.letter && p.square === t.square)
    return i < 0 ? 0 : pool.splice(i, 1)[0].id
  })
  return target
    .map((t, i) => {
      if (ids[i]) return { ...t, id: ids[i] }
      const j = pool.findIndex((p) => p.letter === t.letter)
      return { ...t, id: j < 0 ? nextId++ : pool.splice(j, 1)[0].id }
    })
    .sort((a, b) => a.id - b.id)
}

/** Центр поля в координатах 0–8 с учётом стороны, с которой смотрим. */
function center(square: string, orientation: Color): [number, number] {
  const file = FILES.indexOf(square[0])
  const rank = +square[1] - 1
  return orientation === 'w' ? [file + 0.5, 7.5 - rank] : [7.5 - file, rank + 0.5]
}

const at = (square: string, orientation: Color): CSSProperties => {
  const [x, y] = center(square, orientation)
  return { transform: `translate(${(x - 0.5) * 100}%, ${(y - 0.5) * 100}%)` }
}

function arrowPath({ from, to }: { from: string; to: string }, orientation: Color): string {
  const [x1, y1] = center(from, orientation)
  const [x2, y2] = center(to, orientation)
  const [dx, dy] = [x2 - x1, y2 - y1]
  const draw = ([ux, uy]: number[], [vx, vy]: number[], outline: number[][]) =>
    `M${outline.map(([u, v]) => `${(x1 + ux * u + vx * v).toFixed(3)} ${(y1 + uy * u + vy * v).toFixed(3)}`).join('L')}Z`
  // Ход коня рисуется углом: две клетки прямо и одна вбок
  if (Math.abs(dx * dy) === 2) {
    const [along, aside] = Math.abs(dx) === 2 ? [[dx / 2, 0], [0, dy]] : [[0, dy / 2], [dx, 0]]
    return draw(along, aside, [[0.3, -0.08], [2.08, -0.08], [2.08, 0.58], [2.22, 0.58], [2, 0.95], [1.78, 0.58], [1.92, 0.58], [1.92, 0.08], [0.3, 0.08]])
  }
  const length = Math.hypot(dx, dy)
  const neck = length - 0.42
  return draw([dx / length, dy / length], [-dy / length, dx / length],
    [[0.3, 0.08], [neck, 0.08], [neck, 0.22], [length - 0.05, 0], [neck, -0.22], [neck, -0.08], [0.3, -0.08]])
}

/** Цвета как на Chess.com: без клавиш стрелка оранжевая, а поле красное, с Ctrl наоборот. */
function paintOf(e: PointerEvent, arrow: boolean): Paint {
  if (e.shiftKey) return 'green'
  if (e.altKey) return 'blue'
  return e.ctrlKey === arrow ? 'red' : 'orange'
}

/** То же самое ещё раз стирает рисунок, другой цвет перекрашивает. */
function toggle(drawings: Drawing[], next: Drawing): Drawing[] {
  const old = drawings.find((d) => d.from === next.from && d.to === next.to)
  const rest = drawings.filter((d) => d !== old)
  return old?.paint === next.paint ? rest : [...rest, next]
}

/** Правую кнопку могут отпустить и за доской, меню браузера не нужно и там. */
function muteMenu() {
  const stop = (e: Event) => e.preventDefault()
  addEventListener('contextmenu', stop)
  addEventListener('pointerup', () => setTimeout(() => removeEventListener('contextmenu', stop), 50), { once: true })
}

export function Board({ fen, orientation, lastMove, mark, arrows = [], highlight, onMove }: Props) {
  const { t } = useI18n()
  const root = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState({ fen, pieces: reconcile([], fen) })
  const [selected, setSelected] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ square: string; x: number; y: number; over: string | null; again: boolean } | null>(null)
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null)
  const [drawings, setDrawings] = useState<Drawing[]>([])
  const [pencil, setPencil] = useState<Drawing | null>(null)

  if (shown.fen !== fen) {
    setShown({ fen, pieces: reconcile(shown.pieces, fen) })
    setSelected(null)
    setDrag(null)
    setPromotion(null)
    setDrawings([])
    setPencil(null)
  }

  const legal = useMemo<Move[]>(() => (onMove ? new Chess(fen).moves({ verbose: true }) : []), [fen, onMove])
  const checked = useMemo(() => {
    const chess = new Chess(fen)
    return chess.isCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : undefined
  }, [fen])

  const turn = fen.split(' ')[1] as Color
  const targets = new Set(legal.filter((m) => m.from === selected).map((m) => m.to as string))
  const movable = new Set(legal.map((m) => m.from as string))
  const occupied = new Set(shown.pieces.map((p) => p.square))

  const squareAt = (e: PointerEvent) => {
    const rect = root.current!.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 8
    const y = ((e.clientY - rect.top) / rect.height) * 8
    if (x < 0 || y < 0 || x >= 8 || y >= 8) return { x, y, square: null }
    const file = orientation === 'w' ? Math.floor(x) : 7 - Math.floor(x)
    const rank = orientation === 'w' ? 8 - Math.floor(y) : Math.floor(y) + 1
    return { x, y, square: FILES[file] + rank }
  }

  const tryMove = (from: string, to: string): boolean => {
    const found = legal.filter((m) => m.from === from && m.to === to)
    if (!found.length) return false
    setSelected(null)
    if (found[0].promotion) setPromotion({ from, to })
    else onMove!(from + to)
    return true
  }

  const down = (e: PointerEvent) => {
    if (promotion || e.button === 1) return
    const { square, x, y } = squareAt(e)
    if (!square) return
    if (e.button === 2) {
      e.currentTarget.setPointerCapture(e.pointerId)
      setPencil({ from: square, to: square, paint: paintOf(e, false) })
      muteMenu()
      return
    }
    setDrawings([])
    if (!onMove) return
    if (selected && selected !== square && tryMove(selected, square)) return
    if (movable.has(square)) {
      e.currentTarget.setPointerCapture(e.pointerId)
      setDrag({ square, x, y, over: square, again: selected === square })
      setSelected(square)
    } else setSelected(null)
  }

  const move = (e: PointerEvent) => {
    if (pencil) {
      // За краем доски стрелки нет: отпустить там значит передумать
      const to = squareAt(e).square ?? ''
      setPencil({ ...pencil, to, paint: paintOf(e, to !== pencil.from) })
    }
    if (!drag) return
    const { x, y, square } = squareAt(e)
    setDrag({ ...drag, x, y, over: square, again: drag.again && square === drag.square })
  }

  const up = (e: PointerEvent) => {
    if (pencil) {
      const to = squareAt(e).square
      setPencil(null)
      if (to) setDrawings(toggle(drawings, { from: pencil.from, to, paint: paintOf(e, to !== pencil.from) }))
    }
    if (!drag) return
    const { square } = squareAt(e)
    setDrag(null)
    if (square && square !== drag.square) tryMove(drag.square, square)
    else if (drag.again) setSelected(null)
  }

  const label = `${t.board[orientation === 'w' ? 'white' : 'black']}. FEN ${fen}`
  const [markX, markY] = mark ? center(mark.square, orientation) : [0, 0]
  const drawn = pencil?.to ? [...drawings.filter((d) => d.from !== pencil.from || d.to !== pencil.to), pencil] : drawings

  return (
    <div className={`board ${onMove ? 'playable' : ''} ${drag ? 'dragging' : ''}`} ref={root} onPointerDown={down} onPointerMove={move} onPointerUp={up}
      onPointerCancel={() => { setDrag(null); setPencil(null) }} onContextMenu={(e) => e.preventDefault()} role="img" aria-label={label}>
      <Squares />
      {lastMove && [lastMove.from, lastMove.to].map((s) => (
        <div key={s} className={`square last ${mark ? `cat-${mark.category}` : ''}`} style={at(s, orientation)} />
      ))}
      {highlight && <div className="square hint" style={at(highlight, orientation)} />}
      {selected && <div className="square selected" style={at(selected, orientation)} />}
      {drag?.over && drag.over !== drag.square && <div className="square over" style={at(drag.over, orientation)} />}
      {checked && <div className="square check" style={at(checked, orientation)} />}
      {drawn.map((d) => d.from === d.to && <div key={d.from} className={`square drawn ${d.paint}`} style={at(d.from, orientation)} />)}
      {[...FILES].map((f, i) => (
        <span key={f} className={`coord file ${(orientation === 'w' ? i : 7 - i) % 2 ? 'on-light' : 'on-dark'}`}
          style={{ left: `${((orientation === 'w' ? i : 7 - i) + 1) * 12.5}%` }}>{f}</span>
      ))}
      {Array.from({ length: 8 }, (_, i) => {
        const row = orientation === 'w' ? 7 - i : i
        return <span key={i} className={`coord rank ${row % 2 ? 'on-dark' : 'on-light'}`} style={{ top: `${row * 12.5}%` }}>{i + 1}</span>
      })}
      {shown.pieces.map((p) => {
        const lifted = drag?.square === p.square
        const style = lifted
          ? { transform: `translate(${(drag.x - 0.5) * 100}%, ${(drag.y - 0.5) * 100}%)` }
          : at(p.square, orientation)
        return <img key={p.id} className={`piece ${lifted ? 'lifted' : movable.has(p.square) ? 'movable' : ''}`} src={pieceUrl(p.letter)} alt="" draggable={false} style={style} />
      })}
      {[...targets].map((s) => (
        <div key={s} className={occupied.has(s) ? 'square target capture' : 'square target'} style={at(s, orientation)} />
      ))}
      <svg className="overlay" viewBox="0 0 8 8" aria-hidden="true">
        {arrows.map((a) => <path key={a.kind + a.from + a.to} className={`arrow ${a.kind}`} d={arrowPath(a, orientation)} />)}
        {drawn.map((d) => d.from !== d.to && <path key={d.from + d.to} className={`arrow drawn ${d.paint}`} d={arrowPath(d, orientation)} />)}
      </svg>
      {mark && (
        <span className={`badge on-board cat-${mark.category}`} style={{ left: `${Math.min(97, (markX + 0.42) * 12.5)}%`, top: `${Math.max(3, (markY - 0.42) * 12.5)}%` }}>
          <Glyph category={mark.category} />
        </span>
      )}
      {promotion && (
        <div className="promotion" role="dialog" aria-label={t.board.promote}>
          {['q', 'r', 'b', 'n'].map((piece) => (
            <button key={piece} aria-label={t.piece(piece)} onPointerDown={(e) => e.stopPropagation()} onClick={() => {
              setPromotion(null)
              onMove!(promotion.from + promotion.to + piece)
            }}>
              <img src={pieceUrl(turn === 'w' ? piece.toUpperCase() : piece)} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
