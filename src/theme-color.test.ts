import { describe, expect, it } from 'vitest'
import html from '../index.html?raw'
import manifest from '../public/manifest.webmanifest?raw'
import css from './index.css?raw'

describe('theme colour', () => {
  it('is the page background, so the title bar of the installed app blends with it', () => {
    const background = /--bg:\s*([^;]+);/.exec(css)?.[1]
    expect(background).toBeDefined()
    const meta = new DOMParser().parseFromString(html, 'text/html').querySelector('meta[name="theme-color"]')
    expect(meta?.getAttribute('content')).toBe(background)
    expect(JSON.parse(manifest)).toMatchObject({ theme_color: background, background_color: background })
  })

  it('is just as dark before the script has set the theme as after', () => {
    const background = (selector: string) => css.split(selector)[1]?.match(/--bg:\s*([^;]+);/)?.[1]
    expect(background(":root[data-theme='dark'] {")).toBe('#141517')
    expect(background(':root:not([data-theme]) {')).toBe('#141517')
  })
})
