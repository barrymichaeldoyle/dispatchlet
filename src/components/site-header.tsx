import { BufferMark } from './brand-icons'
import { ThemeToggle } from './theme-toggle'
import { Wordmark } from './wordmark'

/** The public site's sections, the same on every page. */
const LINKS = [
  { href: '/#run', label: 'How it works' },
  { href: '/#pricing', label: 'Pricing' },
  { href: '/#developers', label: 'For developers' },
  { href: '/docs', label: 'Docs', section: 'docs' },
  { href: '/blog', label: 'Blog', section: 'blog' },
] as const

/**
 * The header every public page shares: the wordmark home, the site's sections, the theme and
 * sign-in. On the landing page, once the hero's button has scrolled away, sign-in becomes it.
 */
export function SiteHeader({
  section,
  start = false,
  home = false,
}: {
  /** Which section the page belongs to, so its link is marked as current. */
  section?: 'docs' | 'blog'
  /** Offer "Continue with Buffer" in place of "Sign in". */
  start?: boolean
  /** On the home page itself the wordmark is not a link. */
  home?: boolean
}) {
  return (
    <header className="landing-header">
      <div className="landing-header-inner">
        {home ? (
          <Wordmark size="md" />
        ) : (
          <a href="/" className="legal-home" aria-label="Dispatchlet home">
            <Wordmark size="md" />
          </a>
        )}
        <nav className="landing-nav" aria-label="Site">
          {LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              aria-current={'section' in link && link.section === section ? 'page' : undefined}
            >
              {link.label}
            </a>
          ))}
        </nav>
        <div className="landing-header-actions">
          <ThemeToggle name="theme" />
          <a href="/app?signin" className="landing-signin" data-start={start ? 'true' : undefined}>
            {start ? (
              <>
                <BufferMark size={14} />
                <span>
                  Continue<span className="landing-signin-long"> with Buffer</span>
                </span>
              </>
            ) : (
              'Sign in'
            )}
          </a>
        </div>
      </div>
    </header>
  )
}
