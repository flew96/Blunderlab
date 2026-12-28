import { useState } from 'react'

export type Paint = 'orange' | 'red' | 'green' | 'blue'

/** Стрелка или, если from и to совпадают, отмеченное поле. Рисует пользователь правой кнопкой. */
export interface Drawing {
  from: string
  to: string
  paint: Paint
}

/** Рисунки по позициям, ключ — FEN. */
export type Drawings = Record<string, Drawing[]>

type Keys = Pick<MouseEvent, 'shiftKey' | 'altKey' | 'ctrlKey'>

/** Цвета как на Chess.com: без клавиш стрелка оранжевая, а поле красное, с Ctrl наоборот. */
export function paintOf(keys: Keys, arrow: boolean): Paint {
  if (keys.shiftKey) return 'green'
  if (keys.altKey) return 'blue'
  return keys.ctrlKey === arrow ? 'red' : 'orange'
}

/** То же самое ещё раз стирает рисунок, другой цвет перекрашивает. */
export function toggle(drawings: Drawing[], next: Drawing): Drawing[] {
  const old = drawings.find((d) => d.from === next.from && d.to === next.to)
  const rest = drawings.filter((d) => d !== old)
  return old?.paint === next.paint ? rest : [...rest, next]
}

const NONE: Drawing[] = []

/** Помнит рисунки каждой позиции. Возвращает то, что нужно доске, на которой она стоит. */
export function useDrawings(initial: Drawings = {}, onChange?: (all: Drawings) => void) {
  const [all, setAll] = useState(initial)
  return (fen: string) => ({
    drawings: all[fen] ?? NONE,
    onDraw: (next: Drawing[]) => {
      const changed = { ...all, [fen]: next }
      if (!next.length) delete changed[fen]
      setAll(changed)
      onChange?.(changed)
    },
  })
}
