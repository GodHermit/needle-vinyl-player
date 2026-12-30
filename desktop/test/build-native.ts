import { fileURLToPath } from 'node:url'
import { buildNative } from '../native/build.mjs'

/** The tests always run against the C++ code as it is now. */
export default () => buildNative(fileURLToPath(new URL('../dist/needle.node', import.meta.url)))
