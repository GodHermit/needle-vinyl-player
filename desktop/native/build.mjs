// Compiles the audio engine. Node-API keeps its interface, so it does not depend on the version of Electron.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))

/** `output`: where the .node file goes. */
export const buildNative = (output) => compile(['addon.mm', 'mac/hardware.mm', 'mac/spatial.mm', 'mac/streams.mm'].map(here), output)

export function compile(sources, output) {
  mkdirSync(dirname(output), { recursive: true })
  const frameworks = ['Foundation', 'CoreAudio', 'AudioToolbox', 'AVFoundation', 'CoreMedia', 'MediaPlayer'].flatMap((name) => ['-framework', name])
  const headers = ['node-addon-api', 'node-api-headers/include'].flatMap((path) => ['-isystem', here(`../node_modules/${path}`)])
  // prettier-ignore
  const flags = ['-std=c++20', '-O2', '-Wall', '-Wextra', '-Wno-unused-parameter', '-fobjc-arc', '-arch', 'arm64', '-mmacosx-version-min=13.0',
    '-bundle', '-undefined', 'dynamic_lookup', '-DNAPI_VERSION=9', '-DNAPI_CPP_EXCEPTIONS']
  execFileSync('clang++', [...flags, ...headers, ...sources, ...frameworks, '-o', output], { stdio: 'inherit' })
}
