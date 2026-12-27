import { ImportError } from '../chess/pgn.ts'
import { useI18n } from '../i18n/context.ts'

export function useErrorText() {
  const { t } = useI18n()
  return (error: unknown) => (error instanceof ImportError ? t.importError(error.code, error.detail) : t.importError('badPgn', ''))
}
