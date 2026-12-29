import { useSyncExternalStore } from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { clearGames, type FullGame } from '../store/library.ts'
import { clearProfiles, syncProfiles } from '../store/profiles.ts'
import { claim, openRemote, pending, syncGames } from '../store/sync.ts'
import { whenEdited } from '../store/syncState.ts'
import { clearMarks, pendingMarks, syncMarks, unsentMarks } from '../store/training.ts'
import { SESSION_KEY, getClient } from './client.ts'
import { AccountError, toProblem, type Problem } from './errors.ts'
import { supabaseMarks, supabaseProfiles, supabaseRemote } from './remote.ts'

export type Notice = 'confirmed' | 'linkExpired' | 'sessionEnded' | 'passwordChanged' | 'deleted'

export interface Account {
  /** loading — проверяем сохранённый вход или ссылку из письма */
  status: 'loading' | 'out' | 'in'
  id?: string
  email?: string
  /** Пришли по ссылке «забыли пароль»: просим новый */
  recovery: boolean
  notice?: Notice
  sync: 'busy' | 'done' | 'failed'
  syncProblem?: Problem
}

let state: Account = { status: 'out', recovery: false, sync: 'busy' }
const listeners = new Set<() => void>()

function set(patch: Partial<Account>) {
  state = { ...state, ...patch }
  listeners.forEach((f) => f())
}

const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}
export const useAccount = () => useSyncExternalStore(subscribe, () => state)
export const dismissNotice = () => { if (state.notice) set({ notice: undefined }) }

const ACCOUNT = '#/account'
/** Куда ведёт ссылка из письма. */
const home = () => location.origin + location.pathname

let connection: Promise<SupabaseClient> | null = null

function connect(): Promise<SupabaseClient> {
  connection ??= getClient().then((client) => {
    client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        set({ recovery: true })
        location.hash = ACCOUNT
      }
      if (session) enter(session)
      else leave()
    })
    return client
  })
  connection.catch(() => { connection = null })
  return connection
}

function enter({ user }: Session) {
  if (state.status === 'in' && state.id === user.id) return set({ email: user.email })
  claim(user.id)
  set({ status: 'in', id: user.id, email: user.email, sync: 'busy' })
  // Внутри обработчика входа обращаться к Supabase нельзя: он ждёт его завершения.
  setTimeout(() => void syncNow())
}

let leaving = false
function leave() {
  set({ status: 'out', id: undefined, email: undefined, recovery: false, ...(state.status === 'in' && !leaving && { notice: 'sessionEnded' as const }) })
}

async function call<T extends { error: unknown }>(run: (client: SupabaseClient) => Promise<T>): Promise<T> {
  try {
    const result = await run(await connect())
    if (result.error) throw result.error
    return result
  } catch (e) {
    throw new AccountError(toProblem(e), e)
  }
}

/** Запускается один раз при открытии сайта. */
export function startAccount() {
  whenEdited(scheduleSync)
  window.addEventListener('online', () => (state.status === 'in' ? void syncNow() : void resume()))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastSync > 60_000) void syncNow()
  })
  void resume()
}

async function resume() {
  const query = new URLSearchParams(location.search)
  const hash = new URLSearchParams(location.hash.slice(1))
  const token = query.get('token_hash')
  const type = query.get('type') ?? hash.get('type')
  const failed = hash.get('error_code') ?? hash.get('error') ?? query.get('error_code')
  const fromMail = !!token || hash.has('access_token')

  if (failed) {
    history.replaceState(null, '', location.pathname)
    location.hash = ACCOUNT
    set({ notice: 'linkExpired' })
  }
  if (!fromMail && !localStorage.getItem(SESSION_KEY)) return

  set({ status: 'loading' })
  try {
    const client = await connect()
    if (token) {
      const { error } = await client.auth.verifyOtp({ token_hash: token, type: type === 'recovery' ? 'recovery' : 'email' })
      history.replaceState(null, '', location.pathname + ACCOUNT)
      window.dispatchEvent(new HashChangeEvent('hashchange'))
      if (error) throw error
    } else {
      const { error } = await client.auth.initialize()
      if (error) throw error
    }
    const { data } = await client.auth.getSession()
    if (!data.session) return set({ status: 'out' })
    if (fromMail) set(type === 'recovery' ? { recovery: true } : { notice: 'confirmed' })
    if (fromMail) location.hash = ACCOUNT
  } catch (e) {
    const problem = toProblem(e)
    if (state.status === 'loading') set({ status: 'out' })
    if (fromMail && problem !== 'network') {
      location.hash = ACCOUNT
      set({ notice: 'linkExpired' })
    }
  }
}

