import type { ReactNode } from 'react'
import { DocsNav } from './docs-nav'
import { SiteFooter } from './site-footer'
import { SiteHeader } from './site-header'

const CONTACT_EMAIL = 'barry@dispatchlet.com'
/** The site's share card, the same one the landing page uses. */
const OG_IMAGE = 'https://dispatchlet.com/og.png?v=5'

/** Head tags for a legal page, so both pages are described and indexed the same way. */
export function legalHead(
  title: string,
  description: string,
  path: string,
  type: 'website' | 'article' = 'website',
) {
  const url = `https://dispatchlet.com${path}`
  return {
    meta: [
      { title: `${title} | Dispatchlet` },
      { name: 'description', content: description },
      { name: 'robots', content: 'index, follow' },
      { property: 'og:title', content: `${title} | Dispatchlet` },
      { property: 'og:description', content: description },
      { property: 'og:url', content: url },
      { property: 'og:type', content: type },
      { property: 'og:site_name', content: 'Dispatchlet' },
      { property: 'og:image', content: OG_IMAGE },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:site', content: '@barrymdoyle' },
      { name: 'twitter:title', content: `${title} | Dispatchlet` },
      { name: 'twitter:description', content: description },
      { name: 'twitter:image', content: OG_IMAGE },
    ],
    links: [{ rel: 'canonical', href: url }],
  }
}

export function LegalPage({
  title,
  updated,
  published,
  docs,
  section,
  children,
}: {
  title: string
  /** A docs page's own path: the page gets the docs navigation beside it. */
  docs?: string
  /** Which part of the site the page is in, for the header. */
  section?: 'docs' | 'blog'
  /** Policies and docs say when they last changed; a blog post says when it went up. */
  updated?: string
  published?: string
  children: ReactNode
}) {
  const main = (
    <main id="main-content" tabIndex={-1} className="legal-main">
      <h1>{title}</h1>
      <p className="legal-updated">
        {published ? `Published ${published} by Barry Michael Doyle.` : `Last updated ${updated}.`}
      </p>
      {children}
    </main>
  )
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <SiteHeader section={docs ? 'docs' : section} />
      {docs ? (
        <div className="docs-layout">
          <DocsNav current={docs} />
          {main}
        </div>
      ) : (
        main
      )}
      <SiteFooter />
    </div>
  )
}

export function Contact() {
  return <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
}
