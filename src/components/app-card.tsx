import { Link } from '@tanstack/react-router'
import { useAction, useMutation } from 'convex/react'
import { useQuery } from 'convex-helpers/react/cache'
import { useEffect, useEffectEvent, useState } from 'react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import {
  CARD_ALIGNS,
  CARD_FONT_NAMES,
  CARD_FONTS,
  CARD_LAYOUT_NAMES,
  CARD_LAYOUTS,
  CARD_NETWORKS,
  CARD_POSITIONS,
  CARD_SIZE,
  contrast,
  designProblem,
  LIMITS,
  MAX_FACT_SLIDES,
  MAX_THEMES,
  slideCount,
  type CardAlign,
  type CardContent,
  type CardDesign,
  type CardLayout,
  type CardPosition,
  type CardStyle,
  type CardTheme,
} from '../../convex/lib/cardDesign'
import { errorText, serviceName } from '../lib/format'
import { BusyLabel } from './busy-label'

/**
 * Draws a card on the server while the inputs settle, half a second after the last change, so
 * typing does not send a render per key. The newest answer wins.
 */
function useCardImage(key: string, draw: () => Promise<ArrayBuffer | null>) {
  const [src, setSrc] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The latest inputs, read when the timer fires; only `key` decides when to draw again.
  const drawLatest = useEffectEvent(draw)
  useEffect(() => {
    if (!key) return
    const request = { live: true }
    const timer = setTimeout(() => {
      setBusy(true)
      drawLatest()
        .then((png) => {
          if (!request.live || !png) return
          setError(null)
          setSrc((old) => {
            if (old) URL.revokeObjectURL(old)
            return URL.createObjectURL(new Blob([png], { type: 'image/png' }))
          })
        })
        .catch((reason: unknown) => {
          if (request.live) setError(errorText(reason, 'The preview did not draw. Try again.'))
        })
        .finally(() => {
          if (request.live) setBusy(false)
        })
    }, 500)
    return () => {
      request.live = false
      clearTimeout(timer)
    }
  }, [key])
  return { src, busy, error }
}

function CardImage({
  src,
  busy,
  error,
  alt,
}: {
  src: string | null
  busy: boolean
  error: string | null
  alt: string
}) {
  return (
    <figure className="card-preview" aria-busy={busy}>
      {src ? (
        <img src={src} alt={alt} width={324} height={405} />
      ) : (
        <div className="card-preview-empty">{busy ? 'Drawing' : ''}</div>
      )}
      {error ? (
        <figcaption className="app-muted" role="status">
          {error}
        </figcaption>
      ) : null}
    </figure>
  )
}

const SAMPLES = [
  {
    name: 'Short',
    content: {
      label: 'Breaking',
      headline: 'Record heat hits Europe',
      highlight: '46°C',
      source: 'BBC News',
      facts: [
        'Spain recorded 46°C in Seville, its hottest June day on record.',
        'Health alerts are in force in six countries.',
      ],
    },
  },
  {
    name: 'Medium',
    content: {
      label: 'Markets',
      headline: 'Central bank holds rates as inflation cools for a third month',
      highlight: '2.1%',
      source: 'Reuters',
      facts: [
        'Inflation fell to 2.1% in May, from 2.4% in April.',
        'Seven of nine members voted to hold.',
        'Markets now expect a cut in September.',
      ],
    },
  },
  {
    name: 'Long',
    content: {
      label: 'Regulation',
      headline:
        'Regulators agree new rules for AI models, with fines of up to 7% of turnover and two years to comply',
      highlight: '7%',
      source: 'Financial Times',
      facts: [
        'Fines reach 7% of global turnover for the most serious breaches.',
        'Companies have two years to comply once the rules are published.',
        'Open models under a size threshold are exempt from most duties.',
      ],
    },
  },
] satisfies { name: string; content: CardContent }[]

const QUOTE_SAMPLE = {
  label: 'Jane Okafor',
  headline: 'We will not stop until every school has the funding it was promised.',
}

const NEW_THEME: CardTheme = {
  name: '',
  when: '',
  keywords: [],
  background: '#1a1a1a',
  text: '#ffffff',
  accent: '#e8b400',
}

const parseKeywords = (s: string) =>
  s
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean)

