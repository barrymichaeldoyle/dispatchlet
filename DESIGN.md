---
name: Dispatchlet
description: A research agent for Buffer that finds, judges and writes posts, set on an editor's desk of paper, hairlines and pine.
colors:
  paper: '#f4f4f1'
  ink: '#1a1a1a'
  muted: '#6a6a66'
  rule: '#dad9d3'
  pine: '#0f6e56'
  tint: '#e3f0eb'
  on-pine: '#f4f4f1'
  card: '#ffffff'
  danger: '#a8261c'
  on-danger: '#ffffff'
  paper-dark: '#121614'
  ink-dark: '#ecefec'
  muted-dark: '#98a29d'
  rule-dark: '#28302c'
  pine-dark: '#5cc9a8'
  tint-dark: '#16302a'
  on-pine-dark: '#121614'
  card-dark: '#1a201d'
  danger-dark: '#ff8a7f'
  on-danger-dark: '#121614'
typography:
  display:
    fontFamily: 'Schibsted Grotesk, system-ui, sans-serif'
    fontSize: 'clamp(38px, 4.5vw, 56px)'
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: '-0.035em'
  display-sm:
    fontFamily: 'Schibsted Grotesk, system-ui, sans-serif'
    fontSize: 'clamp(32px, 4vw, 44px)'
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: '-0.03em'
  section:
    fontFamily: 'Schibsted Grotesk, system-ui, sans-serif'
    fontSize: 'clamp(26px, 3vw, 34px)'
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: '-0.025em'
  title:
    fontFamily: 'Schibsted Grotesk, system-ui, sans-serif'
    fontSize: '20px'
    fontWeight: 500
  body:
    fontFamily: 'Schibsted Grotesk, system-ui, sans-serif'
    fontSize: '17px'
    fontWeight: 400
    lineHeight: 1.65
  ui:
    fontFamily: 'Schibsted Grotesk, system-ui, sans-serif'
    fontSize: '15px'
    fontWeight: 500
    lineHeight: 1.5
  small:
    fontFamily: 'Schibsted Grotesk, system-ui, sans-serif'
    fontSize: '14px'
    fontWeight: 400
    lineHeight: 1.4
  caption:
    fontFamily: 'Schibsted Grotesk, system-ui, sans-serif'
    fontSize: '12px'
    fontWeight: 400
    lineHeight: 1.6
rounded:
  none: '0px'
  full: '50%'
  control: '8px'
  card: '12px'
spacing:
  gutter: '1px'
  xs: '8px'
  sm: '12px'
  md: '24px'
  lg: '32px'
  xl: '48px'
  section: '72px'
  section-lg: '96px'
components:
  button-primary:
    backgroundColor: '{colors.pine}'
    textColor: '{colors.on-pine}'
    typography: '{typography.ui}'
    rounded: '{rounded.none}'
    padding: '10px 20px'
    height: '44px'
  button-primary-hover:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.paper}'
  button-secondary:
    backgroundColor: 'transparent'
    textColor: '{colors.ink}'
    typography: '{typography.ui}'
    rounded: '{rounded.none}'
    padding: '0 18px'
    height: '44px'
  button-secondary-hover:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.paper}'
  button-closing:
    backgroundColor: '{colors.pine}'
    textColor: '{colors.on-pine}'
    typography: '{typography.body}'
    rounded: '{rounded.none}'
    padding: '0 24px 0 10px'
    height: '56px'
  award-credential:
    backgroundColor: '#18211d'
    textColor: '#b9c3bd'
    typography: '{typography.small}'
    rounded: '{rounded.none}'
    padding: '10px 18px 10px 14px'
  board-column:
    backgroundColor: '{colors.paper}'
    rounded: '{rounded.none}'
    padding: '14px 14px 18px'
  story-card:
    backgroundColor: '{colors.card}'
    textColor: '{colors.ink}'
    typography: '{typography.small}'
    rounded: '{rounded.none}'
    padding: '10px 12px 11px'
  story-card-skipped:
    backgroundColor: 'transparent'
    textColor: '{colors.muted}'
  channel-chip:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.ink}'
    typography: '{typography.caption}'
    rounded: '{rounded.none}'
    padding: '2px 7px 2px 5px'
  post-preview:
    backgroundColor: '{colors.card}'
    textColor: '{colors.ink}'
    typography: '{typography.small}'
    rounded: '{rounded.none}'
    padding: '8px 12px 9px'
  plan-featured:
    backgroundColor: '{colors.card}'
    rounded: '{rounded.none}'
    padding: '20px 24px 24px'
