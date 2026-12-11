import { useCallback, useEffect, useState } from 'react'

/** Every docs page, in reading order. */
const DOCS_PAGES = [
  { path: '/docs', label: 'How it works' },
  { path: '/docs/api', label: 'The API' },
  { path: '/docs/webhooks', label: 'Webhooks' },
  { path: '/docs/hooks', label: 'Inbound hooks' },
  { path: '/docs/mcp', label: 'MCP server' },
] as const

type Heading = { id: string; text: string }

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/**
 * The page's sections, read from its h2s once it has rendered. Each heading gets an id from its
 * words, so sections can be linked to, and the one being read is tracked as you scroll.
 */
function useSections(): { headings: Heading[]; active: string | null } {
  const [headings, setHeadings] = useState<Heading[]>([])
  const [active, setActive] = useState<string | null>(null)
  useEffect(() => {
    const nodes = [...document.querySelectorAll<HTMLHeadingElement>('#main-content > h2')]
    const found = nodes.map((node) => {
      if (!node.id) node.id = slug(node.textContent ?? '')
      return { id: node.id, text: node.textContent ?? '' }
    })
    // Read once the page has painted, so the list matches what is on screen.
    const frame = requestAnimationFrame(() => setHeadings(found))
    // The section being read is the last heading that has passed the top third of the screen.
    const observer = new IntersectionObserver(
      () => {
        const line = window.innerHeight / 3
        let current: string | null = found[0]?.id ?? null
        for (const node of nodes) if (node.getBoundingClientRect().top < line) current = node.id
        setActive(current)
      },
      { rootMargin: '0px 0px -60% 0px', threshold: [0, 1] },
    )
    for (const node of nodes) observer.observe(node)
    // A heading linked to directly (#tokens) only gets its id here, so scroll to it now.
    const target = window.location.hash.slice(1)
    if (target) document.getElementById(target)?.scrollIntoView()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [])
  return { headings, active }
}

/** The docs' own navigation: every docs page, then the sections of this one. */
export function DocsNav({ current }: { current: string }) {
  const { headings, active } = useSections()
  // Open beside the page on a wide screen; folded above it on a narrow one, so the page leads.
  const toc = useCallback((details: HTMLDetailsElement | null) => {
    if (details && window.matchMedia('(max-width: 900px)').matches) details.open = false
  }, [])
  return (
    <nav className="docs-nav" aria-label="Docs">
      <p className="docs-nav-label">Docs</p>
      <ul className="docs-nav-pages">
        {DOCS_PAGES.map((page) => (
          <li key={page.path}>
            <a href={page.path} aria-current={page.path === current ? 'page' : undefined}>
              {page.label}
            </a>
          </li>
        ))}
      </ul>
      {headings.length > 1 ? (
        <details ref={toc} className="docs-nav-toc" open>
          <summary className="docs-nav-label">On this page</summary>
          <ul>
            {headings.map((heading) => (
              <li key={heading.id}>
                <a
                  href={`#${heading.id}`}
                  aria-current={heading.id === active ? 'location' : undefined}
                >
                  {heading.text}
                </a>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </nav>
  )
}
