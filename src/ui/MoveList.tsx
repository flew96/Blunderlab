import { useEffect, useRef, type ReactNode } from 'react'
import { NOTABLE } from '../chess/categories.ts'
import { figurine } from '../chess/notation.ts'
import type { Game, Ply, Report } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'
import { Glyph } from './Badge.tsx'

interface Props {
  game: Game
  report?: Report
  ply: number
  onSelect: (ply: number) => void
  /** Ветки, которые начинаются вместо этого хода партии (или после последнего) */
  branches: (index: number) => ReactNode
}

export function MoveList({ game, report, ply, onSelect, branches }: Props) {
  const { t } = useI18n()
  const list = useRef<HTMLOListElement>(null)
  const seen = useRef('')

  useEffect(() => {
    const box = list.current!
    const current = box.querySelector<HTMLElement>('[aria-current]')
    const key = current ? `${ply} ${current.textContent}` : `${ply}`
    if (seen.current === key) return
    seen.current = key
    if (!current) {
      if (ply === 0) box.scrollTop = 0
      return
    }
    const top = current.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    if (top < box.scrollTop + 40 || top > box.scrollTop + box.clientHeight - 70) box.scrollTop = top - box.clientHeight / 2
  })

  const rows: { number: number; cells: ({ ply: Ply; index: number } | null)[] }[] = []
  game.plies.forEach((p, index) => {
    if (p.color === 'w' || !rows.length) rows.push({ number: p.moveNumber, cells: p.color === 'w' ? [] : [null] })
    rows.at(-1)!.cells.push({ ply: p, index })
  })

  return (
    <ol className="moves" ref={list}>
      {rows.map((row) => (
        <li key={row.number}>
          <span className="move-number">{row.number}</span>
          {row.cells.map((cell, i) => {
            if (!cell) return <span key={i} className="move-gap">…</span>
            const category = report?.verdicts[cell.index].category
            const notable = category && NOTABLE.has(category)
            return (
              <button key={i} className={notable ? `move cat-${category}` : 'move'} aria-current={cell.index + 1 === ply ? 'step' : undefined}
                onClick={() => onSelect(cell.index + 1)} title={category && t.categories[category]}>
                {figurine(cell.ply.san)}
                {notable && <span className="move-glyph"><Glyph category={category} /></span>}
              </button>
            )
          })}
          {row.cells.map((cell) => cell && branches(cell.index))}
        </li>
      ))}
      <li className="after-game">{branches(game.plies.length)}</li>
    </ol>
  )
}
