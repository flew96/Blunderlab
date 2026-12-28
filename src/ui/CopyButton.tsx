import { useState } from 'react'
import { useI18n } from '../i18n/context.ts'
import { Icon } from './Icon.tsx'

export function CopyButton({ text, label }: { text: string; label: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const name = copied ? t.review.copied : label
  return (
    <button className="icon-button" aria-label={name} title={name} onClick={async () => {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }}><Icon name={copied ? 'check' : 'copy'} /></button>
  )
}
