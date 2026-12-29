import type { Page } from '@playwright/test'
import { expect, openGame, test } from './board.ts'

const NOW = Date.UTC(2026, 11, 28, 19)
const MINUTE = 60_000

/** Chess.com с заданными партиями. Список можно менять по ходу теста. */
async function chesscom(page: Page) {
  const site = { ends: [NOW - 60 * MINUTE], made: NOW, last: NOW - 60 * MINUTE, asked: 0 }
  const headers = { 'access-control-allow-origin': '*' }
  await page.route('https://api.chess.com/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/pub/player/me', '')
    if (path === '') return route.fulfill({ headers, json: { url: 'https://www.chess.com/member/me' } })
    if (path === '/stats') return route.fulfill({ headers, json: { chess_blitz: { last: { date: site.last / 1000, rating: 700 }, record: { win: site.ends.length, loss: 0, draw: 0 } } } })
    if (path === '/games/archives') return route.fulfill({ headers, json: { archives: ['https://api.chess.com/pub/player/me/games/2026/12'] } })
    if (path.endsWith('/pgn')) return route.fulfill({ headers, body: '' })
    site.asked++
    return route.fulfill({ headers: { ...headers, 'last-modified': new Date(site.made).toUTCString() }, json: { games: site.ends.map((end, i) => ({
      url: `https://www.chess.com/game/live/${end}`, pgn: `[White "me"]\n[Black "foe${i}"]\n\n1. e4 e5 1-0`, rules: 'chess', time_class: 'blitz', end_time: end / 1000,
      white: { username: 'me', rating: 700, result: 'win' }, black: { username: `foe${i}`, rating: 700, result: 'resigned' },
    })) } })
  })
  return site
}

test('новая партия появляется сама, пока страница открыта', async ({ page }) => {
  await page.clock.install({ time: NOW })
  const site = await chesscom(page)
  await page.goto('/')
  await page.getByRole('textbox', { name: 'Ник на Chess.com' }).fill('me')
  await page.getByRole('button', { name: 'Показать партии' }).click()
  const rows = page.locator('.game-list li')
  await expect(rows).toHaveCount(1)
  await expect(page.getByText('ещё не пришла')).toHaveCount(0)

  // Сайт уже знает о партии, но ещё не отдал её
  site.last = NOW + 4 * MINUTE
  await page.clock.runFor(5 * MINUTE + 1000)
  await expect(page.getByText('ещё не пришла с Chess.com')).toBeVisible()
  await expect(rows).toHaveCount(1)

  // Теперь спрашиваем чаще: хватает двух минут
  Object.assign(site, { ends: [...site.ends, site.last], made: NOW + 7 * MINUTE })
  await page.clock.runFor(2 * MINUTE + 1000)
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('foe1')
  await expect(page.getByText('ещё не пришла')).toHaveCount(0)
  expect(site.asked).toBe(3)
})

test('последние партии разбираются в фоне, с паузой и переходом на другую страницу', async ({ page }) => {
  test.setTimeout(90_000)
  const site = await chesscom(page)
  site.ends = [NOW - 60 * MINUTE, NOW - 50 * MINUTE, NOW - 40 * MINUTE]
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('blunderlab.profiles', JSON.stringify({ names: { chesscom: 'me' }, unsent: {} })))
  await page.goto('/#/profile')
  await page.reload()

  const card = page.locator('.batch')
  await expect(card).toContainText('не разобраны 3')
  await card.getByRole('radio', { name: 'Быстрый' }).click()
  await card.getByRole('button', { name: 'Разобрать 3 партии' }).click()
  await card.getByRole('button', { name: 'Пауза' }).click()
  await expect(card.getByRole('button', { name: 'Продолжить' })).toBeVisible()
  await card.getByRole('button', { name: 'Продолжить' }).click()
  await page.getByRole('link', { name: 'Дебюты', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Тренировка дебютов' })).toBeVisible()
  await page.getByRole('link', { name: 'Профиль' }).click()
  await expect(card.getByText('Готово, партий: 3')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText('По 3 разобранным партиям').first()).toBeVisible()

  // Порядок как на сайте: новые сверху
  await page.goto('/#/')
  await expect(page.locator('.review-card').first()).toContainText('foe2')
})

test('причины ошибок: пример открывает партию на этом ходу', async ({ page }) => {
  test.setTimeout(90_000)
  await chesscom(page)
  // Чёрные, 3…Nf6 разрешает мат
  await openGame(page, '[White "Белов"]\n[Black "me"]\n[Result "1-0"]\n[Date "2026.12.28"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0')
  await expect(page.getByRole('button', { name: 'Разобрать ошибки' })).toBeVisible({ timeout: 60_000 })
  await page.evaluate(() => localStorage.setItem('blunderlab.profiles', JSON.stringify({ names: { chesscom: 'me' }, unsent: {} })))
  // Разбор посчитан ещё до того, как появились причины
  await page.evaluate(() => {
    const games = JSON.parse(localStorage.getItem('blunderlab.games')!)
    for (const side of ['w', 'b']) delete games[0].stats[side].weaknesses
    games[0].stats.version = 2
    localStorage.setItem('blunderlab.games', JSON.stringify(games))
  })
  await page.goto('/#/profile')
  await page.reload()

  const card = page.locator('.stats-card').filter({ has: page.getByRole('heading', { name: 'Из-за чего ошибки' }) })
  await card.getByRole('button', { name: 'Мат от соперника' }).click()
  await card.getByRole('link', { name: 'Белов, ход 3' }).click()
  await expect(page.locator('.note')).toContainText('3…')
  await expect(page.locator('.note')).toContainText('Соперник ставит мат следующим ходом')
  await page.goBack()
  await expect(card).toBeVisible()
})
