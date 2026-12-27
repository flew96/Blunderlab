import type { SupabaseClient } from '@supabase/supabase-js'
import type { FullGame } from '../store/library.ts'
import type { Remote } from '../store/sync.ts'
import { AccountError, toProblem } from './errors.ts'

const TABLE = 'games'

const fail = (error: unknown): never => {
  throw new AccountError(toProblem(error), error)
}

export function supabaseRemote(client: SupabaseClient, userId: string): Remote {
  const save = async (games: FullGame[]): Promise<Record<string, string>> => {
    const rows = games.map(({ entry, review }) => ({
      user_id: userId, id: entry.id, entry, pgn: review.pgn, evals: review.evals, lines: review.lines ?? [],
    }))
    const { data, error } = await client.from(TABLE).upsert(rows, { onConflict: 'user_id,id' }).select('id, updated_at')
    if (!error) return Object.fromEntries(data.map((r) => [r.id, r.updated_at]))
    if (toProblem(error) !== 'tooLarge') return fail(error)
    // Одна слишком большая партия отклоняет всю пачку: находим её по одной.
    if (games.length === 1) return {}
    const revs: Record<string, string> = {}
    for (const game of games) Object.assign(revs, await save([game]))
    return revs
  }

  return {
    save,
    async list() {
      const { data, count, error } = await client.from(TABLE).select('id, entry, updated_at', { count: 'exact' }).order('id')
      if (error) return fail(error)
      if (count !== data.length) throw new AccountError('server')
      return data.map((r) => ({ id: r.id, entry: r.entry, rev: r.updated_at }))
    },
    async load(id) {
      const { data, error } = await client.from(TABLE).select('entry, pgn, evals, lines, updated_at').eq('id', id).maybeSingle()
      if (error) return fail(error)
      return data && { entry: data.entry, review: { pgn: data.pgn, evals: data.evals, lines: data.lines }, rev: data.updated_at }
    },
    async remove(id) {
      const { error } = await client.from(TABLE).delete().eq('id', id)
      if (error) fail(error)
    },
  }
}
