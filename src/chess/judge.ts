import { bookPlies, classify } from './report.ts'
import type { Game, OpeningBook, Ply, PositionEval, Report, Verdict } from './types.ts'

/** На меньшей глубине оценка ещё скачет, и значок мигал бы. */
const MIN_DEPTH = 12

export const isSettled = (e: PositionEval | undefined): e is PositionEval => !!e && (e.depth >= MIN_DEPTH || !e.lines[0].pv.length)

export interface JudgedLine {
  /** Ходы партии до развилки и за ними ходы ветки */
  plies: Ply[]
  evals: PositionEval[]
  verdicts: Verdict[]
}

/** Судит ходы ветки по тем же правилам, что и ходы партии. Чего движок ещё не посчитал, остаётся пустым. */
export function judgeLine(
  game: Game,
  anchor: number,
  line: Ply[],
  evalAt: (fen: string, i: number) => PositionEval | undefined,
  report: Pick<Report, 'verdicts'> | undefined,
  book: OpeningBook,
): JudgedLine {
  const plies = [...game.plies.slice(0, anchor), ...line]
  const evals: PositionEval[] = []
  const verdicts: Verdict[] = []
  if (anchor && report) verdicts[anchor - 1] = report.verdicts[anchor - 1]
  const known = bookPlies(plies, book).ply
  for (let i = anchor; i <= plies.length; i++) {
    const e = evalAt(i ? plies[i - 1].after : game.startFen, i)
    if (isSettled(e)) evals[i] = e
    if (i > anchor && evals[i - 1]?.lines[0].pv.length && evals[i]) verdicts[i - 1] = classify(plies, i - 1, evals, verdicts, known)
  }
  return { plies, evals, verdicts }
}