/** A comma-separated list that keeps what is typed until the next word. */
function KeywordInput({
  value,
  onChange,
  label,
}: {
  value: string[]
  onChange: (next: string[]) => void
  label: string
}) {
  const joined = value.join(', ')
  const [raw, setRaw] = useState(joined)
  if (parseKeywords(raw).join('\u0000') !== value.join('\u0000') && raw !== joined) setRaw(joined)
  return (
    <input
      value={raw}
      aria-label={label}
      placeholder="Leclerc, Hamilton, Maranello"
      onChange={(e) => {
        setRaw(e.target.value)
        onChange(parseKeywords(e.target.value))
      }}
    />
  )
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (next: string) => void
}) {
  const [raw, setRaw] = useState(value)
  if (raw !== value && /^#[0-9a-f]{6}$/i.test(raw) && raw.toLowerCase() !== value) setRaw(value)
  return (
    <label className="card-color">
      <span>{label}</span>
      <span className="card-color-inputs">
        <input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'}
          aria-label={`${label} colour`}
          onChange={(e) => {
            setRaw(e.target.value)
            onChange(e.target.value)
          }}
        />
        <input
          className="tabular"
          value={raw}
          aria-label={`${label} hex`}
          maxLength={7}
          onChange={(e) => {
            setRaw(e.target.value)
            const next = e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`
            if (/^#[0-9a-f]{6}$/i.test(next)) onChange(next.toLowerCase())
          }}
        />
      </span>
    </label>
  )
}

function ThemeEditor({
  theme,
  index,
  count,
  onChange,
  onRemove,
  onMakeDefault,
}: {
  theme: CardTheme
  index: number
  count: number
  onChange: (next: CardTheme) => void
  onRemove: () => void
  onMakeDefault: () => void
}) {
  const textContrast = contrast(theme.text, theme.background)
  return (
    <fieldset className="card-theme">
      <legend>
        <span className="card-theme-swatch" aria-hidden="true">
          <span style={{ background: theme.background }} />
          <span style={{ background: theme.accent }} />
          <span style={{ background: theme.text }} />
        </span>
        {theme.name || 'New theme'}
        {index === 0 ? <span className="app-muted"> · Default</span> : null}
      </legend>
      <label>
        <span>Name</span>
        <input
          value={theme.name}
          maxLength={LIMITS.themeName}
          onChange={(e) => onChange({ ...theme, name: e.target.value })}
        />
      </label>
      <div className="card-colors">
        <ColorField
          label="Background"
          value={theme.background}
          onChange={(background) => onChange({ ...theme, background })}
        />
        <ColorField
          label="Text"
          value={theme.text}
          onChange={(text) => onChange({ ...theme, text })}
        />
        <ColorField
          label="Accent"
          value={theme.accent}
          onChange={(accent) => onChange({ ...theme, accent })}
        />
      </div>
      {textContrast < 4.5 ? (
        <p className="app-muted" role="status">
          The text is hard to read on this background ({textContrast.toFixed(1)}:1). Aim for 4.5:1
          or more.
        </p>
      ) : null}
      {index === 0 ? (
        <p className="app-muted">Used when no other theme fits the story.</p>
      ) : (
        <>
          <label>
            <span>When to use it</span>
            <textarea
              rows={2}
              value={theme.when}
              maxLength={LIMITS.when}
              placeholder="Stories mainly about Ferrari, its drivers or its team principal."
              onChange={(e) => onChange({ ...theme, when: e.target.value })}
            />
          </label>
          <label>
            <span>Keywords that always choose it, separated by commas</span>
            <KeywordInput
              label="Keywords"
              value={theme.keywords}
              onChange={(keywords) => onChange({ ...theme, keywords })}
            />
          </label>
        </>
      )}
      <div className="app-form-row">
        {index > 0 ? (
          <button type="button" className="app-link" onClick={onMakeDefault}>
            Make it the default
          </button>
        ) : null}
        {count > 1 ? (
          <button type="button" className="app-link" onClick={onRemove}>
            Remove theme
          </button>
        ) : null}
      </div>
    </fieldset>
  )
}

type Automation = {
  _id: Id<'automations'>
  cardDesign: CardDesign
  cardDesignSaved: boolean
  cardLogoUrl: string | null
  cardsAllowed: boolean
  channels: { service: string }[]
}

/** Which slide of a carousel the preview shows: the headline, then each fact. */
function SlidePicker({
  name,
  count,
  slide,
  onChange,
}: {
  name: string
  count: number
  slide: number
  onChange: (slide: number) => void
}) {
  if (count < 2) return null
  return (
    <div className="card-edit-row">
      <span id={`${name}-label`}>Slide</span>
      <div className="app-field app-segments" role="radiogroup" aria-labelledby={`${name}-label`}>
        {Array.from({ length: count }, (_, i) => (
          <label key={i} className="app-radio" data-checked={slide === i}>
            <input
              type="radio"
              name={name}
              checked={slide === i}
              onChange={() => onChange(i)}
              aria-label={i === 0 ? 'Slide 1, the headline' : `Slide ${i + 1}, a fact`}
            />
            {i + 1}
          </label>
        ))}
      </div>
    </div>
  )
}

const suggestedKey = (id: string) => `dispatchlet:card-themes-suggested:${id}`

function suggestedBefore(id: string): boolean {
  try {
    return window.localStorage.getItem(suggestedKey(id)) !== null
  } catch {
    return true
  }
}

/** The Card tab: how this automation's headline cards look, with a live preview. */
export function CardDesigner({ a }: { a: Automation }) {
  const save = useMutation(api.automations.setCardDesign)
  const uploadUrl = useMutation(api.automations.cardLogoUploadUrl)
  const preview = useAction(api.buffer.designPreview)
  const suggestThemes = useAction(api.cardThemes.suggest)
  const [suggestOnOpen] = useState(() => !a.cardDesignSaved && !suggestedBefore(a._id))
  const [suggesting, setSuggesting] = useState(suggestOnOpen)
  const [suggested, setSuggested] = useState<string | null>(null)
  const [design, setDesign] = useState<CardDesign>(a.cardDesign)
  const [logoSrc, setLogoSrc] = useState<string | null>(a.cardLogoUrl)
  const [saved, setSaved] = useState(JSON.stringify(a.cardDesign))
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const [message, setMessage] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [sample, setSample] = useState(1)
  const [custom, setCustom] = useState('')
  const [previewTheme, setPreviewTheme] = useState(0)
  const [previewSlide, setPreviewSlide] = useState(0)
  const otherNetworks = CARD_NETWORKS.filter((n) => a.channels.some((c) => c.service === n))
  const dirty = JSON.stringify(design) !== saved
  const problem = designProblem(design)
  const theme = design.themes[Math.min(previewTheme, design.themes.length - 1)]!
  const base = SAMPLES[sample]!.content
  const content: CardContent = {
    ...base,
    ...(design.layout === 'quote' ? QUOTE_SAMPLE : {}),
    ...(custom.trim() ? { headline: custom.trim().slice(0, LIMITS.headline) } : {}),
    theme: theme.name,
    facts: design.carousel ? base.facts : undefined,
  }
  const slide = Math.min(previewSlide, slideCount(content) - 1)
  const image = useCardImage(JSON.stringify([design, content, slide]), () =>
    problem ? Promise.resolve(null) : preview({ automationId: a._id, design, content, slide }),
  )
  const fetchSuggestions = (first: boolean) =>
    suggestThemes({ id: a._id })
      .then((themes) => {
        setDesign((current) => ({ ...current, themes }))
        setPreviewTheme(Math.min(1, themes.length - 1))
        setSuggested(
          first
            ? `To start you off: ${themes.length} themes from the playbook. Check the colours and keywords, then save, or discard them.`
            : `${themes.length} themes suggested from the playbook. Check the colours and keywords, then save, or discard them.`,
        )
      })
      .catch((reason: unknown) =>
        setSuggested(first ? null : errorText(reason, 'No suggestions came back. Try again.')),
      )
      .finally(() => setSuggesting(false))
  const runSuggest = () => {
    setSuggesting(true)
    setSuggested(null)
    void fetchSuggestions(false)
  }
  // A design never saved starts from suggestions, once per automation in this browser.
  const suggestFirst = useEffectEvent(() => {
    if (!suggestOnOpen) return
    try {
      window.localStorage.setItem(suggestedKey(a._id), '1')
    } catch {
      // Without storage the tab may suggest again next time, which is harmless.
    }
    void fetchSuggestions(true)
  })
  useEffect(() => suggestFirst(), [])
  const setTheme = (i: number, next: CardTheme) =>
    setDesign({ ...design, themes: design.themes.map((t, j) => (j === i ? next : t)) })

  const uploadLogo = async (file: File) => {
    setUploading(true)
    setMessage(null)
    try {
      if (!['image/png', 'image/jpeg'].includes(file.type))
        throw new Error('Use a PNG or JPEG logo.')
      if (file.size > 1_000_000) throw new Error('Use a logo under 1 MB.')
      const url = await uploadUrl({ id: a._id })
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': file.type },
        body: file,
      })
      if (!response.ok) throw new Error('The logo did not upload. Try again.')
      const { storageId } = (await response.json()) as { storageId: Id<'_storage'> }
      setDesign({ ...design, logo: storageId })
      setLogoSrc(URL.createObjectURL(file))
    } catch (reason) {
      setState('failed')
      setMessage(errorText(reason, 'The logo did not upload. Try again.'))
    } finally {
      setUploading(false)
    }
  }

  return (
    <section className="app-section card-designer">
      <p className="app-muted">
        Instagram posts go out under a card made from the story, and posts on other networks can
        carry it too. Design it once here: the text sizes itself to fit, and each story gets the
        theme that matches it.
      </p>
      {a.cardsAllowed ? null : (
        <p className="card-plan-note">
          Cards on real posts come with the paid plan.{' '}
          <Link to="/app/settings" hash="plan">
            Subscribe
          </Link>{' '}
          to post them. Designing them is free, and a dry run shows each story’s card.
        </p>
      )}
      <div className="card-designer-grid">
        <div className="app-form card-designer-form">
          <fieldset>
            <legend>Layout</legend>
            <ul className="app-choices">
              {CARD_LAYOUTS.map((layout) => (
                <li key={layout} data-checked={design.layout === layout}>
                  <label>
                    <input
                      type="radio"
                      name="card-layout"
                      checked={design.layout === layout}
                      onChange={() => setDesign({ ...design, layout })}
                    />
                    <span>{CARD_LAYOUT_NAMES[layout].name}</span>
                    <span className="app-muted">{CARD_LAYOUT_NAMES[layout].note}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <fieldset>
            <legend>Type and logo</legend>
            <label>
              <span>Font</span>
              <select
                value={design.font}
                onChange={(e) =>
                  setDesign({ ...design, font: e.target.value as CardDesign['font'] })
                }
              >
                {CARD_FONTS.map((font) => (
                  <option key={font} value={font}>
                    {CARD_FONT_NAMES[font]}
                  </option>
                ))}
              </select>
            </label>
            <label className="card-check">
              <input
                type="checkbox"
                checked={design.showSource}
                onChange={(e) => setDesign({ ...design, showSource: e.target.checked })}
              />
              <span>Name the source under the headline</span>
            </label>
            <label className="card-check">
              <input
                type="checkbox"
                checked={design.carousel ?? false}
                onChange={(e) => setDesign({ ...design, carousel: e.target.checked })}
              />
              <span>
                Make carousels: up to {MAX_FACT_SLIDES} slides of the story’s key facts after the
                headline
              </span>
            </label>
            <div className="card-logo">
              {logoSrc && design.logo ? (
                <img src={logoSrc} alt="Your logo" height={40} />
              ) : (
                <span className="app-muted">No logo.</span>
              )}
              <label className="app-gate-secondary card-logo-upload">
                <BusyLabel
                  busy={uploading}
                  idle={design.logo ? 'Replace logo' : 'Add a logo'}
                  working="Uploading"
                />
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  className="visually-hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) void uploadLogo(file)
                  }}
                />
              </label>
              {design.logo ? (
                <button
                  type="button"
                  className="app-link"
                  onClick={() => {
                    const { logo: _logo, ...rest } = design
                    setDesign(rest)
                    setLogoSrc(null)
                  }}
                >
                  Remove logo
                </button>
              ) : null}
            </div>
            <p className="app-muted">A PNG with a transparent background works best, under 1 MB.</p>
          </fieldset>
          <fieldset>
            <legend>Other networks</legend>
            <p className="app-muted">
              Instagram posts always carry the card. On other networks it takes the place of the
              link preview, and the story’s link goes in the post’s text. They get the headline card
              only; carousels are for Instagram.
            </p>
            {otherNetworks.length ? (
              otherNetworks.map((service) => (
                <label key={service} className="card-check">
                  <input
                    type="checkbox"
                    checked={design.networks?.includes(service) ?? false}
                    onChange={(e) => {
                      const rest = (design.networks ?? []).filter((n) => n !== service)
                      setDesign({
                        ...design,
                        networks: e.target.checked ? [...rest, service] : rest,
                      })
                    }}
                  />
                  <span>Add the card to {serviceName(service)} posts</span>
                </label>
              ))
            ) : (
              <p className="app-muted">This automation posts to no other networks.</p>
            )}
          </fieldset>
          <fieldset>
            <legend>Themes</legend>
            <p className="app-muted">
              Colours that change with the story, such as one per team. Keywords pick a theme
              outright; otherwise the writer picks the one whose description fits, or the default.
            </p>
            <div className="app-form-row">
              <button
                type="button"
                className="app-gate-secondary"
                disabled={suggesting}
                onClick={runSuggest}
              >
                <BusyLabel
                  busy={suggesting}
                  idle="Suggest themes from the playbook"
                  working="Suggesting themes"
                />
              </button>
            </div>
            {suggested ? (
              <p className="app-muted" role="status">
                {suggested}
              </p>
            ) : null}
            {design.themes.map((t, i) => (
              <ThemeEditor
                key={i}
                theme={t}
                index={i}
                count={design.themes.length}
                onChange={(next) => setTheme(i, next)}
                onRemove={() => {
                  setDesign({ ...design, themes: design.themes.filter((_, j) => j !== i) })
                  setPreviewTheme(0)
                }}
                onMakeDefault={() => {
                  const rest = design.themes.filter((_, j) => j !== i)
                  setDesign({ ...design, themes: [t, ...rest] })
                  setPreviewTheme(0)
                }}
              />
            ))}
            {design.themes.length < MAX_THEMES ? (
              <button
                type="button"
                className="app-gate-secondary"
                onClick={() => {
                  setDesign({ ...design, themes: [...design.themes, { ...NEW_THEME }] })
                  setPreviewTheme(design.themes.length)
                }}
              >
                Add a theme
              </button>
            ) : null}
          </fieldset>
        </div>
        <div className="card-designer-preview">
          <CardImage {...image} alt="A sample card in this design" />
          <div className="app-form">
            <div className="app-field app-segments" role="radiogroup" aria-label="Sample length">
              {SAMPLES.map((s, i) => (
                <label key={s.name} className="app-radio" data-checked={sample === i && !custom}>
                  <input
                    type="radio"
                    name="card-sample"
                    checked={sample === i && !custom}
                    onChange={() => {
                      setSample(i)
                      setCustom('')
                    }}
                  />{' '}
                  {s.name}
                </label>
              ))}
            </div>
            <label>
              <span>Try your own headline</span>
              <input
                value={custom}
                maxLength={LIMITS.headline}
                placeholder="Type a headline to see how it fits"
                onChange={(e) => setCustom(e.target.value)}
              />
            </label>
            {design.themes.length > 1 ? (
              <label>
                <span>Theme</span>
                <select
                  value={Math.min(previewTheme, design.themes.length - 1)}
                  onChange={(e) => setPreviewTheme(Number(e.target.value))}
                >
                  {design.themes.map((t, i) => (
                    <option key={i} value={i}>
                      {t.name || 'New theme'}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <SlidePicker
              name="card-sample-slide"
              count={slideCount(content)}
              slide={slide}
              onChange={setPreviewSlide}
            />
          </div>
        </div>
      </div>
      <div className="app-gate-actions card-designer-save">
        <button
          type="button"
          className="app-gate-primary"
          disabled={!dirty || Boolean(problem) || state === 'saving' || uploading}
          onClick={() => {
            setState('saving')
            setMessage(null)
            save({ id: a._id, design })
              .then(() => {
                setSaved(JSON.stringify(design))
                setState('saved')
              })
              .catch((reason: unknown) => {
                setState('failed')
                setMessage(errorText(reason, 'Not saved. Try again.'))
              })
          }}
        >
          <BusyLabel busy={state === 'saving'} idle="Save design" working="Saving" />
        </button>
        {dirty ? (
          <button
            type="button"
            className="app-gate-secondary"
            onClick={() => {
              setDesign(JSON.parse(saved) as CardDesign)
              setLogoSrc(a.cardLogoUrl)
              setState('idle')
              setMessage(null)
            }}
          >
            Discard changes
          </button>
        ) : null}
        <span className="app-muted" role="status">
          {problem && dirty
            ? problem
            : state === 'failed'
              ? message
              : state === 'saved' && !dirty
                ? 'Saved. New cards use it from the next run.'
                : ''}
        </span>
      </div>
    </section>
  )
}

type PostCard = {
  _id: Id<'posts'>
  service: string
  status: string
  card: Omit<CardContent, 'source'> | null
}

const CARD_EDITABLE = new Set(['dry', 'held', 'draft'])

const ALIGN_NAMES: Record<CardAlign, string> = { left: 'Left', center: 'Centre' }
const POSITION_NAMES: Record<CardPosition, string> = {
  top: 'Top',
  middle: 'Middle',
  bottom: 'Bottom',
}

/** A row of choices that reads as one control, like Left and Centre. */
function Segments<T extends string>({
  label,
  name,
  options,
  value,
  onChange,
}: {
  label: string
  name: string
  options: readonly T[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="card-edit-row">
      <span id={`${name}-label`}>{label}</span>
      <div className="app-field app-segments" role="radiogroup" aria-labelledby={`${name}-label`}>
        {options.map((option) => (
          <label key={option} className="app-radio" data-checked={value === option}>
            <input
              type="radio"
              name={name}
              checked={value === option}
              onChange={() => onChange(option)}
            />
            {option}
          </label>
        ))}
      </div>
    </div>
  )
}

/** The card a post carries, on the run page, editable until the post leaves. */
export function PostCardEditor({
  post,
  automationId,
}: {
  post: PostCard
  automationId: Id<'automations'>
}) {
  const automation = useQuery(api.automations.get, { id: automationId })
  const draw = useAction(api.buffer.cardPreview)
  const update = useAction(api.runs.updatePostCard)
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState(false)
  const initial = post.card ?? { headline: '' }
  const [card, setCard] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [slide, setSlide] = useState(0)
  const changed = JSON.stringify(card) !== JSON.stringify(initial)
  const facts = card.facts ?? []
  const count = 1 + facts.length
  const shownSlide = Math.min(slide, count - 1)
  const image = useCardImage(shown ? JSON.stringify([card, shownSlide]) : '', () =>
    shown
      ? draw({
          postId: post._id,
          card: card.headline.trim() ? card : undefined,
          slide: shownSlide,
        })
      : Promise.resolve(null),
  )
  const setFacts = (next: string[]) => setCard({ ...card, facts: next.length ? next : undefined })
  const design = automation?.cardDesign
  const style = card.style ?? {}
  const layout = style.layout ?? design?.layout
  const themes = design?.themes ?? []
  const editable = CARD_EDITABLE.has(post.status)
  const setStyle = (next: CardStyle) => setCard({ ...card, style: { ...style, ...next } })
  const size = style.size ?? 100
  if (!shown)
    return (
      <p className="app-story-actions">
        <span className="app-muted">
          {count > 1
            ? `Posted with a carousel of ${count} cards. `
            : 'Posted with a headline card. '}
        </span>
        <button type="button" className="app-link" onClick={() => setShown(true)}>
          Show the card
        </button>
      </p>
    )
  return (
    <div className="post-card" data-editing={open}>
      <div className="post-card-layout">
        <div className="post-card-preview">
          <CardImage
            {...image}
            alt={
              count > 1
                ? `Slide ${shownSlide + 1} of ${count} of the carousel posted with this caption`
                : 'The headline card posted with this caption'
            }
          />
          <SlidePicker
            name={`card-slide-${post._id}`}
            count={count}
            slide={shownSlide}
            onChange={setSlide}
          />
          {editable && !open ? (
            <button type="button" className="app-link" onClick={() => setOpen(true)}>
              Edit the card
            </button>
          ) : null}
        </div>
        {open ? (
          <div className="app-form post-card-controls">
            <label>
              <span>{layout === 'quote' ? 'Quote' : 'Headline'}</span>
              <textarea
                rows={4}
                value={card.headline}
                maxLength={LIMITS.headline}
                onChange={(e) => setCard({ ...card, headline: e.target.value })}
                onFocus={() => setSlide(0)}
              />
              <span className="app-muted">Press Enter to break a line where you want it.</span>
            </label>
            {layout === 'band' || layout === 'quote' ? (
              <label>
                <span>{layout === 'quote' ? 'Who said it' : 'Label'}</span>
                <input
                  value={card.label ?? ''}
                  maxLength={LIMITS.label}
                  onChange={(e) => setCard({ ...card, label: e.target.value || undefined })}
                />
              </label>
            ) : null}
            {layout === 'number' ? (
              <label>
                <span>Big number</span>
                <input
                  value={card.highlight ?? ''}
                  maxLength={LIMITS.highlight}
                  onChange={(e) => setCard({ ...card, highlight: e.target.value || undefined })}
                />
                {card.highlight ? null : (
                  <span className="app-muted">
                    Without one, this card uses the Headline layout.
                  </span>
                )}
              </label>
            ) : null}
            {post.service === 'instagram' && (design?.carousel || facts.length) ? (
              <fieldset className="card-facts">
                <legend>Fact slides</legend>
                {facts.map((fact, i) => (
                  <div key={i} className="card-fact">
                    <label>
                      <span>{`Slide ${i + 2}`}</span>
                      <textarea
                        rows={2}
                        value={fact}
                        maxLength={LIMITS.fact}
                        onFocus={() => setSlide(i + 1)}
                        onChange={(e) =>
                          setFacts(facts.map((f, j) => (j === i ? e.target.value : f)))
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="app-link"
                      onClick={() => {
                        setFacts(facts.filter((_, j) => j !== i))
                        setSlide(Math.min(shownSlide, facts.length - 1))
                      }}
                    >
                      {`Remove slide ${i + 2}`}
                    </button>
                  </div>
                ))}
                {facts.length < MAX_FACT_SLIDES ? (
                  <button
                    type="button"
                    className="app-gate-secondary"
                    onClick={() => {
                      setFacts([...facts, ''])
                      setSlide(facts.length + 1)
                    }}
                  >
                    Add a fact slide
                  </button>
                ) : null}
              </fieldset>
            ) : null}
            <label>
              <span>Layout</span>
              <select
                value={layout ?? 'headline'}
                onChange={(e) => setStyle({ layout: e.target.value as CardLayout })}
              >
                {CARD_LAYOUTS.map((l) => (
                  <option key={l} value={l}>
                    {CARD_LAYOUT_NAMES[l].name}
                    {l === design?.layout ? ' (the design’s)' : ''}
                  </option>
                ))}
              </select>
            </label>
            {themes.length > 1 ? (
              <label>
                <span>Theme</span>
                <select
                  value={card.theme ?? themes[0]!.name}
                  onChange={(e) => setCard({ ...card, theme: e.target.value })}
                >
                  {themes.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="card-edit-size">
              <span>
                Text size <output>{size === 100 ? 'Auto' : `${size}%`}</output>
              </span>
              <input
                type="range"
                min={CARD_SIZE.min}
                max={CARD_SIZE.max}
                step={CARD_SIZE.step}
                value={size}
                onChange={(e) => setStyle({ size: Number(e.target.value) })}
              />
              <span className="app-muted">
                Auto is the largest size that fits. Larger only grows text that has room.
              </span>
            </label>
            <Segments
              label="Align"
              name={`card-align-${post._id}`}
              options={CARD_ALIGNS.map((a) => ALIGN_NAMES[a])}
              value={ALIGN_NAMES[style.align ?? 'left']}
              onChange={(name) =>
                setStyle({ align: CARD_ALIGNS.find((a) => ALIGN_NAMES[a] === name) })
              }
            />
            <Segments
              label="Position"
              name={`card-position-${post._id}`}
              options={CARD_POSITIONS.map((p) => POSITION_NAMES[p])}
              value={POSITION_NAMES[style.position ?? 'bottom']}
              onChange={(name) =>
                setStyle({ position: CARD_POSITIONS.find((p) => POSITION_NAMES[p] === name) })
              }
            />
            <div className="app-gate-actions">
              <button
                type="button"
                className="app-gate-primary"
                disabled={!changed || busy || !card.headline.trim()}
                onClick={() => {
                  setBusy(true)
                  setError(null)
                  update({ postId: post._id, card })
                    .then(() => setOpen(false))
                    .catch((reason: unknown) =>
                      setError(errorText(reason, 'Not saved. Try again.')),
                    )
                    .finally(() => setBusy(false))
                }}
              >
                <BusyLabel
                  busy={busy}
                  idle={post.status === 'draft' ? 'Save and update Buffer' : 'Save card'}
                  working="Saving"
                />
              </button>
              <button
                type="button"
                className="app-gate-secondary"
                onClick={() => {
                  setCard(initial)
                  setOpen(false)
                  setError(null)
                }}
              >
                Cancel
              </button>
              {card.style ? (
                <button
                  type="button"
                  className="app-link"
                  onClick={() => setCard({ ...card, style: undefined })}
                >
                  Back to the design’s settings
                </button>
              ) : null}
            </div>
            {error ? (
              <p className="app-connection-error" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
