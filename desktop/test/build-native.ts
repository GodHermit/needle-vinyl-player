import { fileURLToPath } from 'node:url'
import { buildNative, compile } from '../native/build.mjs'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/** The tests always run against the C++ code as it is now. */
export default () => {
  buildNative(here('../dist/needle.node'))
  compile([here('native/press.mm')], here('../node_modules/.tmp/press.node'))
}
