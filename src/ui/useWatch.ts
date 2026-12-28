import { useEffect, useEffectEvent } from 'react'

const MINUTE = 60_000
const USUAL = 5 * MINUTE
/** Партия вот-вот придёт: спрашиваем чаще */
const SOON = 2 * MINUTE
/** Дольше ждать нет смысла: видимо, сайт её так и не отдаст */
const GIVE_UP = 120 * MINUTE

/** Пока страница на экране, проверяет сама, без возвращения на вкладку. late — когда закончилась партия, которую сайт ещё не отдал. */
export function useWatch(check: () => void, late: number | undefined) {
  const tick = useEffectEvent(check)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const wait = () => {
      timer = setTimeout(() => {
        if (document.visibilityState === 'visible') tick()
        wait()
      }, late !== undefined && Date.now() - late < GIVE_UP ? SOON : USUAL)
    }
    wait()
    return () => clearTimeout(timer)
  }, [late])
}
