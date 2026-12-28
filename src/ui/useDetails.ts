import { useEffect, useState } from 'react'
import { openFromAccount, useAccount } from '../account/account.ts'
import { keyMoment } from '../chess/moment.ts'
import { parseGame } from '../chess/pgn.ts'
import { buildReport } from '../chess/report.ts'
import { STATS_VERSION, gameStats } from '../chess/stats.ts'
import type { OpeningBook } from '../chess/types.ts'
import { getGame, setDetails, type SavedGame } from '../store/library.ts'

/**
 * Разборы, сохранённые раньше, ещё не знают своей ключевой позиции и цифр для статистики или посчитаны по старым правилам. Досчитываем по одному, чтобы экран не замирал.
 * download — скачивать из аккаунта разборы, которых нет в этом браузере.
 */
export function useDetails(games: SavedGame[], book: OpeningBook, download = false) {
  const { status } = useAccount()
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(() => new Set())
  const next = games.find((g) => g.accuracy && !(g.moment && g.stats?.version === STATS_VERSION) && !skipped.has(g.id))
  const id = next?.id
  const side = next?.side
  // Ради одних новых правил разбор не скачиваем: старые цифры тоже годятся.
  const missing = !(next?.moment && next.stats)

  useEffect(() => {
    if (!id) return
    let left = false
    const fill = async () => {
      let review = getGame(id)?.review
      if (!review?.evals && download && missing) {
        if (status === 'loading') return
        if (status === 'in') review = (await openFromAccount(id).catch(() => null))?.review
      }
      if (left) return
      if (!review?.evals) return setSkipped((s) => new Set(s).add(id))
      const game = parseGame(review.pgn)
      const report = buildReport(game, review.evals, book)
      setDetails(id, { moment: keyMoment(game, report, side), stats: gameStats(game, review.evals, report) })
    }
    const timer = setTimeout(() => void fill())
    return () => {
      left = true
      clearTimeout(timer)
    }
  }, [id, side, missing, book, download, status])
}
