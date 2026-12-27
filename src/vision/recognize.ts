import { ImportError } from '../chess/pgn.ts'
import type { Recognition, Reply } from './worker.ts'

export type { Recognition }

let worker: Worker | null = null
let lastId = 0

/** Воркер с нейросетью создаётся при первой картинке и остаётся тёплым для следующих. */
export function recognizeImage(image: Blob, onStage: (stage: 'model' | 'image') => void): Promise<Recognition> {
  worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const current = worker
  const id = ++lastId
  return new Promise((resolve, reject) => {
    const finish = (settle: () => void) => {
      current.removeEventListener('message', onMessage)
      current.removeEventListener('error', onError)
      settle()
    }
    const onMessage = ({ data }: MessageEvent<Reply>) => {
      if (data.id !== id) return
      if ('stage' in data) onStage(data.stage)
      else if ('result' in data) finish(() => resolve(data.result))
      else finish(() => reject(data.error === 'image' ? new ImportError('badImage') : new ImportError('network', 'Blunderlab')))
    }
    const onError = () => {
      worker = null
      finish(() => reject(new ImportError('network', 'Blunderlab')))
    }
    current.addEventListener('message', onMessage)
    current.addEventListener('error', onError)
    current.postMessage({ id, image, model: new URL('vision/squarenet.onnx', document.baseURI).href })
  })
}
