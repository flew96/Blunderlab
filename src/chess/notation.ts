import { Chess } from 'chess.js'

const FIGURINE: Record<string, string> = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' }

/** Кf3 → ♘f3: фигурную запись одинаково читают на любом языке. */
export function figurine(san: string): string {
  return san.replace(/[KQRBN]/g, (c) => FIGURINE[c])
}

export function parseUci(uci: string) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] as string | undefined }
}

export interface LineMove {
  san: string
  uci: string
  fen: string
  /** «12.» перед ходом белых, «12…» если линия начинается с хода чёрных */
  prefix: string
}

export function describeLine(fen: string, pv: string[], limit = 12): LineMove[] {
  const chess = new Chess(fen)
  const out: LineMove[] = []
  for (const uci of pv.slice(0, limit)) {
    const number = chess.moveNumber()
    const white = chess.turn() === 'w'
    try {
      const move = chess.move(parseUci(uci))
      out.push({ san: move.san, uci, fen: move.after, prefix: white ? `${number}.` : out.length ? '' : `${number}…` })
    } catch {
      break
    }
  }
  return out
}

export function sanOf(fen: string, uci: string): string {
  return describeLine(fen, [uci])[0]?.san ?? uci
}
