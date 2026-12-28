import { test as base, expect, type Locator, type Page } from '@playwright/test'

export { expect }

/** Любая ошибка на странице проваливает тест, даже если он проверял другое. */
export const test = base.extend<{ noErrors: void }>({
  noErrors: [async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    await use()
    expect(errors).toEqual([])
  }, { auto: true }],
})

type Point = [x: number, y: number]
type Key = 'Shift' | 'Control' | 'Alt'

/** Середина поля на экране. */
export async function at(page: Page, square: string, bottom: 'w' | 'b' = 'w'): Promise<Point> {
  const box = (await page.locator('.board').boundingBox())!
  const file = 'abcdefgh'.indexOf(square[0])
  const rank = +square[1] - 1
  const [column, row] = bottom === 'w' ? [file, 7 - rank] : [7 - file, rank]
  return [box.x + ((column + 0.5) * box.width) / 8, box.y + ((row + 0.5) * box.height) / 8]
}

export async function middle(target: Locator): Promise<Point> {
  const box = (await target.boundingBox())!
  return [box.x + box.width / 2, box.y + box.height / 2]
}

/** Ведёт мышь плавно, мелкими шагами: рывком работает и то, что плавно не работает. */
export async function drag(page: Page, from: Point, to: Point, { button = 'left', key }: { button?: 'left' | 'right'; key?: Key } = {}) {
  await page.mouse.move(...from)
  if (key) await page.keyboard.down(key)
  await page.mouse.down({ button })
  if (from !== to) await page.mouse.move(...to, { steps: 50 })
  await page.mouse.up({ button })
  if (key) await page.keyboard.up(key)
}

/** Ход или стрелка с поля на поле. */
export const pull = async (page: Page, from: string, to: string, options?: Parameters<typeof drag>[3]) =>
  drag(page, await at(page, from), await at(page, to), options)

export const click = async (page: Page, square: string, options?: Parameters<typeof drag>[3]) => {
  const point = await at(page, square)
  await drag(page, point, point, options)
}

export const openPosition = (page: Page, fen: string) => page.goto(`/#/position/${encodeURIComponent(fen)}/w`)

/** Вставляет партию на главной и ждёт доску. */
export async function openGame(page: Page, pgn: string) {
  await page.goto('/')
  await page.getByRole('button', { name: 'PGN, FEN' }).click()
  await page.locator('textarea').fill(pgn)
  await page.getByRole('button', { name: 'Разобрать', exact: true }).click()
  await expect(page.locator('.board')).toBeVisible()
}
