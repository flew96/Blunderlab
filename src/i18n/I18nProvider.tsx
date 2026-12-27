import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { read, write } from '../store/storage.ts'
import { I18nContext, type Lang } from './context.ts'
import { en } from './en.ts'
import { ru } from './ru.ts'

const MESSAGES = { ru, en }

function initialLang(): Lang {
  const saved = read<Lang>('lang')
  if (saved === 'ru' || saved === 'en') return saved
  return /^(ru|be|uk|kk|hy|ky|uz|tg)\b/i.test(navigator.language) ? 'ru' : 'en'
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(initialLang)
  const t = MESSAGES[lang]
  useEffect(() => {
    document.documentElement.lang = lang
    document.title = t.title
    write('lang', lang)
  }, [lang, t])
  const value = useMemo(() => ({ lang, t, setLang }), [lang, t])
  return <I18nContext value={value}>{children}</I18nContext>
}
