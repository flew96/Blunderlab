import type { Skill } from './uci.ts'

/** Слабее 1320 движок играть не умеет, поэтому на лёгком уровне он ещё и видит недалеко. */
export const LEVELS = {
  easy: { elo: 1320, depth: 3, time: 300 },
  medium: { elo: 1700, time: 400 },
  hard: { elo: 2300, time: 600 },
  max: { time: 1200 },
} satisfies Record<string, Skill>

export type Level = keyof typeof LEVELS
