import { NOTABLE } from '../chess/categories.ts'
import { figurine } from '../chess/notation.ts'
import { useI18n } from '../i18n/context.ts'
import { Glyph } from './Badge.tsx'
import { Icon } from './Icon.tsx'
import type { ShownLine } from './useLines.ts'

interface Props {
  line: ShownLine
  /** Сколько ходов ветки на доске, 0 — ветка закрыта */
  index: number
  onOpen: (index: number) => void
  onRemove: () => void
}

/** Вариант человека внутри списка ходов. */
export function Branch({ line, index, onOpen, onRemove }: Props) {
  const { t } = useI18n()
  return (
    <div className="branch">
      <p>
        {line.plies.map((p, i) => {
          const category = line.categories[i]
          return (
            <button key={i} className={category ? `cat-${category}` : undefined} aria-current={i + 1 === index ? 'step' : undefined}
              title={category && t.categories[category]} onClick={() => onOpen(i + 1)}>
              {(p.color === 'w' || !i) && <i>{p.moveNumber}{p.color === 'w' ? '.' : '…'}</i>}
              {figurine(p.san)}
              {category && NOTABLE.has(category) && <span className="move-glyph"><Glyph category={category} /></span>}
            </button>
          )
        })}
      </p>
      <button className="branch-remove" aria-label={t.review.removeLine} title={t.review.removeLine} onClick={onRemove}><Icon name="erase" size={14} /></button>
    </div>
  )
}
