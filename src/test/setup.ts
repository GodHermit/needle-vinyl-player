import '@testing-library/jest-dom/vitest'

// jsdom has no layout, so nothing ever changes size; the Radix slider only needs it to exist.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
