import { defineConfig } from '@playwright/test'

const url = 'http://localhost:4179'

/** Тесты интерфейса: собранный сайт в настоящем Chrome с настоящей мышью. Браузер берётся установленный, отдельный не нужен. */
export default defineConfig({
  testDir: 'tests/ui',
  testMatch: '*.ui.ts',
  fullyParallel: true,
  // В каждом окне считает движок: слишком много окон мешают друг другу
  workers: process.env.CI ? 2 : 4,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: url,
    channel: 'chrome',
    locale: 'ru-RU',
    actionTimeout: 10_000,
    viewport: { width: 1400, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
    trace: 'on-first-retry',
  },
  webServer: { command: 'npx vite preview --port 4179 --strictPort', url },
})
