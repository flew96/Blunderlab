import { useState } from 'react'
import { Chess } from 'chess.js'
import { parseUci } from '../chess/notation.ts'
import { ERRORS } from '../chess/categories.ts'
import type { Color, Game, OpeningBook } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'
import { Badge } from './Badge.tsx'
import { Board, type Arrow } from './Board.tsx'
import { Branch } from './Branch.tsx'
import { Controls } from './Controls.tsx'
import { EngineLines } from './EngineLines.tsx'
import { EvalBar } from './EvalBar.tsx'
import { Icon } from './Icon.tsx'
import { moveLabel } from './format.ts'
import { useEngine } from './useEngine.ts'
import { useLines } from './useLines.ts'

interface Props {
  fen: string
  side: Color
  book: OpeningBook
  onEdit: () => void
}

const NO_EVALS: undefined[] = []

function toPgn(fen: string, moves: string[]): string {
  const chess = new Chess(fen)
  for (const uci of moves) chess.move(parseUci(uci))
  chess.setHeader('Event', 'Blunderlab')
  chess.setHeader('Date', new Date().toISOString().slice(0, 10).replaceAll('-', '.'))
  return chess.pgn()
}

export function PositionView({ fen: start, side, book, onEdit }: Props) {
  const { t } = useI18n()
  const [game] = useState<Game>(() => ({ white: '', black: '', result: '*', startFen: start, plies: [], pgn: '' }))
  const [orientation, setOrientation] = useState<Color>(side)
  const [engineOn, setEngineOn] = useState(true)
  const [copied, setCopied] = useState(false)
  const [recent, setRecent] = useState(0)
  const search = useEngine()

  const lines = useLines({ game, evals: NO_EVALS, book, ply: 0, search, live: engineOn })
  const { fen, move, evaluation, verdict } = lines
  const weak = verdict && (ERRORS.has(verdict.category) || verdict.category === 'inaccuracy')
  const best = evaluation?.lines[0].pv[0]
  const arrows: Arrow[] = weak && verdict.best ? [{ ...parseUci(verdict.best), kind: 'better' }] : best && engineOn ? [{ ...parseUci(best), kind: 'engine' }] : []
  /** Вариант, который листают стрелки: открытый или последний, из которого вышли */
  const at = lines.active >= 0 ? lines.active : Math.min(recent, lines.shown.length - 1)
  const line = lines.shown[at]?.plies ?? []
  const go = (index: number) => {
    if (index >= 1) return line.length ? lines.open(at, Math.min(index, line.length)) : undefined
    setRecent(at)
    lines.leave()
  }

  const chess = new Chess(fen)
  const over = chess.isCheckmate() ? t.position.over.checkmate : chess.isStalemate() ? t.position.over.stalemate : chess.isInsufficientMaterial() ? t.position.over.draw : null

  const download = () => {
    const url = URL.createObjectURL(new Blob([toPgn(start, line.map((p) => p.uci))], { type: 'application/x-chess-pgn' }))
    Object.assign(document.createElement('a'), { href: url, download: 'position.pgn' }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <main className="review position">
      <section className="stage">
        <EvalBar score={evaluation?.lines[0].score} orientation={orientation} />
        <div className="stage-board">
          <Board fen={fen} orientation={orientation} lastMove={move} arrows={arrows} onMove={(uci) => lines.play(uci)}
            mark={move && verdict ? { square: move.to, category: verdict.category } : undefined} />
        </div>
      </section>
      <section className="panel">
        <div className="panel-body">
          <div className="note">
            <h1 className="note-title">
              {move && verdict && !over && <Badge category={verdict.category} />}
              <strong>{over ?? (move ? moveLabel(move) : t.position.title)}</strong> {!over && move && verdict ? t.categories[verdict.category] : ''}
            </h1>
            {!over && <p>{!move ? t.review.tryMove : verdict ? lines.facts.map(t.fact).join(' ') : engineOn ? t.practice.checking : t.review.engineOff}</p>}
          </div>
          <EngineLines fen={fen} evaluation={evaluation} rows={3} on={engineOn} onToggle={setEngineOn}
            onPlay={(moves) => lines.play(...moves)} />
          {lines.shown.length > 0 && (
            <div className="own-lines">
              {lines.shown.map((line, i) => (
                <Branch key={i} line={line} index={i === lines.active ? lines.index : 0} onOpen={(k) => lines.open(i, k)} onRemove={() => lines.remove(i)} />
              ))}
            </div>
          )}
          <div className="fen">
            <span>{fen}</span>
            <button className="icon-button" aria-label={copied ? t.review.copied : t.position.copyFen} title={copied ? t.review.copied : t.position.copyFen} onClick={async () => {
              await navigator.clipboard.writeText(fen)
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            }}><Icon name={copied ? 'check' : 'copy'} /></button>
          </div>
          <div className="button-grid">
            <button className="button" onClick={onEdit}>{t.position.edit}</button>
            <button className="button" onClick={download}>{t.position.downloadPgn}</button>
            <a className="button" target="_blank" rel="noreferrer"
              href={`https://lichess.org/analysis/${fen.replaceAll(' ', '_')}${orientation === 'b' ? '?color=black' : ''}`}>{t.position.openLichess}</a>
            <a className="button" target="_blank" rel="noreferrer"
              href={`https://www.chess.com/analysis?fen=${encodeURIComponent(fen)}${orientation === 'b' ? '&flip=true' : ''}`}>{t.position.openChesscom}</a>
          </div>
        </div>
        <Controls nav={{
          first: () => go(0),
          prev: () => go(lines.index - 1),
          next: () => go(lines.index + 1),
          last: () => go(Infinity),
          flip: () => setOrientation(orientation === 'w' ? 'b' : 'w'),
        }} />
      </section>
    </main>
  )
}
