import { readFile } from 'node:fs/promises'
import { click, expect, openGame, pull, test } from './board.ts'

const PGN = `[White "Белов"]
[Black "Чернов"]
[Result "1-0"]
[Date "2026.12.28"]

1. e4 {[%clk 0:03:00]} e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`

test('партия: анализ, свой вариант, рисунки и PGN с разбором', async ({ page }) => {
  test.setTimeout(90_000)
  await openGame(page, PGN)
  const drawn = page.locator('.drawn')

  // Рисовать можно, не дожидаясь анализа
  await pull(page, 'g1', 'f3', { button: 'right' })
  await expect(drawn).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Разобрать ошибки' })).toBeVisible({ timeout: 60_000 })
  await expect(drawn).toHaveCount(1)

  // Лучший ход показан стрелкой: после мата её нет, после ошибки она зелёная, после обычного хода синяя
  const engine = page.locator('.arrow.engine')
  const better = page.locator('.arrow.better')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('.note-title')).toContainText('f7#')
  await expect(engine).toHaveCount(0)
  await page.keyboard.press('ArrowLeft')
  await expect(better).toHaveCount(1)
  await expect(engine).toHaveCount(0)
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowRight')
  await expect(engine).toHaveCount(1)
  await expect(better).toHaveCount(0)
  await page.locator('.engine .switch').click()
  await expect(engine).toHaveCount(0)
  await page.locator('.engine .switch').click()
  await expect(engine).toHaveCount(1)

  // Вместо 1…e5
  await pull(page, 'c7', 'c5')
  await expect(page.locator('.branch')).toContainText('c5')
  await click(page, 'c5', { button: 'right' })

  // Рисунки и вариант переживают перезагрузку
  await page.reload()
  await expect(drawn).toHaveCount(1)
  await page.getByRole('tab', { name: 'Ходы' }).click()
  await page.locator('.branch').getByRole('button', { name: 'c5' }).click()
  await expect(page.locator('.square.drawn.red')).toHaveCount(1)

  await page.getByRole('tab', { name: 'Отчёт' }).click()
  await expect(page.getByRole('link', { name: 'Тренировать этот дебют' })).toHaveAttribute('href', "#/openings/Bishop's%20Opening")
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Скачать PGN' }).click()])
  expect(file.suggestedFilename()).toBe('Белов – Чернов, 2026.12.28.pgn')
  const pgn = await readFile(await file.path(), 'utf8')
  expect(pgn).toContain('[White "Белов"]')
  expect(pgn).toMatch(/1\. e4 \{\[%eval -?\d\.\d\d\] \[%clk 0:03:00\]\} 1\.\.\. e5 \{\[%eval -?\d\.\d\d\]\} \(1\.\.\. c5\) 2\. Bc4/)
  expect(pgn).toMatch(/3\.\.\. Nf6 \$4 \{\[%eval #1\]\} 4\. Qxf7# 1-0\n$/)

  // Работа над ошибками: 3…Nf6 разрешает мат
  await page.getByRole('tab', { name: 'Работа над ошибками' }).click()
  await page.getByRole('radio', { name: 'Чёрные' }).click()
  await expect(drawn).toHaveCount(0)
  await page.getByRole('button', { name: 'Показать ход' }).click()
  await expect(page.getByText('Лучший ход:')).toBeVisible()
})
