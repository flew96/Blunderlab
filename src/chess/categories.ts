import type { Category } from './types.ts'

/** Знаки для мест, где нельзя нарисовать значок: подписи на графике и текст. */
export const GLYPHS: Record<Category, string> = {
  brilliant: '!!',
  great: '!',
  best: '★',
  excellent: '✓',
  good: '·',
  tricky: '!?',
  book: '≡',
  forced: '□',
  inaccuracy: '?!',
  mistake: '?',
  miss: '×',
  blunder: '??',
}

export const CATEGORY_ORDER = Object.keys(GLYPHS) as Category[]

export const ERRORS: ReadonlySet<Category> = new Set<Category>(['mistake', 'miss', 'blunder'])

/** Ходы, рядом с которыми стоит показать, что было сильнее. */
export const IMPROVABLE: ReadonlySet<Category> = new Set<Category>([...ERRORS, 'inaccuracy', 'tricky'])

/** Ходы, которые стоит отметить в списке. Остальные не помечаем, чтобы не рябило. */
export const NOTABLE: ReadonlySet<Category> = new Set<Category>([
  'brilliant',
  'great',
  'tricky',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
])
