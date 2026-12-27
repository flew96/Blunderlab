import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/onest/index.css'
import './styles.css'
import { startAccount } from './account/account.ts'
import { App } from './App.tsx'
import { I18nProvider } from './i18n/I18nProvider.tsx'
import { startPress } from './ui/press.ts'

startAccount()
startPress()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <Suspense>
        <App />
      </Suspense>
    </I18nProvider>
  </StrictMode>,
)
