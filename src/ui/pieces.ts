const urls = import.meta.glob<string>('../pieces/*.svg', { eager: true, query: '?url', import: 'default' })

/** 'N' → белый конь, 'n' → чёрный */
export function pieceUrl(letter: string): string {
  const color = letter === letter.toUpperCase() ? 'w' : 'b'
  return urls[`../pieces/${color}${letter.toUpperCase()}.svg`]
}
