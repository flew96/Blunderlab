export type Problem =
  | 'network' | 'server' | 'credentials' | 'notConfirmed' | 'exists' | 'weak' | 'samePassword' | 'badEmail'
  | 'tooMany' | 'mailLimit' | 'mailClosed' | 'link' | 'session' | 'limit' | 'tooLarge' | 'unsaved'

export class AccountError extends Error {
  problem: Problem
  constructor(problem: Problem, cause?: unknown) {
    super(problem, { cause })
    this.problem = problem
  }
}

const CODES: Record<string, Problem> = {
  invalid_credentials: 'credentials',
  email_not_confirmed: 'notConfirmed',
  user_already_exists: 'exists',
  email_exists: 'exists',
  weak_password: 'weak',
  same_password: 'samePassword',
  email_address_invalid: 'badEmail',
  validation_failed: 'badEmail',
  email_address_not_authorized: 'mailClosed',
  over_request_rate_limit: 'tooMany',
  over_email_send_rate_limit: 'mailLimit',
  otp_expired: 'link',
  access_denied: 'link',
  session_not_found: 'session',
  session_expired: 'session',
  refresh_token_not_found: 'session',
  reauthentication_needed: 'session',
  PGRST301: 'session',
  PGRST303: 'session',
  42501: 'session',
  23503: 'session',
  23514: 'tooLarge',
}

/** Ошибки входа и базы устроены по-разному, но у обеих есть code. */
export function toProblem(error: unknown): Problem {
  if (error instanceof AccountError) return error.problem
  const { code, message = '', name, status } = (error ?? {}) as { code?: string; message?: string; name?: string; status?: number }
  if (message.includes('games_limit')) return 'limit'
  if (code && CODES[code]) return CODES[code]
  if (name === 'AuthSessionMissingError') return 'session'
  if (name === 'AuthRetryableFetchError' && !status) return 'network'
  if (/failed to fetch|networkerror|load failed|dynamically imported|aborterror|timeouterror/i.test(message)) return 'network'
  return 'server'
}
