import { useEffect, useState } from 'react'
import { encodeReview } from '../chess/share.ts'
import type { Color, Game, PositionEval } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'

/** Копирует ссылку, в которой лежит весь разбор. */
export function ShareButton({ game, evals, side }: { game: Game; evals: PositionEval[]; side: Color }) {
  const { t } = useI18n()
  const [link, setLink] = useState<string>()
  const [copied, setCopied] = useState(false)
  // Ссылку готовим заранее: Safari разрешает копировать только сразу после нажатия.
  useEffect(() => {
    let left = false
    encodeReview(game, evals, side).then((data) => {
      if (!left) setLink(`${location.origin}${location.pathname}#/shared/${data}`)
    }, (e: unknown) => console.error(e))
    return () => { left = true }
  }, [game, evals, side])

  return (
    <button className="button" title={t.share.hint} disabled={!link} onClick={async () => {
      await navigator.clipboard.writeText(link!)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }}>{copied ? t.share.copied : t.share.copy}</button>
  )
}
