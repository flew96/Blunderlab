import { expect, openGame, test } from './board.ts'

const PGN = '[White "me"]\n[Black "Чернов"]\n[Result "1-0"]\n[Date "2026.12.28"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. a4 Nf6 5. a5 Nxe4 1-0'

test('ссылка открывает разбор в чистом браузере, а выход из дебюта виден только хозяину', async ({ page, browser }) => {
  test.setTimeout(90_000)
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('blunderlab.profiles', JSON.stringify({ names: { lichess: 'me' }, unsent: {} })))
  // Сеть здесь не нужна
  await page.route('https://lichess.org/**', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, body: '' }))
  await page.route('https://api.chess.com/**', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {} }))
  await page.reload()
  await openGame(page, PGN)
  await expect(page.getByRole('button', { name: 'Скопировать ссылку' })).toBeEnabled({ timeout: 60_000 })
  await expect(page.getByText('Вы первым вышли из теории')).toBeVisible()
  const accuracy = await page.locator('.scoreboard').innerText()
  await page.getByRole('button', { name: 'Скопировать ссылку' }).click()
  await expect(page.getByRole('button', { name: 'Ссылка скопирована' })).toBeVisible()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  await page.getByRole('button', { name: '4.a4' }).click()
  await expect(page.locator('.note-title')).toContainText('4.a4')

  const other = await (await browser.newContext({ locale: 'ru-RU' })).newPage()
  await other.goto(link)
  await expect(other.locator('.scoreboard')).toHaveText(accuracy.replaceAll('\n', ''), { useInnerText: false })
  await expect(other.getByText('Вы первым вышли из теории')).toHaveCount(0)
  await other.goto('/#/')
  await expect(other.locator('.review-card')).toHaveCount(0)
  await other.goto(link.slice(0, -30))
  await expect(other.getByText('Ссылка на разбор испорчена')).toBeVisible()
  await other.context().close()
})
