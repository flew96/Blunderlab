import { expect, openPosition, pull, test } from './board.ts'

test('доиграть позицию: ответ движка, отмена хода, мат и разбор', async ({ page }) => {
  test.setTimeout(60_000)
  // Две ладьи против короля: 1.Ra7 и на любой ответ 2.Rb8#
  await openPosition(page, '6k1/8/8/8/8/8/R7/1R4K1 w - - 0 1')
  await page.getByRole('link', { name: 'Доиграть с движком' }).click()
  await expect(page.getByText('Ваш ход')).toBeVisible()
  const moves = page.locator('.line-moves button')
  await pull(page, 'g1', 'g2')
  await expect(moves).toHaveCount(2)
  await page.getByRole('button', { name: 'Вернуть ход' }).click()
  await expect(moves).toHaveCount(0)

  await pull(page, 'a2', 'a7')
  await expect(moves).toHaveCount(2)
  await pull(page, 'b1', 'b8')
  await expect(page.getByText('Мат. Вы выиграли!')).toBeVisible()
  await page.getByRole('button', { name: 'Разобрать партию' }).click()
  await expect(page.locator('.player').filter({ hasText: 'Stockfish' })).toBeVisible()
  await expect(page.locator('.scoreboard')).toBeVisible({ timeout: 40_000 })
})

test('на телефоне ничего не вылезает за край', async ({ page }) => {
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 800 })
    for (const path of ['', 'puzzles', 'openings', 'profile', `play/${encodeURIComponent('6k1/8/8/8/8/8/R7/1R4K1 w - - 0 1')}/w`]) {
      await page.goto(`/#/${path}`)
      await expect(page.locator('main')).toBeVisible()
      const wide = await page.evaluate(() => [...document.querySelectorAll('.top, .top nav, main, main .panel, main .segmented, main .row')]
        .filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className))
      expect(wide, `${path} на ${width}`).toEqual([])
    }
  }
})

test('за чёрных первым ходит движок', async ({ page }) => {
  await page.goto(`/#/play/${encodeURIComponent('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')}/b`)
  await expect(page.locator('.line-moves button')).toHaveCount(1)
  await expect(page.getByText('Ваш ход')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Вернуть ход' })).toBeDisabled()
})
