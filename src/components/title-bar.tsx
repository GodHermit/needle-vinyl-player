/** The Mac app draws its own title bar, in the colour of the page. The window is moved by it. */
export function TitleBar() {
  return <div aria-hidden className="sticky top-0 z-30 h-7 bg-bg [app-region:drag]" />
}
