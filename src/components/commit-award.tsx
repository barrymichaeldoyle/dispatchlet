/** Buffer's announcement of the Buffer Commit winners, Dispatchlet among them. */
export const COMMIT_AWARD_URL = 'https://buffer.com/resources/buffer-commit-winners-2026/'

/** A rosette, drawn in the same stroke as the site's other line icons. */
function AwardIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="9" r="6" />
      <path d="M8.5 13.9 7 22l5-3 5 3-1.5-8.1" />
    </svg>
  )
}

/** The award, linked to Buffer's own announcement so anyone can check it. */
export function CommitAward() {
  return (
    <a href={COMMIT_AWARD_URL} className="commit-award">
      <span className="commit-award-icon">
        <AwardIcon />
      </span>
      <span>
        <strong>Buffer Commit Award winner</strong>
        <span className="commit-award-detail">
          {' '}
          · one of 16 apps picked in Buffer’s first API contest
        </span>
      </span>
    </a>
  )
}
