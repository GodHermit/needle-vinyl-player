import { net, protocol } from 'electron'
import type { CustomScheme } from 'electron'
import { join, normalize, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

/** Not file://, where neither the page's security policy nor its audio worklet would work. */
export const PAGE = 'app://needle/'

export const SCHEME: CustomScheme = {
  scheme: 'app',
  // `stream` is for the silent sound behind the media keys.
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true },
}

const ROOT = join(__dirname, 'page')

export function servePage(): void {
  protocol.handle('app', async (request) => {
    const { host, pathname } = new URL(request.url)
    const file = normalize(join(ROOT, decodeURIComponent(pathname === '/' ? '/index.html' : pathname)))
    if (host !== 'needle' || !file.startsWith(ROOT + sep)) return new Response(null, { status: 404 })
    return net
      .fetch(pathToFileURL(file).href, { headers: request.headers })
      .catch(() => new Response(null, { status: 404 }))
  })
}
