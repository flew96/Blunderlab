import type { Line, PositionEval, Score } from '../chess/types.ts'

export interface Transport {
  send(command: string): void
  onLine(handler: (line: string) => void): void
  onError(handler: (error: Error) => void): void
  close(): void
}

export interface Limits {
  depth: number
  lines: number
  /** Предел на одну позицию в просмотренных движком позициях: не зависит от скорости устройства */
  nodes?: number
  /** Предел на одну позицию, мс */
  time?: number
}

/** Как играет движок-соперник. Без elo — в полную силу */
export interface Skill {
  elo?: number
  depth?: number
  /** Время на ход, мс */
  time: number
}

export interface SearchOptions {
  /** Забыть прошлые поиски: ответ зависит только от позиции, а не от того, что движок считал раньше */
  fresh?: boolean
  signal?: AbortSignal
  onUpdate?: (e: PositionEval) => void
}

export class EngineClosed extends Error {}

/** Разбирает строку `info … score … pv …`. Оценка движка — за того, чей ход, переводим на белых. */
export function parseInfo(line: string, whiteToMove: boolean): { depth: number; index: number; line: Line } | null {
  if (!line.startsWith('info ') || / (lower|upper)bound /.test(line)) return null
  const depth = line.match(/ depth (\d+)/)
  const score = line.match(/ score (cp|mate) (-?\d+)/)
  const pv = line.match(/ pv (.+)$/)
  if (!depth || !score || !pv) return null
  const value = +score[2]
  let parsed: Score
  if (score[1] === 'cp') {
    parsed = { cp: whiteToMove ? value : value === 0 ? 0 : -value }
  } else {
    parsed = { mate: Math.abs(value), by: value > 0 === whiteToMove ? 'w' : 'b' }
  }
  return {
    depth: +depth[1],
    index: +(line.match(/ multipv (\d+)/)?.[1] ?? 1) - 1,
    line: { score: parsed, pv: pv[1].trim().split(/\s+/) },
  }
}

/** Один процесс Stockfish. Поиски идут строго по очереди, новый прерывает текущий только через stop(). */
export class Engine {
  private transport: Transport
  private waiters: { test: (line: string) => boolean; done: (line: string) => void; fail: (e: Error) => void }[] = []
  private listener: ((line: string) => void) | null = null
  private queue: Promise<unknown>
  private lines = 0
  private closed = false
  private searching = false

  constructor(transport: Transport) {
    this.transport = transport
    transport.onLine((line) => {
      this.listener?.(line)
      const i = this.waiters.findIndex((w) => w.test(line))
      if (i >= 0) this.waiters.splice(i, 1)[0].done(line)
    })
    transport.onError((e) => this.fail(e))
    const ready = this.expect((l) => l === 'uciok')
    transport.send('uci')
    this.queue = ready
    ready.catch(() => {})
  }

  private expect(test: (line: string) => boolean): Promise<string> {
    if (this.closed) return Promise.reject(new EngineClosed('Движок остановлен'))
    return new Promise((done, fail) => this.waiters.push({ test, done, fail }))
  }

  private fail(error: Error) {
    this.closed = true
    for (const w of this.waiters.splice(0)) w.fail(error)
  }

  /** Отменённый поиск освобождает очередь сразу: не начинается, а если уже идёт, прерывается. */
  search(fen: string, limits: Limits, options: SearchOptions = {}): Promise<PositionEval> {
    return this.enqueue(() => this.run(fen, limits, options), options.signal)
  }

  /** Ход соперника заданной силы. Для оценок нужен другой движок: этот играет вполсилы. */
  play(fen: string, { elo, depth, time }: Skill, signal?: AbortSignal): Promise<string> {
    return this.enqueue(async () => {
      if (this.closed) throw new EngineClosed('Движок остановлен')
      this.transport.send(`setoption name UCI_LimitStrength value ${elo !== undefined}`)
      if (elo !== undefined) this.transport.send(`setoption name UCI_Elo value ${elo}`)
      this.searching = true
      const finished = this.expect((l) => l.startsWith('bestmove'))
      this.transport.send(`position fen ${fen}`)
      this.transport.send(`go${depth ? ` depth ${depth}` : ''} movetime ${time}`)
      try {
        const move = (await finished).split(' ')[1]
        if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) throw new Error('Движок не нашёл хода')
        return move
      } finally {
        this.searching = false
      }
    }, signal)
  }

  private enqueue<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const run = this.queue.then(async () => {
      signal?.throwIfAborted()
      const stop = () => this.stop()
      signal?.addEventListener('abort', stop)
      try {
        return await work()
      } finally {
        signal?.removeEventListener('abort', stop)
      }
    })
    this.queue = run.catch(() => {})
    return run
  }

  private async run(fen: string, limits: Limits, { fresh, onUpdate }: SearchOptions): Promise<PositionEval> {
    if (this.closed) throw new EngineClosed('Движок остановлен')
    if (limits.lines !== this.lines) {
      this.transport.send(`setoption name MultiPV value ${limits.lines}`)
      this.lines = limits.lines
    }
    const whiteToMove = fen.split(' ')[1] === 'w'
    let depth = 0
    let current: Line[] = []
    let complete: PositionEval | null = null
    this.listener = (raw) => {
      const info = parseInfo(raw, whiteToMove)
      if (!info) return
      if (info.depth !== depth) {
        depth = info.depth
        current = []
      }
      current[info.index] = info.line
      // Легальных ходов может быть меньше, чем запрошено линий, поэтому первая линия уже результат.
      if (current[0] && (info.index === limits.lines - 1 || !complete)) {
        complete = { depth, lines: current.filter(Boolean) }
        onUpdate?.(complete)
      }
    }
    this.searching = true
    const finished = this.expect((l) => l.startsWith('bestmove'))
    if (fresh) this.transport.send('ucinewgame')
    this.transport.send(`position fen ${fen}`)
    this.transport.send(`go depth ${limits.depth}${limits.nodes ? ` nodes ${limits.nodes}` : ''}${limits.time ? ` movetime ${limits.time}` : ''}`)
    try {
      await finished
    } finally {
      this.searching = false
      this.listener = null
    }
    if (current[0] && (!complete || depth > (complete as PositionEval).depth) && current.filter(Boolean).length >= 1) {
      const enough = !complete || current.filter(Boolean).length >= (complete as PositionEval).lines.length
      if (enough) complete = { depth, lines: current.filter(Boolean) }
    }
    if (!complete) throw new Error('Движок не вернул оценку')
    return complete
  }

  private stop() {
    if (this.searching) this.transport.send('stop')
  }

  close() {
    if (this.closed) return
    this.fail(new EngineClosed('Движок остановлен'))
    this.transport.close()
  }
}
