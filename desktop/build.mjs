// Builds everything the Mac app consists of into desktop/dist/.
import { execFileSync } from 'node:child_process'
import { cpSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))

rmSync(here('dist'), { recursive: true, force: true })

// The page: the same app as on the web, in its desktop variant.
execFileSync('yarn', ['-s', 'build:desktop'], { cwd: here('..'), stdio: ['ignore', 'ignore', 'inherit'] })
cpSync(here('../dist-desktop'), here('dist/page'), { recursive: true })

await build({
  entryPoints: { main: here('main/index.ts'), preload: here('preload/index.ts') },
  outdir: here('dist'),
  outExtension: { '.js': '.cjs' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  external: ['electron'],
  logLevel: 'warning',
})
