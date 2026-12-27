import { useEffect } from 'react'
import { useI18n } from '../i18n/context.ts'
import { Icon } from './Icon.tsx'

export interface Navigation {
  first: () => void
  prev: () => void
  next: () => void
  last: () => void
  flip: () => void
  prevError?: () => void
  nextError?: () => void
}

const KEYS: Record<string, keyof Navigation> = {
  ArrowLeft: 'prev',
  ArrowRight: 'next',
  ArrowUp: 'first',
  ArrowDown: 'last',
  Home: 'first',
  End: 'last',
}

export function Controls({ nav, disabled, noErrors }: { nav: Navigation; disabled?: boolean; noErrors?: boolean }) {
  const { t } = useI18n()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || el.closest('input:not([type=checkbox]), textarea, select')) return
      const action = e.code === 'KeyF' ? 'flip' : KEYS[e.key]
      if (!action || (disabled && action !== 'flip')) return
      e.preventDefault()
      nav[action]?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const button = (name: 'first' | 'prev' | 'next' | 'last' | 'flip') => (
    <button aria-label={t.controls[name]} title={t.controls[name]} disabled={disabled && name !== 'flip'} onClick={nav[name]}>
      <Icon name={name} />
    </button>
  )

  return (
    <div className="controls">
      {button('first')}
      {button('prev')}
      {button('next')}
      {button('last')}
      {nav.prevError && nav.nextError && !disabled && (
        <>
          <button className="to-error" aria-label={t.controls.prevError} title={t.controls.prevError} disabled={noErrors} onClick={nav.prevError}><Icon name="prev" size={14} />?</button>
          <button className="to-error" aria-label={t.controls.nextError} title={t.controls.nextError} disabled={noErrors} onClick={nav.nextError}>?<Icon name="next" size={14} /></button>
        </>
      )}
      {button('flip')}
    </div>
  )
}
