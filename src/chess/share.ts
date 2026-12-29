import { Chess, DEFAULT_POSITION } from 'chess.js'
import { describeLine, parseUci } from './notation.ts'
import { parseGame } from './pgn.ts'
import type { Color, Game, PositionEval, Score } from './types.ts'

/*
  Разбор целиком помещается в ссылку: сервер не нужен, и ссылка не устаревает.
  Байты: версия, длина шапки, шапка в JSON, ходы, оценки. Всё сжато и записано в base64url.
  Вторая линия движка хранится без продолжения, а первая — ровно до той длины, по которой строятся пояснения.
*/
const VERSION = 1
const PV = 8
/** С этого числа начинаются маты: 31000 + число ходов */
const MATE = 31_000
const PROMOTIONS = ['', 'q', 'r', 'b', 'n']
const FILES = 'abcdefgh'

export interface Shared {
  game: Game
  evals: PositionEval[]
  /** С чьей стороны смотреть */
  side: Color
}

type Head = [white: string, black: string, whiteElo: string, blackElo: string, result: string, date: string, timeControl: string, fen: string, side: Color]

class Writer {
  bytes: number[] = []
  byte(n: number) { this.bytes.push(n & 255) }
  int16(n: number) { this.byte(n >> 8); this.byte(n) }
  move(uci: string) {
    const square = (at: number) => FILES.indexOf(uci[at]) + (+uci[at + 1] - 1) * 8
    this.int16((PROMOTIONS.indexOf(uci[4] ?? '') << 12) | (square(0) << 6) | square(2))
  }
  score(score: Score) {
    if ('cp' in score) this.int16(Math.max(1 - MATE, Math.min(MATE - 1, score.cp)))
    else this.int16((MATE + Math.min(score.mate, 1000)) * (score.by === 'w' ? 1 : -1))
  }
}

class Reader {
  private at = 0
  private bytes: Uint8Array
  constructor(bytes: Uint8Array) { this.bytes = bytes }
  byte(): number {
    if (this.at >= this.bytes.length) throw new Error('Ссылка обрезана')
    return this.bytes[this.at++]
  }
  uint16() { return (this.byte() << 8) | this.byte() }
  text(length: number) {
    if (this.at + length > this.bytes.length) throw new Error('Ссылка обрезана')
    return new TextDecoder().decode(this.bytes.subarray(this.at, (this.at += length)))
  }
  move(): string {
    const n = this.uint16()
    const square = (s: number) => FILES[s & 7] + ((s >> 3) + 1)
    return square((n >> 6) & 63) + square(n & 63) + (PROMOTIONS[n >> 12] ?? '')
  }
  score(): Score {
    const n = (this.uint16() << 16) >> 16
    return Math.abs(n) < MATE ? { cp: n } : { mate: Math.abs(n) - MATE, by: n > 0 ? 'w' : 'b' }
  }
}

const through = async (bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer())

export async function encodeReview(game: Game, evals: PositionEval[], side: Color): Promise<string> {
  const head: Head = [
    game.white, game.black, game.whiteElo ?? '', game.blackElo ?? '', game.result, game.date ?? '', game.timeControl ?? '',
    game.startFen === DEFAULT_POSITION ? '' : game.startFen, side,
  ]
  const text = new TextEncoder().encode(JSON.stringify(head))
  const w = new Writer()
  w.byte(VERSION)
  w.int16(text.length)
  text.forEach((b) => w.byte(b))
  w.int16(game.plies.length)
  game.plies.forEach((p) => w.move(p.uci))
  for (const { depth, lines: [first, second] } of evals) {
    const pv = first.pv.slice(0, PV)
    w.byte(depth)
    w.byte(pv.length | (second ? 128 : 0))
    w.score(first.score)
    pv.forEach((uci) => w.move(uci))
    if (second) {
      w.score(second.score)
      w.move(second.pv[0])
    }
  }
  const packed = await through(new Uint8Array(w.bytes), new CompressionStream('deflate-raw'))
  return btoa(Array.from(packed, (b) => String.fromCharCode(b)).join('')).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

/** Ссылку мог испортить кто угодно: всё, что из неё пришло, проверяем. Бросает ошибку, если разбор не собрать. */
export async function decodeReview(data: string): Promise<Shared> {
  const packed = Uint8Array.from(atob(data.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
  const r = new Reader(await through(packed, new DecompressionStream('deflate-raw')))
  if (r.byte() !== VERSION) throw new Error('Неизвестная версия ссылки')
  const [white, black, whiteElo, blackElo, result, date, timeControl, fen, side] = (JSON.parse(r.text(r.uint16())) as Head).map(String) as Head

  const chess = new Chess(fen || DEFAULT_POSITION)
  const tags = { Event: 'Blunderlab', Date: date, White: white, Black: black, WhiteElo: whiteElo, BlackElo: blackElo, TimeControl: timeControl, Result: result }
  const clean = (value: string) => value.replace(/["\\\]\r\n]/g, ' ').trim()
  for (const [tag, value] of Object.entries(tags)) if (clean(value)) chess.setHeader(tag, clean(value))
  for (let left = r.uint16(); left > 0; left--) chess.move(parseUci(r.move()))
  const game = parseGame(chess.pgn())

  const evals = [game.startFen, ...game.plies.map((p) => p.after)].map((at): PositionEval => {
    const depth = r.byte()
    const flags = r.byte()
    const legal = (moves: string[]) => describeLine(at, moves).map((m) => m.uci)
    const score = r.score()
    const pv = legal(Array.from({ length: flags & 127 }, () => r.move()))
    if (!pv.length && new Chess(at).moves().length && !new Chess(at).isInsufficientMaterial()) throw new Error('В ссылке нет хода движка')
    const lines = [{ score, pv }]
    if (flags & 128) lines.push({ score: r.score(), pv: legal([r.move()]) })
    return { depth, lines }
  })
  return { game, evals, side: side === 'b' ? 'b' : 'w' }
}
