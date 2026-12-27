import { Engine, type Transport } from './uci.ts'

function workerTransport(): Transport {
  const worker = new Worker(new URL('engine/stockfish-19-lite-single.js', document.baseURI))
  return {
    send: (command) => worker.postMessage(command),
    onLine: (handler) => {
      worker.onmessage = (e: MessageEvent) => {
        if (typeof e.data === 'string') for (const line of e.data.split('\n')) handler(line.trim())
      }
    },
    onError: (handler) => {
      worker.onerror = (e) => handler(new Error(e.message || 'Не удалось запустить движок'))
    },
    close: () => worker.terminate(),
  }
}

export const createEngine = () => new Engine(workerTransport())

/** Сколько движков запускать параллельно: ядро оставляем интерфейсу, на телефонах бережём память. */
export function poolSize(): number {
  const cores = navigator.hardwareConcurrency || 4
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8
  const limit = memory <= 4 ? 3 : 8
  return Math.max(1, Math.min(limit, cores - 1))
}
