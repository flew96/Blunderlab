import { describe, expect, it, vi } from 'vitest'
import type { Marks } from '../src/chess/training.ts'

const DAY = 86_400_000

/** Прогресс в аккаунте. meanwhile — что случится, пока запрос в пути. */
class Cloud {
  marks: Marks | null = {}
  saves = 0
  meanwhile = () => {}
  async load() { return structuredClone(this.marks) }
  async save(marks: Marks) {
    this.saves++
    this.marks = structuredClone(marks)
    this.meanwhile()
  }
}

/** Отдельный браузер. */
async function device() {
  const data = new Map<string, string>()
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) }
  vi.resetModules()
  const store = await import('../src/store/training.ts')
  return async <T>(work: (s: typeof store) => T | Promise<T>) => {
    vi.stubGlobal('localStorage', storage)
    return work(store)
  }
}

describe('прогресс на нескольких устройствах', () => {
  it('складывается, а у одного варианта побеждает последний ответ', async () => {
    const [cloud, a, b] = [new Cloud(), await device(), await device()]
    await a(async (s) => { s.markLine('w e4', true, DAY); s.markLine('p 1 5', true, DAY); await s.syncMarks(cloud) })
    await b(async (s) => { s.markLine('w e4', false, 2 * DAY); s.markLine('b d4 d5', true, DAY); await s.syncMarks(cloud) })
    await a(async (s) => {
      await s.syncMarks(cloud)
      expect(Object.keys(s.listMarks()).sort()).toEqual(['b d4 d5', 'p 1 5', 'w e4'])
      expect(s.listMarks()['w e4']).toMatchObject({ level: 0, at: 2 * DAY })
      const { saves } = cloud
      await s.syncMarks(cloud)
      expect(cloud.saves).toBe(saves)
      expect(s.pendingMarks()).toBe(false)
    })
  })
  it('прогресс из времён до синхронизации не теряется', async () => {
    const [cloud, a] = [new Cloud(), await device()]
    cloud.marks = { 'w e4': { level: 3, due: 50 }, 'w c4': { level: 1, due: 10 } }
    await a(async (s) => {
      localStorage.setItem('blunderlab.training', JSON.stringify({ 'w e4': { level: 1, due: 20 }, 'w d4': { level: 2, due: 30 } }))
      expect(s.pendingMarks()).toBe(true)
      await s.syncMarks(cloud)
      expect(cloud.marks).toEqual({ 'w e4': { level: 3, due: 50 }, 'w d4': { level: 2, due: 30 }, 'w c4': { level: 1, due: 10 } })
    })
  })
  it('ответ во время отправки уходит в следующий раз', async () => {
    const [cloud, a] = [new Cloud(), await device()]
    await a(async (s) => {
      s.markLine('w e4', true, DAY)
      cloud.meanwhile = () => { cloud.meanwhile = () => {}; s.markLine('w d4', true, DAY) }
      await s.syncMarks(cloud)
      expect(s.pendingMarks()).toBe(true)
      await s.syncMarks(cloud)
      expect(Object.keys(cloud.marks!)).toEqual(['w e4', 'w d4'])
      expect(s.pendingMarks()).toBe(false)
    })
  })
  it('без таблицы в базе всё остаётся в браузере и выйти не мешает', async () => {
    const [cloud, a] = [new Cloud(), await device()]
    cloud.marks = null
    await a(async (s) => {
      s.markLine('w e4', true, DAY)
      await s.syncMarks(cloud)
      expect(cloud.saves).toBe(0)
      expect(s.pendingMarks()).toBe(false)
      expect(s.unsentMarks()).toBe(true)
      expect(Object.keys(s.listMarks())).toEqual(['w e4'])
    })
  })
})
