import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import type { OpeningBook } from '../chess/types.ts'
import { checkHistory, getHistory, historyVersion, loadHistory, refreshHistory, subscribeHistory } from '../sources/history.ts'
import type { Site } from '../sources/sites.ts'
import type { listProfiles } from '../store/profiles.ts'
import { useReturn } from './useReturn.ts'
import { useWatch } from './useWatch.ts'

/** Сразу берём последние партии, старые по кнопке: у активного игрока их десятки тысяч. */
const FIRST = 200
const MORE = 500

/** Партии привязанных ников с обоих сайтов вместе. */
export function useHistory(profiles: ReturnType<typeof listProfiles>, book: OpeningBook) {
  const version = useSyncExternalStore(subscribeHistory, historyVersion)
  const linked = useMemo(() => Object.entries(profiles) as [Site, string][], [profiles])

  const check = useCallback(() => {
    for (const [site, name] of linked) void checkHistory(site, name, book)
  }, [linked, book])
  useEffect(() => {
    for (const [site, name] of linked) void loadHistory(site, name, FIRST, book)
    // Страницу могли открыть не первый раз, а партии загрузить давно.
    check()
  }, [linked, book, check])
  useReturn(check)

  const more = useCallback(() => {
    for (const [site, name] of linked) void loadHistory(site, name, getHistory(site, name).games.length + MORE, book)
  }, [linked, book])
  const refresh = useCallback(() => {
    for (const [site, name] of linked) void refreshHistory(site, name, book)
  }, [linked, book])

  const state = useMemo(() => {
    const all = linked.map(([site, name]) => getHistory(site, name))
    const games = all.flatMap((h) => h.games).sort((a, b) => b.playedAt - a.playedAt)
    return {
      games,
      // Если о ком-то число неизвестно, неполная сумма только запутает: тогда это просто число загруженных.
      total: all.some((h) => !h.done && h.total === undefined) ? games.length : Math.max(games.length, all.reduce((sum, h) => sum + (h.done ? h.games.length : h.total!), 0)),
      // Ещё не начатая загрузка тоже считается: она начнётся сразу после показа страницы.
      busy: all.some((h) => h.busy || (!h.fresh && !h.error)),
      done: all.every((h) => h.done),
      /** С этого момента загружены все партии. −∞, если загружено вообще всё */
      since: Math.max(...all.filter((h) => !h.done).map((h) => h.games.at(-1)?.playedAt ?? Infinity)),
      error: all.find((h) => h.error)?.error,
      late: all.find((h) => h.late)?.late,
    }
    // Сами партии лежат вне React, об их изменении говорит version.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [linked, version])
  useWatch(check, state.late)
  return { ...state, more, refresh }
}
