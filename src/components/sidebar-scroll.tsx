import { useEffect, useRef, useState, type ReactNode } from 'react'

/** An always-visible scroll thumb, including on systems that hide native scrollbars. */
export function SidebarScroll({ label, children }: { label: string; children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const [metrics, setMetrics] = useState({ height: 0, total: 0, top: 0 })
  useEffect(() => {
    const el = viewport.current!
    const measure = () =>
      setMetrics({ height: el.clientHeight, total: el.scrollHeight, top: el.scrollTop })
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    observer.observe(content.current!)
    el.addEventListener('scroll', measure, { passive: true })
    measure()
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', measure)
    }
  }, [])
  const overflow = metrics.total > metrics.height
  const thumbHeight = Math.max(24, (metrics.height * metrics.height) / Math.max(metrics.total, 1))
  const travel = Math.max(0, metrics.height - thumbHeight)
  const range = Math.max(1, metrics.total - metrics.height)
  const thumbTop = (metrics.top / range) * travel
  const drag = useRef<{ y: number; top: number } | null>(null)
  return (
    <div className="sidebar-scroll" data-overflow={overflow}>
      <div
        className="sidebar-scroll-viewport"
        ref={viewport}
        tabIndex={overflow ? 0 : undefined}
        role="region"
        aria-label={label}
      >
        <div ref={content}>{children}</div>
      </div>
      {overflow ? (
        <div
          className="sidebar-scroll-track"
          aria-hidden="true"
          onPointerDown={(event) => {
            if (event.button !== 0 || !viewport.current) return
            event.preventDefault()
            const track = event.currentTarget
            const y = event.clientY - track.getBoundingClientRect().top
            if (y < thumbTop || y > thumbTop + thumbHeight) {
              viewport.current.scrollTop = ((y - thumbHeight / 2) / Math.max(travel, 1)) * range
            }
            drag.current = { y: event.clientY, top: viewport.current.scrollTop }
            track.setPointerCapture(event.pointerId)
          }}
          onPointerMove={(event) => {
            if (!drag.current || !viewport.current) return
            viewport.current.scrollTop =
              drag.current.top + ((event.clientY - drag.current.y) / Math.max(travel, 1)) * range
          }}
          onPointerUp={() => {
            drag.current = null
          }}
          onPointerCancel={() => {
            drag.current = null
          }}
          onLostPointerCapture={() => {
            drag.current = null
          }}
        >
          <div className="sidebar-scroll-thumb" style={{ height: thumbHeight, top: thumbTop }} />
        </div>
      ) : null}
    </div>
  )
}
