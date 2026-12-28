import { Chess } from 'chess.js'
import type { Category, Game, Ply, PositionEval, Report, Score } from './types.ts'

/** Ветка, которую человек проверял: заменяет ход партии с номером anchor */
interface Branch {
  anchor: number
  plies: Ply[]
  categories?: (Category | undefined)[]
}

/** Знаки «!», «?» и другие в PGN пишутся номерами. */
const NAG: Partial<Record<Category, number>> = { great: 1, mistake: 2, miss: 2, brilliant: 3, blunder: 4, tricky: 5, inaccuracy: 6 }

const nag = (category: Category | undefined) => (category && NAG[category] ? ` $${NAG[category]}` : '')

function evalTag(score: Score): string {
  if ('cp' in score) return `[%eval ${(score.cp / 100).toFixed(2)}]`
  // Мат уже на доске, оценивать нечего
  return score.mate ? `[%eval #${score.by === 'w' ? '' : '-'}${score.mate}]` : ''
}

const moveText = (p: Ply, numbered: boolean) => `${p.color === 'w' ? `${p.moveNumber}. ` : numbered ? `${p.moveNumber}... ` : ''}${p.san}`

const branchText = ({ plies, categories }: Branch) => plies.map((p, i) => moveText(p, !i) + nag(categories?.[i])).join(' ')

/** Партия с оценками, знаками и ветками. Теги, часы и комментарии исходного PGN сохраняются. */
export function annotatedPgn(game: Game, evals: PositionEval[], report: Report, branches: Branch[]): string {
  const source = new Chess()
  source.loadPgn(game.pgn)
  const comments = new Map(source.getComments().map((c) => [c.fen, c.comment]))
  const note = (...parts: (string | undefined)[]) => {
    const text = parts.filter(Boolean).join(' ').replaceAll('}', ')')
    return text && `{${text}}`
  }
  const original = (fen: string) => comments.get(fen)?.replace(/\[%eval[^\]]*\]\s*/g, '').trim()

  const out = [note(original(game.startFen))]
  let numbered = true
  game.plies.forEach((p, i) => {
    // После последнего хода партии заменять нечего, поэтому такие ветки идут в комментарий.
    const after = i === game.plies.length - 1 ? branches.filter((b) => b.anchor > i).map((b) => branchText({ ...b, categories: undefined })) : []
    const comment = note(evals[i + 1] && evalTag(evals[i + 1].lines[0].score), original(p.after), after.join('; '))
    const instead = branches.filter((b) => b.anchor === i && b.plies.length).map((b) => `(${branchText(b)})`)
    out.push(moveText(p, numbered) + nag(report.verdicts[i].category), comment, ...instead)
    numbered = !!comment || instead.length > 0
  })
  const tags = Object.entries(source.getHeaders()).map(([name, value]) => `[${name} "${value}"]`)
  return `${tags.join('\n')}\n\n${[...out, game.result].filter(Boolean).join(' ')}\n`
}
