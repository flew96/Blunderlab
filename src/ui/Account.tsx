import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react'
import {
  changePassword, deleteAccount, requestReset, resendConfirmation, signIn, signOut, signUp, syncNow, useAccount,
} from '../account/account.ts'
import { toProblem, type Problem } from '../account/errors.ts'
import { useI18n } from '../i18n/context.ts'
import { listGames, subscribeGames } from '../store/library.ts'
import { listProfiles, subscribeProfiles } from '../store/profiles.ts'
import { ProfileLinks } from './ProfileLinks.tsx'
import { Segmented } from './Segmented.tsx'

const MIN_PASSWORD = 8
/** Supabase не отправляет письма одному человеку чаще раза в минуту. */
const COOLDOWN = 60

/** Выполняет действие по кнопке: пока идёт, кнопка занята, ошибка остаётся на экране. */
function useAction() {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  const run = async (action: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    setProblem(null)
    try {
      await action()
    } catch (e) {
      const next = toProblem(e)
      if (next === 'server') console.error(e)
      setProblem(next)
    } finally {
      setBusy(false)
    }
  }
  return { busy, problem, setProblem, run }
}

function Field({ label, hint, ...input }: { label: string; hint?: string } & React.ComponentProps<'input'>) {
  return (
    <label className="form-field">
      <span>{label}</span>
      <input required autoCapitalize="none" spellCheck={false} {...input} />
      {hint && <small>{hint}</small>}
    </label>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h1>{title}</h1>
      <div className="panel account-card">{children}</div>
    </>
  )
}

type Mode = 'in' | 'up' | 'forgot'

export function Entrance() {
  const { t, lang } = useI18n()
  const [mode, setMode] = useState<Mode>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [sent, setSent] = useState<'confirm' | 'reset' | null>(null)
  const { busy, problem, setProblem, run } = useAction()

  const go = (next: Mode) => {
    setMode(next)
    setProblem(null)
  }
  const address = email.trim()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!/^\S+@\S+\.\S+$/.test(address)) return setProblem('badEmail')
    if (mode === 'up' && password.length < MIN_PASSWORD) return setProblem('weak')
    void run(async () => {
      if (mode === 'in') await signIn(address, password)
      else if (mode === 'forgot') {
        await requestReset(address)
        setSent('reset')
      } else if (await signUp(address, password, lang)) setSent('confirm')
    })
  }

  if (sent) {
    return (
      <Card title={t.account.checkMail}>
        <p>{sent === 'confirm' ? t.account.sentConfirm(address) : t.account.sentReset(address)}</p>
        <Resend send={() => (sent === 'confirm' ? resendConfirmation(address) : requestReset(address))} />
        <button className="link" onClick={() => { setSent(null); go('in') }}>{t.account.back}</button>
      </Card>
    )
  }

  return (
    <Card title={mode === 'forgot' ? t.account.resetTitle : mode === 'up' ? t.account.signUp : t.account.signIn}>
      {mode !== 'forgot' && (
        <Segmented<Mode> label={t.account.title} value={mode} onChange={go}
          options={[{ value: 'in', label: t.account.signIn }, { value: 'up', label: t.account.signUp }]} />
      )}
      {mode !== 'in' && <p className="muted">{mode === 'up' ? t.account.why : t.account.resetHint}</p>}
      <form className="form" onSubmit={submit} noValidate>
        <Field label={t.account.email} type="email" name="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        {mode !== 'forgot' && (
          <Field key={mode} label={t.account.password} type="password" name="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
            hint={mode === 'up' ? t.account.minPassword(MIN_PASSWORD) : undefined} value={password} onChange={(e) => setPassword(e.target.value)} />
        )}
        {problem && (
          <p className="error" role="alert">
            {t.account.problems[problem]}{' '}
            {problem === 'notConfirmed' && <button type="button" className="link" onClick={() => run(async () => { await resendConfirmation(address); setSent('confirm') })}>{t.account.resend}</button>}
            {problem === 'exists' && <button type="button" className="link" onClick={() => go('in')}>{t.account.doSignIn}</button>}
          </p>
        )}
        <button className="button primary" disabled={busy}>
          {busy ? t.account.wait : mode === 'in' ? t.account.doSignIn : mode === 'up' ? t.account.doSignUp : t.account.doReset}
        </button>
      </form>
      {mode === 'in' && <button className="link" onClick={() => go('forgot')}>{t.account.forgot}</button>}
      {mode === 'forgot' && <button className="link" onClick={() => go('in')}>{t.account.back}</button>}
      {mode === 'up' && <p className="fine-print">{t.account.agree} <a href="#/privacy">{t.privacy.link}</a></p>}
    </Card>
  )
}

