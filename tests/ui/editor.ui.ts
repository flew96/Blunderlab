import type { Page } from '@playwright/test'
import { at, click, drag, expect, middle, pull, test } from './board.ts'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

const fen = (page: Page) => page.getByLabel('FEN', { exact: true })
const flip = (page: Page) => page.getByRole('button', { name: 'Перевернуть доску' })
const bottom = (page: Page, side: string) => page.getByRole('radiogroup', { name: 'Внизу' }).getByRole('radio', { name: side })
const castling = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true })

test.beforeEach(async ({ page }) => {
  await page.goto('/#/editor')
  await expect(fen(page)).toHaveValue(START)
})

test('фигура переносится плавным движением и убирается за край', async ({ page }) => {
  await pull(page, 'e2', 'e4')
  await expect(fen(page)).toHaveValue('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1')
  const [x, y] = await at(page, 'h7')
  await drag(page, [x, y], [x + 120, y])
  await expect(fen(page)).toHaveValue('rnbqkbnr/ppppppp1/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1')
})

test('фигура из лотка: перетащить или выбрать и нажать на клетку', async ({ page }) => {
  await page.getByRole('button', { name: 'Очистить' }).click()
  await drag(page, await middle(page.getByRole('button', { name: 'Король, белые', exact: true })), await at(page, 'e1'))
  await page.getByRole('button', { name: 'Король, чёрные', exact: true }).click()
  await click(page, 'e8')
  await expect(fen(page)).toHaveValue('4k3/8/8/8/8/8/8/4K3 w - - 0 1')
})

test('переворот показывает ту же позицию с другой стороны', async ({ page }) => {
  await pull(page, 'e2', 'e4')
  const position = await fen(page).inputValue()
  const top = page.locator('.cell').first()

  await flip(page).click()
  await expect(top).toHaveAccessibleName(/^h1/)
  await expect(fen(page)).toHaveValue(position)
  await drag(page, await at(page, 'e7', 'b'), await at(page, 'e5', 'b'))
  await expect(fen(page)).toHaveValue('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1')

  await page.keyboard.press('f')
  await expect(top).toHaveAccessibleName(/^a8/)
  await bottom(page, 'Чёрные').click()
  await expect(top).toHaveAccessibleName(/^h1/)
  // Уже выбранная сторона ничего не меняет
  await bottom(page, 'Чёрные').click()
  await expect(top).toHaveAccessibleName(/^h1/)
  await expect(fen(page)).toHaveValue('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1')
})

test('рокировку можно запретить, и запрет доходит до анализа и обратно', async ({ page }) => {
  await castling(page, 'Белые, O-O').uncheck()
  await castling(page, 'Чёрные, O-O-O').uncheck()
  await expect(fen(page)).toHaveValue(START.replace('KQkq', 'Qk'))

  await pull(page, 'h8', 'h6')
  await expect(castling(page, 'Чёрные, O-O')).toBeDisabled()
  await expect(fen(page)).toHaveValue('rnbqkbn1/pppppppp/7r/8/8/8/PPPPPPPP/RNBQKBNR w Q - 0 1')
  await pull(page, 'h6', 'h8')
  await expect(castling(page, 'Чёрные, O-O')).toBeChecked()

  await page.getByRole('button', { name: 'Анализировать позицию' }).click()
  await expect(page.locator('.fen span')).toHaveText(START.replace('KQkq', 'Qk'))
  await page.getByRole('button', { name: 'Изменить расстановку' }).click()
  await expect(fen(page)).toHaveValue(START.replace('KQkq', 'Qk'))
  await expect(castling(page, 'Белые, O-O')).not.toBeChecked()

  await page.getByRole('button', { name: 'Начальная позиция' }).click()
  await expect(fen(page)).toHaveValue(START)
})

test('взятие на проходе предлагается, только когда оно возможно', async ({ page }) => {
  const passing = page.getByRole('radiogroup', { name: 'Взятие на проходе' })
  await expect(passing).toHaveCount(0)
  await pull(page, 'e2', 'e5')
  await pull(page, 'd7', 'd5')
  await passing.getByRole('radio', { name: 'd6' }).click()
  await expect(fen(page)).toHaveValue('rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 1')
  await page.getByRole('radiogroup', { name: 'Чей ход' }).getByRole('radio', { name: 'Чёрные' }).click()
  await expect(passing).toHaveCount(0)
})

test('FEN можно вставить, а с ошибкой доска не меняется', async ({ page }) => {
  const position = 'r3k2r/8/8/3pP3/8/8/8/R3K2R b Kq - 0 1'
  await flip(page).click()
  await fen(page).fill(position)
  await expect(page.getByRole('radiogroup', { name: 'Чей ход' }).getByRole('radio', { name: 'Чёрные' })).toBeChecked()
  await expect(castling(page, 'Белые, O-O-O')).not.toBeChecked()
  await expect(page.locator('.cell').first()).toHaveAccessibleName('h1, Ладья, белые')

  await fen(page).fill('привет')
  await expect(page.getByText('Это не FEN')).toBeVisible()
  await expect(page.locator('.cell').first()).toHaveAccessibleName('h1, Ладья, белые')
  await fen(page).blur()
  await expect(fen(page)).toHaveValue(position)

  // Поле в фокусе, а доску меняют мышью: в поле должна быть новая позиция
  await fen(page).fill(`${position} `)
  await drag(page, await at(page, 'd5', 'b'), await at(page, 'd4', 'b'))
  await expect(fen(page)).toHaveValue('r3k2r/8/8/4P3/3p4/8/8/R3K2R b Kq - 0 1')
  await page.getByRole('button', { name: 'Скопировать FEN' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('r3k2r/8/8/4P3/3p4/8/8/R3K2R b Kq - 0 1')
})

test('скриншот: «Внизу» меняет имена клеток, а переворот нет', async ({ page }) => {
  await pull(page, 'e2', 'e4')
  const picture = (await page.locator('.board').screenshot()).toString('base64')
  await page.evaluate((base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const clipboardData = new DataTransfer()
    clipboardData.items.add(new File([bytes], 'board.png', { type: 'image/png' }))
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  }, picture)
  await expect(page.getByRole('heading', { name: 'Проверьте позицию' })).toBeVisible({ timeout: 20_000 })
  const position = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1'
  await expect(fen(page)).toHaveValue(position)

  await flip(page).click()
  await expect(fen(page)).toHaveValue(position)
  await flip(page).click()
  await bottom(page, 'Чёрные').click()
  await expect(fen(page)).toHaveValue('RNBKQBNR/PPP1PPPP/8/3P4/8/8/pppppppp/rnbkqbnr w - - 0 1')
  await page.getByRole('button', { name: 'Как на картинке' }).click()
  await expect(fen(page)).toHaveValue(position)
})