---

# Design System: Dispatchlet

## Overview

**Creative North Star: "The Editor's Desk"**

Dispatchlet's world is a working desk where one run's stories are sorted in public. Paper ground, hairline rules, white cards laid on it, a single pine ink for what made it through and a danger red that strikes out what didn't, with the reason written underneath. The agent's judgement is the hero, so the system shows the work (found, skipped, written, in Buffer) rather than claiming it.

The page reads as one ruled document, not a stack of floating panels. Sections are separated by 1px rules and space; the few boxed things are objects that exist elsewhere (a story, a post, a plan, a credential). Edges are square on the public site. Type is a single grotesk at medium weight, tightened as it grows. Motion is authored once per surface and always resolves to a final frame that stands on its own.

It refuses the split hero of copy beside a product screenshot, soft rounded SaaS cards with ambient shadows, gradient accents, and decorative motion that carries no information.

**Key Characteristics:**

- Paper, ink and one pine accent; danger red only for a skip and its reason.
- Hairline rules (1px) do the structural work; columns join with 1px gutters showing the rule colour.
- Square edges on every public-site box and button; the only curves are full circles (avatars, icon wells, radio dots).
- One face, Schibsted Grotesk, at 400 and 500; display at -0.035em.
- One authored entrance per surface, ease-out-expo, with the final frame shown without JavaScript or with reduced motion.
- Light and dark themes are full peers, switched by system preference or `data-theme`.

## Colors

A near-neutral paper palette with one green ink; colour carries meaning (kept, in Buffer, skipped) and never decoration.

### Primary

