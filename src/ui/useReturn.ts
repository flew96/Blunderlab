import { useEffect } from 'react'

/** Человек вернулся на страницу: из другой вкладки, другого окна или другого приложения. */
export function useReturn(onReturn: () => void) {
  useEffect(() => {
    const check = () => { if (document.visibilityState === 'visible') onReturn() }
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => {
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
    }
  }, [onReturn])
}
