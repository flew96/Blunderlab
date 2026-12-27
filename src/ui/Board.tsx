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

function arrowPath(arrow: Arrow, orientation: Color): string {
  const [x1, y1] = center(arrow.from, orientation)
  const [x2, y2] = center(arrow.to, orientation)
  const length = Math.hypot(x2 - x1, y2 - y1)
  const [ux, uy] = [(x2 - x1) / length, (y2 - y1) / length]
  const p = (along: number, side: number) =>
    `${(x1 + ux * along - uy * side).toFixed(3)} ${(y1 + uy * along + ux * side).toFixed(3)}`
  const neck = length - 0.42
  return `M${p(0.3, 0.08)}L${p(neck, 0.08)}L${p(neck, 0.22)}L${p(length - 0.05, 0)}L${p(neck, -0.22)}L${p(neck, -0.08)}L${p(0.3, -0.08)}Z`
}

export function Board({ fen, orientation, lastMove, mark, arrows = [], highlight, onMove }: Props) {
  const { t } = useI18n()
  const root = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState({ fen, pieces: reconcile([], fen) })
  const [selected, setSelected] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ square: string; x: number; y: number; over: string | null; again: boolean } | null>(null)
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null)

  if (shown.fen !== fen) {
    setShown({ fen, pieces: reconcile(shown.pieces, fen) })
    setSelected(null)
    setDrag(null)
    setPromotion(null)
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
    if (!onMove || promotion || e.button > 0) return
    const { square, x, y } = squareAt(e)
    if (!square) return
    if (selected && selected !== square && tryMove(selected, square)) return
    if (movable.has(square)) {
      e.currentTarget.setPointerCapture(e.pointerId)
      setDrag({ square, x, y, over: square, again: selected === square })
      setSelected(square)
    } else setSelected(null)
  }

  const move = (e: PointerEvent) => {
    if (!drag) return
    const { x, y, square } = squareAt(e)
    setDrag({ ...drag, x, y, over: square, again: drag.again && square === drag.square })
  }

  const up = (e: PointerEvent) => {
    if (!drag) return
    const { square } = squareAt(e)
    setDrag(null)
    if (square && square !== drag.square) tryMove(drag.square, square)
    else if (drag.again) setSelected(null)
  }

  const label = `${t.board[orientation === 'w' ? 'white' : 'black']}. FEN ${fen}`
  const [markX, markY] = mark ? center(mark.square, orientation) : [0, 0]

  return (
    <div className={`board ${onMove ? 'playable' : ''} ${drag ? 'dragging' : ''}`} ref={root} onPointerDown={down} onPointerMove={move} onPointerUp={up}
      onPointerCancel={() => setDrag(null)} role="img" aria-label={label}>
      <Squares />
      {lastMove && [lastMove.from, lastMove.to].map((s) => (
        <div key={s} className={`square last ${mark ? `cat-${mark.category}` : ''}`} style={at(s, orientation)} />
      ))}
      {highlight && <div className="square hint" style={at(highlight, orientation)} />}
      {selected && <div className="square selected" style={at(selected, orientation)} />}
      {drag?.over && drag.over !== drag.square && <div className="square over" style={at(drag.over, orientation)} />}
      {checked && <div className="square check" style={at(checked, orientation)} />}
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