// ---------- вход

export async function signIn(email: string, password: string) {
  dismissNotice()
  await call((c) => c.auth.signInWithPassword({ email, password }))
}

/** true, если нужно подтвердить почту. */
export async function signUp(email: string, password: string, lang: string): Promise<boolean> {
  dismissNotice()
  const { data } = await call((c) => c.auth.signUp({ email, password, options: { emailRedirectTo: home(), data: { lang } } }))
  // На занятую почту письмо не уходит, и ждать его бессмысленно.
  if (data.user && !data.user.identities?.length) throw new AccountError('exists')
  return !data.session
}

export const resendConfirmation = (email: string) => call((c) => c.auth.resend({ type: 'signup', email, options: { emailRedirectTo: home() } }))
export const requestReset = (email: string) => call((c) => c.auth.resetPasswordForEmail(email, { redirectTo: home() }))

export async function changePassword(password: string) {
  await call((c) => c.auth.updateUser({ password }))
  set({ recovery: false, notice: 'passwordChanged' })
}

/** force — выйти, даже если часть партий не дошла до аккаунта. */
export async function signOut(force = false) {
  if (!force) {
    await syncNow()
    if (pending() || pendingMarks()) throw new AccountError('unsaved')
  }
  await exit(force)
}

export async function deleteAccount() {
  await call(async (c) => c.rpc('delete_account'))
  await exit(true)
  set({ notice: 'deleted' })
}

/** all — убрать из браузера и прогресс, который аккаунт не сохранил. */
async function exit(all: boolean) {
  leaving = true
  clearTimeout(timer)
  try {
    await (await connect()).auth.signOut({ scope: 'local' })
  } finally {
    localStorage.removeItem(SESSION_KEY)
    leave()
    clearGames()
    clearProfiles()
    if (all || !unsentMarks()) clearMarks()
    leaving = false
  }
}

// ---------- партии

const remote = async () => supabaseRemote(await connect(), state.id!)

let running: Promise<void> | null = null
let again = false
let lastSync = 0
let timer: ReturnType<typeof setTimeout> | undefined

function scheduleSync(delay: number) {
  if (state.status !== 'in') return
  clearTimeout(timer)
  timer = setTimeout(() => void syncNow(), delay)
}

export function syncNow(): Promise<void> {
  if (state.status !== 'in') return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  const owner = state.id
  set({ sync: 'busy' })
  running = (async () => {
    try {
      do {
        again = false
        await exclusive(async () => {
          await syncProfiles(supabaseProfiles(await connect()))
          // Раньше партий: у них может кончиться место, а прогресс от этого страдать не должен.
          await syncMarks(supabaseMarks(await connect(), state.id!))
          await syncGames(await remote())
        })
      } while (again)
      if (state.id === owner) set({ sync: 'done', syncProblem: undefined })
    } catch (e) {
      const syncProblem = toProblem(e)
      if (state.id === owner) set({ sync: 'failed', syncProblem })
      if (syncProblem === 'network') scheduleSync(30_000)
    } finally {
      lastSync = Date.now()
      running = null
    }
  })()
  return running
}

/** Чтобы две вкладки не отправляли одно и то же одновременно. */
const exclusive = (run: () => Promise<void>): Promise<void> =>
  navigator.locks ? navigator.locks.request('blunderlab.sync', run) : run()

export async function openFromAccount(id: string): Promise<FullGame | null> {
  return openRemote(await remote(), id)
}
