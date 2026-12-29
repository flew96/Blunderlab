import { useEffect, useState, type ReactNode } from 'react'
import { decodeReview, type Shared } from '../chess/share.ts'
import type { OpeningBook } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'
import { GameView } from './GameView.tsx'

/** Чужой разбор по ссылке. Ничего не сохраняет: он весь в адресе страницы. */
export function SharedView({ data, book, missing }: { data: string; book: OpeningBook; missing: (text: string) => ReactNode }) {
  const { t } = useI18n()
  const [shared, setShared] = useState<Shared | null>()
  useEffect(() => {
    let left = false
    decodeReview(data).then((found) => { if (!left) setShared(found) }, () => { if (!left) setShared(null) })
    return () => { left = true }
  }, [data])

  if (shared === null) return missing(t.share.broken)
  if (!shared) return <main className="missing"><p className="muted" role="status">{t.account.loadingGame}</p></main>
  return <GameView game={shared.game} evals={shared.evals} book={book} strength="normal" side={shared.side} foreign onCancel={() => {}} />
}
