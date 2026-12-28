import { useEffect } from 'react'

/** Клавиши для всего экрана. Сочетания с Ctrl, Alt и Cmd и ввод текста не трогает. */
export function useKeys(onKey: (e: KeyboardEvent) => void) {
  useEffect(() => {
    const listen = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || el.closest('input:not([type=checkbox]), textarea, select')) return
      onKey(e)
    }
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  })
}
