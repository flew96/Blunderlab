import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { Engine } from '../src/engine/uci.ts'

const enginePath = createRequire(import.meta.url).resolve('stockfish/bin/stockfish-19-lite-single.js')

/** Тот же движок, что на сайте, но в отдельном процессе Node: для тестов и сборки примеров. */
export function createNodeEngine(): Engine {
  const child = spawn(process.execPath, [enginePath], { stdio: ['pipe', 'pipe', 'ignore'] })
  return new Engine({
    send: (c) => void child.stdin.write(c + '\n'),
    onLine: (handler) => {
      let buffer = ''
      child.stdout.on('data', (chunk) => {
        buffer += chunk
        const lines = buffer.split('\n')
        buffer = lines.pop()!
        for (const line of lines) handler(line.trim())
      })
    },
    onError: (handler) => void child.on('error', handler),
    close: () => void child.kill(),
  })
}
