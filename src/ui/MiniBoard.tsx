import type { Category, Color } from '../chess/types.ts'
import { Badge } from './Badge.tsx'
import { pieceUrl } from './pieces.ts'
import { Squares } from './Squares.tsx'

interface Props {
  fen: string
  orientation: Color
  mark?: { square: string; category: Category }
}

export function MiniBoard({ fen, orientation, mark }: Props) {
  const place = (file: number, row: number) => (orientation === 'w' ? [file, row] : [7 - file, 7 - row])
  const at = ([x, y]: number[]) => ({ left: `${x * 12.5}%`, top: `${y * 12.5}%` })
  const pieces = fen.split(' ')[0].split('/').flatMap((rank, row) => {
    let file = 0
    return [...rank].flatMap((c) => {
      if (c >= '1' && c <= '8') {
        file += +c
        return []
      }
      return [{ letter: c, at: place(file++, row) }]
    })
  })
  const marked = mark && place('abcdefgh'.indexOf(mark.square[0]), 8 - +mark.square[1])
  return (
    <span className="mini-board" aria-hidden="true">
      <Squares />
      {marked && <i className={`mini-mark cat-${mark.category}`} style={at(marked)} />}
      {pieces.map((p) => <img key={p.at.join()} src={pieceUrl(p.letter)} alt="" loading="lazy" style={at(p.at)} />)}
      {marked && <span className="mini-badge"><Badge category={mark.category} /></span>}
    </span>
  )
}
