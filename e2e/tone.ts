import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { TONE_FILE } from '../playwright.config.ts'

/** Writes a stereo WAV for Chrome's fake input: 440 Hz, left at half and right at a quarter of full scale. */
export default function writeTone(): void {
  const rate = 48000
  const frames = rate * 10
  const wav = Buffer.alloc(44 + frames * 4)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + frames * 4, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(2, 22)
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 4, 28)
  wav.writeUInt16LE(4, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(frames * 4, 40)
  for (let i = 0; i < frames; i++) {
    const sample = Math.sin((2 * Math.PI * 440 * i) / rate) * 32767
    wav.writeInt16LE(Math.round(sample / 2), 44 + i * 4)
    wav.writeInt16LE(Math.round(sample / 4), 46 + i * 4)
  }
  mkdirSync(dirname(TONE_FILE), { recursive: true })
  writeFileSync(TONE_FILE, wav)
}
