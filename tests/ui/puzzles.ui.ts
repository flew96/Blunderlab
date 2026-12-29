import { click, expect, openGame, test } from './board.ts'

/** Чёрные, 3…Nf6 разрешает мат */
export const MATED = '[White "Белов"]\n[Black "me"]\n[Result "1-0"]\n[Date "2026.12.28"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0'

test('задача из своей партии: подсказка, решение и повторение', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/#/puzzles')
  await expect(page.getByText('Задачи берутся из разобранных партий')).toBeVisible()

  await openGame(page, MATED)
  await expect(page.getByRole('button', { name: 'Разобрать ошибки' })).toBeVisible({ timeout: 60_000 })
  await page.evaluate(() => localStorage.setItem('blunderlab.profiles', JSON.stringify({ names: { chesscom: 'me' }, unsent: {} })))
  await page.reload()
  await page.getByRole('link', { name: 'Задачи', exact: true }).click()
  await expect(page.getByText('Сейчас: 1 задача')).toBeVisible()
  await page.getByRole('link', { name: 'Решать', exact: true }).click()

  // Доска стоит за чёрных
  await expect(page.locator('.board')).toHaveAttribute('aria-label', /чёрные снизу/)
  await expect(page.getByText('Найдите ход сильнее')).toBeVisible()
  await expect(page.locator('.puzzle-story')).toHaveCount(0)
  await click(page, 'a1') // мимо фигур: ничего не происходит
  await page.getByRole('button', { name: 'Показать ход' }).click()
  await expect(page.locator('.puzzle-story')).toContainText('Соперник ставит мат следующим ходом')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Без ошибок и подсказок: 0 из 1')).toBeVisible()

  // Не решена сама: возвращается сразу, и повтор открывает её же
  await page.getByRole('button', { name: 'Решать дальше' }).click()
  await expect(page.getByText('Позиция 1 из 1')).toBeVisible()
  await page.getByRole('link', { name: 'Ко всем задачам' }).click()
  await expect(page.getByRole('link', { name: /Мат от соперника/ })).toContainText('решено 0 из 1')
})
