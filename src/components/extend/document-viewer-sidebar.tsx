// Thumbnail sidebar of the PDF viewer: beside the pages when there is room, over them when there is not.
import * as React from "react"

import { cn } from "cn"

/** From this viewer width on, the thumbnails push the pages instead of covering them. */
const INLINE_MIN_WIDTH = 760

export function useElementWidth<T extends HTMLElement>() {
  const ref = React.useRef<T>(null)
  const [width, setWidth] = React.useState(0)

  React.useEffect(() => {
    const element = ref.current
    if (!element) return

    const observer = new ResizeObserver(([entry]) => {
      setWidth(entry.contentRect.width)
    })

    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return [ref, width] as const
}

export function useInlineThumbnailSidebar(viewerWidth: number) {
  return viewerWidth >= INLINE_MIN_WIDTH
}

export function DocumentViewerThumbnailSidebar({
  children,
  closedInlineClassName,
  inline,
  open,
  widthClassName,
}: {
  children: React.ReactNode
  closedInlineClassName: string
  inline: boolean
  open: boolean
  widthClassName: string
}) {
  return (
    <aside
      inert={open ? undefined : ""}
      className={cn(
        "h-full shrink-0 overflow-hidden border-r bg-background transition-[margin,translate] duration-200 ease-out motion-reduce:transition-none",
        widthClassName,
        inline
          ? !open && closedInlineClassName
          : cn(
              "absolute inset-y-0 left-0 z-10",
              open ? "shadow-md" : "-translate-x-full"
            )
      )}
    >
      {children}
    </aside>
  )
}

export function DocumentViewerSidebarSkeleton({
  className,
  inline,
}: {
  className?: string
  inline: boolean
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex h-full shrink-0 flex-col items-center gap-6 border-r bg-background py-6",
        !inline && "absolute inset-y-0 left-0 z-10",
        className
      )}
    >
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          className="h-28 w-23 animate-pulse rounded-sm bg-muted motion-reduce:animate-none"
        />
      ))}
    </div>
  )
}
