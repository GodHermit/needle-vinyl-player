/** Warnings below a control. The region stays in the page so that new ones are announced. */
export function Notices({ children }: { children: string[] }) {
  return (
    <div aria-live="polite">
      {children.map((notice) => (
        <p key={notice} className="mt-2 text-sm font-medium text-fg">
          {notice}
        </p>
      ))}
    </div>
  )
}
