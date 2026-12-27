import type { SupabaseClient } from '@supabase/supabase-js'

// Оба значения публичные: они и так видны в любом браузере. Доступ к данным ограничивают правила в supabase/schema.sql.
const URL = 'https://zmcqqccbmocrdwtshdtc.supabase.co'
const KEY = 'sb_publishable_iesBQVolOnNha5GFvxSRUg_ydwLVQDQ'

export const SESSION_KEY = 'blunderlab.auth'

let client: Promise<SupabaseClient> | null = null

/** Загружается, только когда нужен: тем, кто не входит, библиотека не скачивается. */
export function getClient(): Promise<SupabaseClient> {
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    // implicit: ссылка из письма должна работать и на другом устройстве, а не только там, где регистрировались.
    createClient(URL, KEY, {
      auth: { storageKey: SESSION_KEY, flowType: 'implicit' },
      // Встроенные повторы держат экран до 7 секунд. Без связи сразу показываем то, что есть в браузере, а повторяем в фоне.
      db: { retry: false, timeout: 15_000 },
    }))
  client.catch(() => { client = null })
  return client
}