- **Pine** (#0f6e56; dark #5cc9a8): the one accent. Primary buttons, links, focus rings, the wordmark's mark and "let", the In Buffer count, draft card borders and labels, the featured plan's border, the FAQ disclosure marker.
- **Pine Tint** (#e3f0eb; dark #16302a): the quiet fill behind pine content: selected and hovered launch panels.
- **On Pine** (#f4f4f1; dark #121614): text and icons on pine fills.

### Tertiary

- **Danger Red** (#a8261c; dark #ff8a7f): the strike line through a skipped story and the skip reason under it. Also destructive actions in the app. Never a highlight or a badge colour.

### Neutral

- **Paper** (#f4f4f1; dark #121614): page ground and board columns.
- **Card White** (#ffffff; dark #1a201d): story cards, post previews, the featured plan.
- **Ink** (#1a1a1a; dark #ecefec): text, the secondary button's border, the top rule of the pricing row, and the hover fill of every button.
- **Muted** (#6a6a66; dark #98a29d): secondary text, column labels, captions, struck stories, FAQ answers.
- **Rule** (#dad9d3; dark #28302c): every hairline, border and board gutter.

### Named Rules

**The One Ink Rule.** Pine is the only accent. If something new needs emphasis, it earns pine or it earns ink; no second hue enters the public site.

**The Strike Is Red Rule.** Danger red appears only where a story was judged out: the 1.5px strike through its title and the reason beneath it. A skipped card itself goes transparent and muted, so the red line is the only loud thing on it.

**The Ink Hover Rule.** Every button, primary or secondary, inverts to an ink fill with paper text on hover (150ms). Hover never introduces a new colour.

## Typography

**Display, Body and UI Font:** Schibsted Grotesk (self-hosted variable woff2, weights 400 to 600, Latin subset), falling back to system-ui. One family for everything; hierarchy comes from size, weight 500 and negative tracking. Tabular figures are applied only where numbers line up (`.tabular`, board counts), because they widen punctuation in this face.

The wordmark is not set in type: it is one outlined drawing of Schibsted Grotesk 600, "Dispatch" in ink and "let" in pine, led by the pine mark (a D whose counter is a hole, so the page shows through in both themes). Heights are 23, 29 and 64px, and an inline variant hangs on the text baseline.

### Hierarchy

- **Display** (500, clamp(38px, 4.5vw, 56px), 1.1, -0.035em, max 28ch): the landing headline only.
- **Display Small** (500, clamp(32px, 4vw, 44px), 1.1, -0.03em): the closing headline and plan prices.
- **Section** (500, clamp(26px, 3vw, 34px), 1.15, -0.025em): every landing section heading, one size for all.
- **Title** (20px; 22 to 24px for the large variant): step and panel titles.
- **Body** (400, 17px, 1.65, 46 to 64ch): ledes and reading prose.
- **UI** (500, 15px): buttons, nav, FAQ questions.
- **Small** (14px, 1.4 to 1.7): cards, board labels, notices, FAQ answers.
- **Caption** (12px): card sources, channel chips, footer.

### Named Rules

**The Medium Weight Rule.** Headings sit at 500, never 700. Weight 600 is reserved for the wordmark drawing and tiny avatar initials.

**The Balanced Break Rule.** Headings use `text-wrap: balance`; prose uses `text-wrap: pretty`. Both are set globally; don't fight them with manual breaks.

## Layout

A single centred column, max 1160px with 32px side padding (16px under 380px); reading pages narrow to 720px. The landing hero is a two-column grid (message spanning, then lede at left and actions at right in a 320 to 420px column, aligned to the bottom). Sections stack with a 1px rule on top and generous vertical padding (40px FAQ, 72px pricing, 96px origin, 112 to 120px closing). Two-part sections (origin, FAQ) use a 1fr / 2fr grid with a 48px gap.

The board is a four-column grid with 1px gaps over the rule colour, so the gutters are the rules. Under 760px it becomes a sideways scroller at 78% per column with scroll snap, the next column showing at the edge.

Breakpoints in use: 380px, 480px, 680px, 760px, 900px (nav hides).

The header is sticky, paper-filled, with a bottom rule, 64px tall; anchors scroll-pad by 72px to land below it.

## Elevation & Depth

Flat by default. Depth comes from tonal layering (white card on paper) and hairline borders, not shadows.

**Shadow Vocabulary:**

- **Paper lift** (`0 1px 2px rgb(0 0 0 / 0.05)`): under post previews and story rows in the demo; just enough to separate a card from paper.
- **Dialog** (`0 18px 48px rgb(0 0 0 / 0.18)`): the demo dialog over the page.
- **Focus** (`outline: 2px solid pine; outline-offset: 2px`): global `:focus-visible`.

### Named Rules

**The Hairline Rule.** Structure is drawn with 1px rule lines. If a section needs separating, add a rule and space, not a box or a shadow.

## Shapes

Square on the public site: buttons, inputs, summaries, cards, the board, plans and the award credential all have zero radius (buttons, inputs and summaries reset to `border-radius: 0` globally). The only curves are full circles: post avatars, the closing button's icon well, the demo's launch icon.

The signed-in app departs from this, on three steps:

- `--radius-card` (12px): posts, dialogs and the boxed cards (the side bar's invite and feedback cards, the plan offer, a feedback reply's history row).
- `--radius-control` (8px): buttons, inputs, selects, snippets and the settings index's chips.
- `--radius-small` (6px): status badges (scheduled, posted, failed, a story's decision, a run's status, optional) and anything nested inside a control, such as a segment or the copy button on a snippet.

Marks under 12px (a meter bar, a focus ring, a day in the week strip, a colour swatch) keep their own 2 to 4px. Full circles stay for dots, counts and avatars. No pills.

## Components

### Buttons

Square, solid and decisive; each inverts to ink on hover.

- **Primary** (`.landing-start`, header start): pine fill, on-pine text, UI type, 44px min height, 10px 20px padding (40px tall and 0 14px in the header). Hover: ink fill, paper text, 150ms.
- **Secondary** (`.landing-demo-link`): transparent with a 1px ink border, ink text, a pine play icon, 44px, 0 18px. Hover: ink fill, paper text, icon turns paper.
- **Closing** (`.landing-closing-start`): the primary at 56px with body type, led by a 36px circular on-pine icon well; hover inverts both.
- **Text actions** (`.landing-closing-demo`, `.hero-board-replay`): pine, underlined at a 3 to 4px offset, 44px hit area where standalone.

In the app, a button that cannot be pressed yet (`:disabled`): the primary keeps its pine fill at 40% opacity, so it still reads as the way forward; a secondary turns to a rule outline with muted text. A primary disabled because it is working keeps its full look and changes only its label.

### Award Credential (signature)

The one place the page leaves its own palette on purpose (`.commit-award`). It is a small piece of Buffer Commit's identity, so it reads as Buffer's prize and not as Dispatchlet's claim, and it looks the same in light and dark. It has Commit's dark ground (#18211d), a white hairline at 22% and Buffer's own Commit lockup (`public/buffer-commit-lockup.svg`, copied unchanged from buffer.com) behind a hairline divider. A gold trophy (#f5cf7a) is drawn in the line style of Commit's artwork, with "Commit Award winner" in white 500 and the detail in #b9c3bd. On hover the border turns Commit mint (#b0ec9c). It links to Buffer's announcement so the claim can be checked. Buffer's contest terms ask entrants not to suggest Dispatchlet is a Buffer product, so keep "Not a Buffer product" in the footer.

### The Board (signature)

One run on four ruled columns: Found, Skipped, Written, In Buffer.

- **Frame:** a label strip (rule border, no bottom edge, muted small text) above a 4-column grid with 1px rule gutters and a 1px rule border. Columns are paper with 14px 14px 18px padding.
- **Column head:** muted small 500 label at left, tabular count in ink at right; the In Buffer count is pine.
- **Story card:** card white, 1px rule border, square, 10px 12px 11px, small type at 1.4, caption source underneath, text clamped to four lines.
- **Struck state** (a found story later skipped): text goes muted and a 1.5px danger line draws across the title at 58% height.
- **Skipped state:** transparent fill, muted text, title already struck, the reason in danger red beneath.
- **Draft state:** pine border, pine label.
- **Channel chips:** neutral (paper fill, rule border, ink label, caption type, square). The network's logo in its official colour carries the meaning: LinkedIn #0a66c2, Facebook #0866ff, Bluesky #1185fe, Mastodon #6364ff, Instagram's gradient, and X and Threads in ink. These colours live on `.brand-mark[data-brand]` and apply wherever a channel mark appears.
- **Foot:** right-aligned small text with the skip reason in danger and a pine replay link.

### Post Preview

Posts look like posts: a card-white panel on a 1px rule with the paper-lift shadow, square, 8px 12px 9px. A head row with a 28px circular pine avatar (on-pine initials), author name 13px 600 and handle 12px muted, a character count and the channel icon at right; body text at small size, line breaks preserved. On the landing page one real post sits at max 440px with a muted caption under it.

### Pricing Row

Three ways to pay in one ruled row: a 1px ink rule across the top, 1px rule dividers between plans, no boxes except the featured plan, which takes a 1px pine border and card fill. Prices are Display Small; the unit sits under it in muted body at weight 400. Under 760px the plans stack with rules between them.

### FAQ

Native `<details>` rows separated by 1px rules. Summary in UI type, 16px vertical padding, pine disclosure marker, pine on hover. Answers in muted small type at 1.7, max 64ch, sliding open by height (360ms ease-out-expo) where the browser can animate to auto, simply opening elsewhere.

### Navigation

Sticky header: wordmark at left, section links in UI type (ink, pine with underline on hover, 44px targets) that hide under 900px, then a square segmented theme toggle with one moving highlight, and the sign-in or start button.

## Do's and Don'ts

### Do:

- **Do** separate sections with a 1px rule (#dad9d3 / #28302c) and vertical space.
- **Do** keep every public-site box and button square; use circles only for avatars and icon wells.
- **Do** use pine (#0f6e56 / #5cc9a8) as the only accent, and invert buttons to ink with paper text on hover.
- **Do** reserve danger red (#a8261c / #ff8a7f) for a skip's strike line and its reason, and for destructive actions.
- **Do** set headings in Schibsted Grotesk 500 with negative tracking (-0.035em display, -0.03em display small, -0.025em section).
- **Do** give each surface at most one authored entrance, eased with cubic-bezier(0.16, 1, 0.3, 1), that runs once and ends on a frame identical to what the server renders.
- **Do** render the final frame when JavaScript is off or `prefers-reduced-motion: reduce` is set, and drop transitions under reduced motion.
- **Do** keep interactive targets at least 44px tall.
- **Do** define every colour for both themes and test both.

### Don't:

- **Don't** add rounded corners, pill buttons or soft cards to the landing, docs, blog or legal pages.
- **Don't** introduce a second accent hue, gradients, or tinted section backgrounds.
- **Don't** add ambient or offset shadows beyond the paper lift and the dialog shadow.
- **Don't** use bold (700) headings or a second typeface for display.
- **Don't** put copy beside a product screenshot in a split hero.
- **Don't** animate on scroll beyond the one entrance, loop motion, or hide content that only JavaScript reveals.
- **Don't** set eyebrows or kicker labels above headings; the award credential is a linked proof, not a label.
