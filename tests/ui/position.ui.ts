import type { Page } from '@playwright/test'
import { at, click, drag, expect, openPosition, pull, test } from './board.ts'

const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'
const RIGHT = { button: 'right' } as const

/** Что нарисовано на доске: «стрелка orange», «поле red» */
const drawn = (page: Page) => page.locator('.drawn').evaluateAll((all) =>
  all.map((e) => `${e.tagName === 'path' ? 'стрелка' : 'поле'} ${['orange', 'red', 'green', 'blue'].find((c) => e.classList.contains(c))}`).sort())

const board = (page: Page) => page.locator('.fen span')

test.beforeEach(async ({ page }) => {
  await openPosition(page, FEN)
  await expect(board(page)).toHaveText(FEN)
})

test('ходить можно перетаскиванием и двумя щелчками', async ({ page }) => {
  await pull(page, 'f1', 'b5')
  await expect(board(page)).toHaveText('r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3')
  await click(page, 'a7')
  await click(page, 'a6')
  await expect(board(page)).toHaveText('r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4')
  // Невозможный ход фигуру не двигает
  await pull(page, 'b5', 'b6')
  await expect(board(page)).toHaveText('r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4')
})

test('пешку на последней горизонтали можно превратить в любую фигуру', async ({ page }) => {
  await openPosition(page, '4k3/P7/8/8/8/8/8/4K3 w - - 0 1')
  await expect(board(page)).toHaveText(/^4k3/)
  await pull(page, 'a7', 'a8')
  await page.getByRole('dialog').getByRole('button', { name: 'Конь' }).click()
  await expect(board(page)).toHaveText('N3k3/8/8/8/8/8/8/4K3 b - - 0 1')
})

test('правая кнопка рисует стрелки и отмечает поля, клавиши меняют цвет', async ({ page }) => {
  await pull(page, 'f1', 'b5', RIGHT)
  await click(page, 'e5', RIGHT)
  expect(await drawn(page)).toEqual(['поле red', 'стрелка orange'])
  await pull(page, 'd2', 'd4', { ...RIGHT, key: 'Control' })
  await pull(page, 'b1', 'c3', { ...RIGHT, key: 'Shift' })
  await click(page, 'g4', { ...RIGHT, key: 'Alt' })
  expect(await drawn(page)).toEqual(['поле blue', 'поле red', 'стрелка green', 'стрелка orange', 'стрелка red'])

  await pull(page, 'f1', 'b5', RIGHT)
  expect(await drawn(page)).toEqual(['поле blue', 'поле red', 'стрелка green', 'стрелка red'])
  await click(page, 'g5')
  expect(await drawn(page)).toEqual([])
})

test('рисунки остаются у своей позиции', async ({ page }) => {
  await pull(page, 'f1', 'c4', RIGHT)
  await pull(page, 'f1', 'b5')
  await expect(board(page)).toHaveText(/ b KQkq/)
  expect(await drawn(page)).toEqual([])
  await click(page, 'c6', RIGHT)
  await page.keyboard.press('ArrowLeft')
  await expect(board(page)).toHaveText(FEN)
  expect(await drawn(page)).toEqual(['стрелка orange'])
  await page.keyboard.press('ArrowRight')
  await expect(board(page)).toHaveText(/ b KQkq/)
  expect(await drawn(page)).toEqual(['поле red'])
})

test('меню браузера не мешает рисовать, а вне доски работает', async ({ page }) => {
  await page.evaluate(() => {
    const menus: boolean[] = []
    Object.assign(window, { menus })
    window.addEventListener('contextmenu', (e) => setTimeout(() => menus.push(!e.defaultPrevented)), true)
  })
  const shown = () => page.evaluate(() => (window as unknown as { menus: boolean[] }).menus)
  const [x, y] = await at(page, 'h4')
  await click(page, 'h4', RIGHT)
  await drag(page, [x, y], [x + 250, y], RIGHT)
  await expect.poll(shown).toEqual([false, false])
  expect(await drawn(page)).toEqual(['поле red'])
  await page.waitForTimeout(100)
  await drag(page, [x + 250, y], [x + 250, y], RIGHT)
  await expect.poll(shown).toEqual([false, false, true])
})

test('ход звучит, взятие громче, выключенный звук остаётся выключенным', async ({ page }) => {
  await page.addInitScript(() => {
    const start = OscillatorNode.prototype.start
    Object.assign(window, { knocks: 0 })
    OscillatorNode.prototype.start = function (...args) {
      ;(window as unknown as { knocks: number }).knocks++
      return start.apply(this, args)
    }
  })
  await page.reload()
  await expect(board(page)).toHaveText(FEN)
  const knocks = () => page.evaluate(() => (window as unknown as { knocks: number }).knocks)
  await pull(page, 'd2', 'd4')
  await expect.poll(knocks).toBe(1)
  await pull(page, 'e5', 'd4')
  await expect.poll(knocks).toBe(3)

  await page.getByRole('button', { name: 'Выключить звук' }).click()
  await pull(page, 'f3', 'd4')
  await expect(board(page)).toHaveText(/3NP3/)
  expect(await knocks()).toBe(3)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Включить звук' })).toBeVisible()
})