function Resend({ send }: { send: () => Promise<unknown> }) {
  const { t } = useI18n()
  const [left, setLeft] = useState(COOLDOWN)
  const { busy, problem, run } = useAction()
  useEffect(() => {
    if (!left) return
    const timer = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(timer)
  }, [left])
  return (
    <>
      <p className="muted">{t.account.spam}</p>
      <button className="button" disabled={busy || left > 0} onClick={() => run(async () => { await send(); setLeft(COOLDOWN) })}>
        {left ? t.account.resendIn(left) : t.account.resend}
      </button>
      {problem && <p className="error" role="alert">{t.account.problems[problem]}</p>}
    </>
  )
}

/** Пришли по ссылке «забыли пароль». */
export function NewPassword() {
  const { t } = useI18n()
  return <Card title={t.account.newPassword}><PasswordForm /></Card>
}

function PasswordForm({ onDone }: { onDone?: () => void }) {
  const { t } = useI18n()
  const account = useAccount()
  const [password, setPassword] = useState('')
  const { busy, problem, setProblem, run } = useAction()
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (password.length < MIN_PASSWORD) return setProblem('weak')
    void run(async () => {
      await changePassword(password)
      onDone?.()
    })
  }
  return (
    <form className="form" onSubmit={submit} noValidate>
      {/* Менеджер паролей поймёт, для какого аккаунта новый пароль. */}
      <input type="email" name="email" autoComplete="username" value={account.email ?? ''} readOnly hidden />
      <Field label={t.account.newPassword} type="password" name="password" autoComplete="new-password" hint={t.account.minPassword(MIN_PASSWORD)}
        value={password} onChange={(e) => setPassword(e.target.value)} />
      {problem && <p className="error" role="alert">{t.account.problems[problem]}</p>}
      <div className="row">
        <button className="button primary" disabled={busy}>{busy ? t.account.wait : t.account.savePassword}</button>
        {onDone && <button type="button" className="button" onClick={onDone}>{t.account.cancel}</button>}
      </div>
    </form>
  )
}

/** Кто вы: почта, ники и управление аккаунтом. Без входа — только ники. */
export function AccountCard() {
  const { t } = useI18n()
  const account = useAccount()
  const linked = Object.keys(useSyncExternalStore(subscribeProfiles, listProfiles)).length > 0
  return (
    <section className="panel account-card">
      {account.status === 'in' && <SyncStatus />}
      <div className="account-section">
        <h2>{t.profiles.title}</h2>
        {!linked && <p className="muted">{t.profiles.why}</p>}
        <ProfileLinks />
      </div>
      {account.status === 'in' ? <Manage /> : account.status === 'loading' ? <p className="muted">{t.account.checking}</p> : (
        <>
          <p className="muted">{t.account.local}</p>
          <a className="button" href="#/account">{t.account.doSignIn}</a>
        </>
      )}
    </section>
  )
}

function SyncStatus() {
  const { t } = useI18n()
  const account = useAccount()
  const count = useSyncExternalStore(subscribeGames, listGames).length
  return (
    <div className="account-row">
      <strong className="account-email">{account.email}</strong>
      <p className={account.sync === 'failed' ? 'error' : 'muted'} role="status">
        {account.sync === 'busy' ? t.account.syncing : account.sync === 'done' ? t.account.synced(count) : t.account.problems[account.syncProblem ?? 'server']}
        {account.sync === 'failed' && <> <button className="link" onClick={() => void syncNow()}>{t.account.retry}</button></>}
      </p>
    </div>
  )
}

function Manage() {
  const { t } = useI18n()
  const [open, setOpen] = useState<'password' | 'delete' | null>(null)
  const leave = useAction()
  const removal = useAction()

  return (
    <>
      {open === 'password' ? <PasswordForm onDone={() => setOpen(null)} /> : (
        <div className="row">
          <button className="button" onClick={() => setOpen('password')}>{t.account.change}</button>
          <button className="button" disabled={leave.busy} onClick={() => leave.run(() => signOut())}>{leave.busy ? t.account.wait : t.account.signOut}</button>
        </div>
      )}
      {leave.problem && (
        <p className="error" role="alert">
          {t.account.problems[leave.problem]} <button className="link" onClick={() => leave.run(() => signOut(true))}>{t.account.force}</button>
        </p>
      )}

      <div className="danger">
        {open === 'delete' ? (
          <>
            <p>{t.account.deleteWarning}</p>
            <div className="row">
              <button className="button destructive" disabled={removal.busy} onClick={() => removal.run(deleteAccount)}>{removal.busy ? t.account.wait : t.account.deleteYes}</button>
              <button className="button" onClick={() => setOpen(null)}>{t.account.cancel}</button>
            </div>
            {removal.problem && <p className="error" role="alert">{t.account.problems[removal.problem]}</p>}
          </>
        ) : <button className="link" onClick={() => setOpen('delete')}>{t.account.delete}</button>}
      </div>
    </>
  )
}
