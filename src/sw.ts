import { clientsClaim } from 'workbox-core'
import { matchPrecache, precacheAndRoute } from 'workbox-precaching'
import type { PrecacheEntry } from 'workbox-precaching'
import { createPartialResponse } from 'workbox-range-requests'
import { registerRoute } from 'workbox-routing'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: PrecacheEntry[] }

// Media elements ask for a file in pieces, and Safari plays nothing if it gets the whole file instead.
registerRoute(
  ({ request, sameOrigin }) => sameOrigin && request.headers.has('range'),
  async ({ request }) => {
    const file = await matchPrecache(request)
    return file ? createPartialResponse(request, file) : fetch(request)
  },
)

// The build fills in the list of files: the whole app, stored on the first visit.
precacheAndRoute(self.__WB_MANIFEST)

// Also look after the page of the first visit, so that an update waits for that one too.
clientsClaim()

// A new version waits until the user asks for it.
self.addEventListener('message', ({ data }) => {
  if (data?.type === 'SKIP_WAITING') void self.skipWaiting()
})
