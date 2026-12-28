import type { Page } from '@playwright/test'
import { click, expect, pull, test } from './board.ts'

/** 1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d4 */
const LINE = 'w e4 e5 Nf3 Nc6 Bc4 Bc5 d4'
const URL = '/#/openings/Italian%20Game/w/Italian%20Game%3A%20Rosentreter%20Gambit'
const OWN = [['e2', 'e4'], ['g1', 'f3'], ['f1', 'c4'], ['d2', 'd4']] as const
const arrow = (page: Page) => page.locator('.arrow.better')
const moves = (page: Page) => page.locator('.line-moves button')

/** Ждёт, пока на доске столько ходов. Соперник отвечает быстрее, чем expect успевает переспросить. */
const played = (page: Page, count: number) =>
  page.waitForFunction((n) => document.querySelectorAll('.line-moves button').length === n, count)

/** Ход двумя щелчками. */
async function tap(page: Page, from: string, to: string) {
  await click(page, from)
  await click(page, to)
}

/** Ходит за белых и каждый раз ждёт ответа. */
async function playLine(page: Page, arrows: number) {
  for (const [i, [from, to]] of OWN.entries()) {
    await played(page, i * 2)
    await expect(arrow(page)).toHaveCount(arrows)
    await tap(page, from, to)
  }
  await played(page, 7)
}

test('вариант: по стрелкам, по памяти с ошибкой, без ошибок и повторение', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Дебюты' }).click()
  await page.getByRole('searchbox').fill('итальянская rosentreter')
  await page.getByRole('link', { name: /Rosentreter Gambit/ }).click()

  await playLine(page, 1)
  await page.keyboard.press('Enter')

  // По памяти стрелок нет. Ход в другую теорию не ошибка, просто мимо — ошибка.
  await played(page, 0)
  await expect(arrow(page)).toHaveCount(0)
  await tap(page, 'd2', 'd4')
  await expect(page.getByText('d4 ведёт в другой вариант: Дебют ферзевых пешек')).toBeVisible()
  await tap(page, 'e2', 'e4')
  await played(page, 2)
  await tap(page, 'h2', 'h4')
  await expect(page.getByText('h4 здесь не подходит')).toBeVisible()
  await played(page, 2)
  await page.getByRole('button', { name: 'Показать ход' }).click()
  await expect(arrow(page)).toHaveCount(1)
  await tap(page, 'g1', 'f3')
  await played(page, 4)
  await tap(page, 'f1', 'c4')
  await played(page, 6)
  await tap(page, 'd2', 'd4')
  await expect(page.getByText('Сыграйте ещё раз, чтобы запомнить')).toBeVisible()

  await page.getByRole('button', { name: 'Ещё раз' }).click()
  await playLine(page, 0)
  await expect(page.getByText('Без ошибок. Повторить стоит завтра.')).toBeVisible()
  await page.getByRole('button', { name: 'Закончить' }).click()
  await expect(page.getByText('Без ошибок и подсказок: 0 из 1')).toBeVisible()
  await page.getByRole('link', { name: 'К списку вариантов' }).click()
  await expect(page.getByText('Выучено 1 из 78')).toBeVisible()

  // Прошло время: вариант зовут повторить, и стрелок уже нет
  await page.evaluate((id) => localStorage.setItem('blunderlab.training', JSON.stringify({ [id]: { level: 1, due: 1 } })), LINE)
  await page.goto('/#/openings')
  await page.reload()
  await expect(page.getByText('Пора повторить 1 вариант')).toBeVisible()
  await page.getByRole('link', { name: 'Повторить', exact: true }).click()
  await playLine(page, 0)
  await expect(page.getByText('Без ошибок. Повторить стоит через 3 дня.')).toBeVisible()
})

test('сделанные ходы можно пересмотреть, доска ждёт возвращения', async ({ page }) => {
  await page.goto(URL)
  await expect(arrow(page)).toHaveCount(1)
  await pull(page, 'e2', 'e4')
  await expect(moves(page)).toHaveCount(2)
  await page.keyboard.press('ArrowLeft')
  await expect(arrow(page)).toHaveCount(0)
  await expect(moves(page).first()).toHaveAttribute('aria-current', 'step')
  // Пока смотрят прошлое, ходить нельзя
  await pull(page, 'g1', 'f3')
  await expect(moves(page)).toHaveCount(2)
  await page.keyboard.press('ArrowRight')
  await pull(page, 'g1', 'f3')
  await expect(moves(page)).toHaveCount(4)
})

test('дебют: выбор стороны, позиция варианта под курсором, неизвестный адрес', async ({ page }) => {
  await page.goto('/#/openings/Sicilian%20Defense')
  await expect(page.getByRole('radio', { name: 'Чёрные' })).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('link', { name: /Вариант Найдорфа/ }).hover()
  await expect(page.locator('.board')).toHaveAttribute('aria-label', /p2p1n2/)
  await page.getByRole('radio', { name: 'Белые' }).click()
  await expect(page.locator('.board')).toHaveAttribute('aria-label', /белые снизу/)
  await page.goto('/#/openings/Nothing')
  await expect(page.getByText('Вариантов для этого дебюта нет')).toBeVisible()
})
