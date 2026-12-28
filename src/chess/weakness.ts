import { ERRORS } from './categories.ts'
import { explain, type Fact } from './explain.ts'
import type { Color, Game, PositionEval, Report } from './types.ts'

/** Причины ошибок. Сначала то, что отдали, потом то, чего не заметили. */
export const WEAKNESSES = ['hangs', 'fork', 'tactics', 'mated', 'missedMate', 'missedCapture', 'missedTactics', 'position'] as const
export type Weakness = (typeof WEAKNESSES)[number]

/** Номера полуходов, на которых ошиблись по этой причине. Счёт с единицы, как в адресе партии. */
export type Weaknesses = Partial<Record<Weakness, number[]>>

const GIVEN: Partial<Record<Fact['k'], Weakness>> = { hangs: 'hangs', losesAt: 'hangs', fork: 'fork', losesMaterial: 'tactics', getsMated: 'mated' }
const MISSED: Partial<Record<Fact['k'], Weakness>> = { missedMate: 'missedMate', missedCapture: 'missedCapture', missedFork: 'missedTactics', missedMaterial: 'missedTactics' }

/** Главная причина ошибки — та же, что в пояснении к ходу. */
function reasonOf(facts: Fact[], missedChance: boolean): Weakness {
  const find = (reasons: typeof GIVEN) => facts.map((f) => reasons[f.k]).find((reason) => reason !== undefined)
  // Упущенный шанс — это прежде всего то, чего не заметили.
  return (missedChance ? find(MISSED) ?? find(GIVEN) : find(GIVEN) ?? find(MISSED)) ?? 'position'
}

/** Почему сторона ошибалась в этой партии. */
export function weaknessesOf(game: Game, evals: PositionEval[], report: Report, side: Color): Weaknesses {
  const found: Weaknesses = {}
  game.plies.forEach((ply, i) => {
    const { category } = report.verdicts[i]
    if (ply.color !== side || !ERRORS.has(category)) return
    ;(found[reasonOf(explain(game, evals, report, i), category === 'miss')] ??= []).push(i + 1)
  })
  return found
}
