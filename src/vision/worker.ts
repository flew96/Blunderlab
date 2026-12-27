// Скриншот → доска → 64 клетки → фигуры. Перенос docs/recognize.js из img2fen.
import * as ort from 'onnxruntime-web/wasm'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { CLASSES } from '../chess/position.ts'
import { findBoard, rgbaToRgb, splitSquares, type Box, type RgbImage } from './detect.js'

export interface Recognition {
  /** 8×8 букв FEN так, как они видны на картинке */
  picture: string[][]
  confidence: number[][]
  boardFound: boolean
  /** Вырезанная доска, чтобы сверить её с результатом */
  crop: Blob
}

export type Reply = { id: number; stage: 'model' | 'image' } | { id: number; result: Recognition } | { id: number; error: 'image' | 'model' }

const TILE = 64

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href }

let session: Promise<ort.InferenceSession> | null = null

function mirrored(tiles: Float32Array): Float32Array {
  const out = new Float32Array(tiles.length)
  for (let o = 0; o < tiles.length; o += TILE) {
    for (let x = 0; x < TILE; x++) out[o + x] = tiles[o + TILE - 1 - x]
  }
  return out
}

interface Reading {
  box: Box
  picture: string[][]
  confidence: number[][]
}

async function readBoard(model: ort.InferenceSession, rgb: RgbImage, box: Box): Promise<Reading> {
  // Каждую клетку показываем сети дважды, прямо и в зеркале, и усредняем ответ.
  const tiles = splitSquares(rgb, box, TILE)
  const both = new Float32Array(tiles.length * 2)
  both.set(tiles, 0)
  both.set(mirrored(tiles), tiles.length)
  const { logits } = await model.run({ tiles: new ort.Tensor('float32', both, [128, 3, TILE, TILE]) })
  const values = logits.data as Float32Array
  const k = CLASSES.length
  const picture: string[][] = []
  const confidence: number[][] = []
  for (let r = 0; r < 8; r++) {
    picture.push([])
    confidence.push([])
    for (let c = 0; c < 8; c++) {
      const i = r * 8 + c
      const z = CLASSES.map((_, j) => (values[i * k + j] + values[(64 + i) * k + j]) / 2)
      const max = Math.max(...z)
      picture[r].push(CLASSES[z.indexOf(max)])
      confidence[r].push(1 / z.reduce((sum, v) => sum + Math.exp(v - max), 0))
    }
  }
  return { box, picture, confidence }
}

/** Доля клеток, в которых сеть уверена. */
const certainty = (reading: Reading) => reading.confidence.flat().filter((p) => p >= 0.8).length / 64

function erased(rgb: RgbImage, [x0, y0, x1, y1]: Box): RgbImage {
  const data = rgb.data.slice()
  for (let y = Math.max(0, y0); y < Math.min(rgb.height, y1); y++) {
    data.fill(128, (y * rgb.width + Math.max(0, x0)) * 3, (y * rgb.width + Math.min(rgb.width, x1)) * 3)
  }
  return { ...rgb, data }
}

/**
 * За доску можно принять любую ровную сетку, например график или таблицу. Тогда сеть не узнаёт
 * почти ни одной клетки: закрашиваем эту полосу и ищем ещё раз.
 */
async function locate(model: ort.InferenceSession, rgb: RgbImage): Promise<Reading | null> {
  const first = findBoard(rgb)
  if (!first) return null
  let best = await readBoard(model, rgb, first)
  const [x0, y0, x1, y1] = first
  const margin = 4
  const bands: Box[] = [
    [0, y0 - margin, rgb.width, y1 + margin],
    [x0 - margin, 0, x1 + margin, rgb.height],
  ]
  for (const band of bands) {
    if (certainty(best) >= 0.75) break
    const box = findBoard(erased(rgb, band))
    if (!box) continue
    const next = await readBoard(model, rgb, box)
    if (certainty(next) > certainty(best)) best = next
  }
  return best
}

async function recognize(model: ort.InferenceSession, bitmap: ImageBitmap): Promise<Recognition> {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, bitmap.width, bitmap.height)
  ctx.drawImage(bitmap, 0, 0)
  const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
  const rgb = rgbaToRgb(data, bitmap.width, bitmap.height)
  const found = await locate(model, rgb)
  const { box, picture, confidence } = found ?? (await readBoard(model, rgb, [0, 0, rgb.width, rgb.height]))

  const [x0, y0, x1, y1] = box
  const crop = new OffscreenCanvas(480, 480)
  const cropCtx = crop.getContext('2d')!
  cropCtx.imageSmoothingQuality = 'high'
  cropCtx.drawImage(bitmap, x0, y0, x1 - x0, y1 - y0, 0, 0, 480, 480)
  return { picture, confidence, boardFound: found !== null, crop: await crop.convertToBlob() }
}

self.onmessage = async (e: MessageEvent<{ id: number; image: Blob; model: string }>) => {
  const { id, image, model } = e.data
  const reply = (message: Reply) => self.postMessage(message)
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(image)
  } catch {
    return reply({ id, error: 'image' })
  }
  try {
    if (!session) reply({ id, stage: 'model' })
    session ??= ort.InferenceSession.create(model, { executionProviders: ['wasm'] })
    const ready = await session
    reply({ id, stage: 'image' })
    reply({ id, result: await recognize(ready, bitmap) })
  } catch (error) {
    console.error(error)
    session = null
    reply({ id, error: 'model' })
  } finally {
    bitmap.close()
  }
}
