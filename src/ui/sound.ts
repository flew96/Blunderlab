import { useState } from 'react'
import { read, write } from '../store/storage.ts'

let context: AudioContext | undefined
let noise: AudioBuffer | undefined

const soundOn = () => read<boolean>('sound') !== false

/** Стук дерева о дерево: короткий шорох и низкий тон, который быстро гаснет. */
function knock(audio: AudioContext, at: number, tone: number, volume: number) {
  if (!noise) {
    noise = audio.createBuffer(1, audio.sampleRate * 0.03, audio.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3
  }
  const fade = (peak: number, seconds: number) => {
    const gain = audio.createGain()
    gain.gain.setValueAtTime(peak, at)
    gain.gain.exponentialRampToValueAtTime(0.001, at + seconds)
    gain.connect(audio.destination)
    return gain
  }
  const click = audio.createBufferSource()
  click.buffer = noise
  const filter = audio.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = tone * 8
  click.connect(filter).connect(fade(volume, 0.03))
  click.start(at)

  const body = audio.createOscillator()
  body.frequency.setValueAtTime(tone, at)
  body.frequency.exponentialRampToValueAtTime(tone * 0.6, at + 0.08)
  body.connect(fade(volume * 0.7, 0.09))
  body.start(at)
  body.stop(at + 0.1)
}

/** Звук хода. Взятие громче: фигура сначала сбивает другую, потом встаёт. */
export function playMove(capture: boolean) {
  // До первого нажатия браузер звук не пускает и копит его, а потом играет всё разом.
  if (!soundOn() || !navigator.userActivation?.hasBeenActive) return
  context ??= new AudioContext()
  if (context.state === 'suspended') void context.resume()
  const now = context.currentTime
  if (!capture) return knock(context, now, 210, 0.4)
  knock(context, now, 330, 0.45)
  knock(context, now + 0.05, 190, 0.55)
}

export function useSound(): [boolean, () => void] {
  const [on, setOn] = useState(soundOn)
  return [on, () => {
    write('sound', !on)
    setOn(!on)
    if (!on) playMove(false)
  }]
}
