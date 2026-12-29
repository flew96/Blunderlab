import type { Variation } from '../ui/variation.ts'
import { clearGames, dropReview, getGame, keepGame, listGames, setIndex, type FullGame, type SavedGame } from './library.ts'
import { clearProfiles } from './profiles.ts'
import { changeSync, forget, syncState } from './syncState.ts'
import { clearMarks } from './training.ts'

export interface RemoteGame extends FullGame {
  rev: string
}

/** Хранилище аккаунта. В тестах вместо Supabase подставляется обычный объект. */
export interface Remote {
  /** Полный список партий без разборов. Если получен не весь, должен бросить ошибку: отсутствие партии значит, что её удалили */
  list(): Promise<{ id: string; entry: SavedGame; rev: string }[]>
  load(id: string): Promise<RemoteGame | null>
  /** Возвращает новые версии. Партии, которые аккаунт не принимает, в ответ не попадают */
  save(games: FullGame[]): Promise<Record<string, string>>
  remove(id: string): Promise<void>
}

const BATCH = 10

/** Не принятые аккаунтом (например, слишком длинные). До перезагрузки больше не предлагаем. */
const refused = new Set<string>()

/** Готовит браузер к входу. Партии прошлого аккаунта убираем, свои ещё не сохранённые оставляем. */
export function claim(userId: string) {
  const { owner, revs } = syncState()
  if (owner === userId) return
  if (owner) {
    clearGames((id) => !revs[id])
    clearProfiles()
    clearMarks()
  }
  changeSync((s) => { s.owner = userId })
}

/** В браузере нет разбора или в аккаунте он новее. */
export function isStale(id: string): boolean {
  const { owner, revs, have, dirty } = syncState()
  return !!owner && !!revs[id] && !dirty[id] && have[id] !== revs[id]
}

function waiting(): SavedGame[] {
  const { revs, dirty } = syncState()
  return listGames().filter((g) => (dirty[g.id] || !revs[g.id]) && !refused.has(g.id) && getGame(g.id)?.review.evals)
}

/** Сколько изменений ещё не дошло до аккаунта. */
export const pending = () => waiting().length + syncState().gone.length

const key = (v: Variation) => `${v.anchor} ${v.moves.join(' ')}`

const DEPTH: Record<SavedGame['strength'], number> = { fast: 0, normal: 1, deep: 2 }

/** Партию изменили в двух местах: варианты складываем, анализ берём более глубокий. */
export function merge(mine: FullGame, theirs: FullGame): FullGame & { changed: boolean } {
  const deeper = !!mine.review.evals && DEPTH[mine.entry.strength] > DEPTH[theirs.entry.strength]
  const lines = [...(theirs.review.lines ?? [])]
  const known = new Set(lines.map(key))
  const added = (mine.review.lines ?? []).filter((v) => !known.has(key(v)))
  const best = deeper ? mine : theirs
  return { entry: best.entry, review: { ...best.review, lines: [...lines, ...added] }, changed: deeper || added.length > 0 }
}

/** Берёт из списка аккаунта то, что изменилось там. Возвращает партии, изменённые в обоих местах. */
function takeList(rows: Awaited<ReturnType<Remote['list']>>): string[] {
  const conflicts: string[] = []
  const remote = new Set(rows.map((r) => r.id))
  const games = new Map(listGames().map((g) => [g.id, g]))
  let changed = false
  changeSync((s) => {
    for (const id of [...games.keys()]) {
      if (remote.has(id) || !s.revs[id]) continue
      const edited = s.dirty[id]
      forget(s, id)
      if (edited) {
        s.dirty[id] = edited
        continue
      }
      // Удалили на другом устройстве.
      dropReview(id)
      games.delete(id)
      changed = true
    }
    for (const { id, entry, rev } of rows) {
      if (s.revs[id] === rev && games.has(id)) continue
      if (s.gone.includes(id)) continue
      if (games.has(id) && (s.dirty[id] || !s.revs[id])) {
        conflicts.push(id)
        continue
      }
      games.set(id, entry)
      s.revs[id] = rev
      changed = true
    }
  })
  if (changed) setIndex([...games.values()].sort((a, b) => b.savedAt - a.savedAt))
  return conflicts
}

function accept({ rev, ...game }: RemoteGame) {
  const { id } = game.entry
  changeSync((s) => { s.revs[id] = s.have[id] = rev })
  keepGame(game)
}

/** Скачивает разбор, которого нет в браузере. */
export async function openRemote(remote: Remote, id: string): Promise<FullGame | null> {
  const theirs = await remote.load(id)
  if (!theirs) return null
  accept(theirs)
  return getGame(id)
}

export async function syncGames(remote: Remote): Promise<void> {
  for (const id of syncState().gone) {
    await remote.remove(id)
    changeSync((s) => { s.gone = s.gone.filter((g) => g !== id) })
  }

  for (const id of takeList(await remote.list())) {
    const theirs = await remote.load(id)
    const mine = getGame(id)
    if (!theirs || !mine) continue
    const { changed, ...game } = merge(mine, theirs)
    accept({ ...game, rev: theirs.rev })
    changeSync((s) => {
      if (changed) s.dirty[id] = (s.dirty[id] ?? 0) + 1
      else delete s.dirty[id]
    })
  }

  for (let batch = waiting().slice(0, BATCH); batch.length; batch = waiting().slice(0, BATCH)) {
    const before = syncState().dirty
    const revs = await remote.save(batch.map((g) => getGame(g.id)!))
    const still = new Set(listGames().map((g) => g.id))
    changeSync((s) => {
      for (const { id } of batch) {
        if (!revs[id]) {
          refused.add(id)
          continue
        }
        // Пока отправляли, партию удалили.
        if (!still.has(id)) {
          forget(s, id)
          s.gone.push(id)
          continue
        }
        s.revs[id] = s.have[id] = revs[id]
        // Если за это время её снова правили, отправим ещё раз.
        if (s.dirty[id] === before[id]) delete s.dirty[id]
      }
    })
  }
}
