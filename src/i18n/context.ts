import { createContext, useContext } from 'react'
import { ru, type Messages } from './ru.ts'

export type Lang = 'ru' | 'en'

export interface I18n {
  lang: Lang
  t: Messages
  setLang: (lang: Lang) => void
}

export const I18nContext = createContext<I18n>({ lang: 'ru', t: ru, setLang: () => {} })

export const useI18n = () => useContext(I18nContext)
