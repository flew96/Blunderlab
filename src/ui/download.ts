/** Сохраняет текст файлом. Знаки, которых не бывает в именах файлов, убирает. */
export function downloadPgn(name: string, pgn: string) {
  const url = URL.createObjectURL(new Blob([pgn], { type: 'application/x-chess-pgn' }))
  Object.assign(document.createElement('a'), { href: url, download: `${name.replace(/[\\/:*?"<>|]/g, '').trim()}.pgn` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
