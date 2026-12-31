import { MAC_APP } from '../links'

/** In a tab of its own, which closes by itself: an error page must not replace this one while a record plays. */
export function downloadMacApp(): void {
  const link = document.createElement('a')
  Object.assign(link, { href: MAC_APP, target: '_blank', rel: 'noopener noreferrer' })
  link.click()
}
