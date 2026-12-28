import type { Ply } from '../chess/types.ts'
import { figurine } from '../chess/notation.ts'

export function moveLabel(ply: Pick<Ply, 'moveNumber' | 'color' | 'san'>, format: (san: string) => string = figurine): string {
  return `${ply.moveNumber}${ply.color === 'w' ? '.' : '…\u2060'}${format(ply.san)}`
}

export function clock(seconds: number | undefined): string {
  if (seconds === undefined) return ''
  const s = Math.floor(seconds)
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0')
  const ss = String(s % 60).padStart(2, '0')
  return seconds < 20 ? `${mm}:${(seconds % 60).toFixed(1).padStart(4, '0')}` : `${h ? `${h}:` : ''}${mm}:${ss}`
}

/** «2006.11.27» и «2006.??.??» → дата на языке интерфейса */
export function pgnDate(date: string | undefined, locale: string): string {
  const m = date?.match(/^(\d{4})(?:\.(\d\d|\?\?))?(?:\.(\d\d|\?\?))?/)
  if (!m) return ''
  if (!m[2] || m[2] === '??' || !m[3] || m[3] === '??') return m[1]
  return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Год нужен только партиям прошлых лет. */
export function shortDate(time: number, locale: string): string {
  const date = new Date(time)
  return date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

/** «21:53», а если это было не сегодня, то и день. */
export function dayTime(time: number, locale: string): string {
  const today = new Date(time).toDateString() === new Date().toDateString()
  return new Date(time).toLocaleString(locale, { hour: '2-digit', minute: '2-digit', ...(!today && { day: 'numeric', month: 'short' }) })
}

export const resultLabel = (result: string) => result.replace('1/2-1/2', '½–½').replace('-', '–')
