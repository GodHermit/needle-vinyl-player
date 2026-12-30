import '@testing-library/jest-dom/vitest'

// Nobody asks for reduced motion or a dark theme here.
globalThis.matchMedia ??= (media: string) =>
  Object.assign(new EventTarget(), { media, matches: false }) as unknown as MediaQueryList

// jsdom has no layout, so nothing ever changes size; the Radix slider only needs it to exist.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// The Radix select scrolls its options into view.
Element.prototype.scrollIntoView ??= () => {}

// jsdom cannot draw; without this it says so for every canvas.
HTMLCanvasElement.prototype.getContext = () => null
