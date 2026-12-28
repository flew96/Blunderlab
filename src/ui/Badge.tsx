import type { Category } from '../chess/types.ts'

const TEXT: Partial<Record<Category, string>> = { brilliant: '!!', great: '!', tricky: '!?', inaccuracy: '?!', mistake: '?', blunder: '??' }

/** Контуры на сетке 24×24. Звезда и палец залиты, остальное линией. */
const SHAPES: Partial<Record<Category, { d: string; solid?: boolean }>> = {
  best: { d: 'M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z', solid: true },
  excellent: { d: 'M3 10.5h3.6V20H3zM8.4 10.3l4-7.8c1.6 0 2.7 1.2 2.4 2.8l-.7 3.6h5c1.3 0 2.2 1.2 1.9 2.4l-1.7 6.9c-.2 1-1.1 1.8-2.2 1.8H8.4z', solid: true },
  good: { d: 'M4.5 12.8l5 5L19.5 7' },
  book: { d: 'M12 6.4C9.8 4.7 6.700 4.300 3 4.500v13.700c3.700-.2 6.800.2 9 1.900 2.200-1.700 5.300-2.100 9-1.900V4.500c-3.700-.2-6.800.2-9 1.900zM12 6.400v13.700' },
  forced: { d: 'M4 12h15M12.500 5.500L19 12l-6.500 6.500' },
  miss: { d: 'M6 6l12 12M18 6L6 18' },
}

export function Glyph({ category }: { category: Category }) {
  const shape = SHAPES[category]
  if (!shape) return <>{TEXT[category]}</>
  return (
    <svg className={shape.solid ? 'glyph solid' : 'glyph'} viewBox="0 0 24 24" aria-hidden="true">
      <path d={shape.d} />
    </svg>
  )
}

export const Badge = ({ category }: { category: Category }) => (
  <span className={`badge cat-${category}`}>
    <Glyph category={category} />
  </span>
)
