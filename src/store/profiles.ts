import type { Site } from '../sources/sites.ts'
import { PREFIX, read, remove, write } from './storage.ts'
import { edited, syncState } from './syncState.ts'

/** Ники человека на шахматных сайтах: по ним узнаём его партии среди остальных. null — ник убрали. */
export type Profiles = Partial<Record<Site, string | null>>

/** Ники в аккаунте. Оба метода возвращают то, что там лежит сейчас. */
export interface RemoteProfiles {
  load(): Promise<Profiles>
  /** Меняет только переданные сайты */
  save(edits: Profiles): Promise<Profiles>
}

interface Stored {
  names: Partial<Record<Site, string>>
  /** Ещё не отправленные в аккаунт */
  unsent: Profiles
}

const KEY = 'profiles'
const listeners = new Set<() => void>()
let cache: Stored | null = null

const stored = (): Stored => (cache ??= { names: {}, unsent: {}, ...read<Stored>(KEY) })

function changed() {
  listeners.forEach((f) => f())
}

function store(names: Profiles, unsent: Profiles) {
  const linked = Object.fromEntries(Object.entries(names).filter(([, name]) => name))
  cache = { names: linked, unsent }
  write(KEY, cache)
  changed()
}

export const listProfiles = () => stored().names

export function subscribeProfiles(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== null && e.key !== PREFIX + KEY) return
    cache = null
    changed()
  })
}

export function setProfile(site: Site, name: string | null) {
  const { names, unsent } = stored()
  const edits = { ...unsent, [site]: name }
  // Пока никто не входил, убирать из аккаунта нечего.
  if (!name && !syncState().owner) delete edits[site]
  store({ ...names, [site]: name }, edits)
  edited()
}

export function clearProfiles() {
  cache = null
  remove(KEY)
  changed()
}

export async function syncProfiles(remote: RemoteProfiles): Promise<void> {
  const sent = stored().unsent
  const names = Object.keys(sent).length ? await remote.save(sent) : await remote.load()
  // Пока ждали ответа, ник могли сменить ещё раз.
  const unsent = Object.fromEntries(Object.entries(stored().unsent).filter(([site, name]) => sent[site as Site] !== name))
  store({ ...names, ...unsent }, unsent)
}
