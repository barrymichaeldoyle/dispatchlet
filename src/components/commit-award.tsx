/** Buffer's announcement of the Buffer Commit winners, Dispatchlet among them. */
export const COMMIT_AWARD_URL = 'https://buffer.com/resources/buffer-commit-winners-2026/'

/** A trophy in the line style of Buffer Commit's own artwork. */
function TrophyIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7 3.5h10v5.5a5 5 0 0 1-10 0z" />
      <path d="M7 5.5H5a1.5 1.5 0 0 0-1.5 1.5v.5A3 3 0 0 0 6.5 10.5H7.3" />
      <path d="M17 5.5h2a1.5 1.5 0 0 1 1.5 1.5v.5a3 3 0 0 1-3 3h-.8" />
      <path d="M10.5 14v2.5c0 .8-.6 1.5-1.4 1.8L8 18.8v1.7h8v-1.7l-1.1-.5c-.8-.3-1.4-1-1.4-1.8V14" />
    </svg>
  )
}

/**
 * The award, in Buffer Commit's own colours and with its logo, so it reads as Buffer's prize rather
 * than our own claim. It links to Buffer's announcement so anyone can check it.
 */
export function CommitAward() {
  return (
    <a href={COMMIT_AWARD_URL} className="commit-award">
      <img
        className="commit-award-lockup"
        src="/buffer-commit-lockup.svg"
        alt="Buffer Commit"
        width="83"
        height="35"
      />
      <span className="commit-award-text">
        <span className="commit-award-icon">
          <TrophyIcon />
        </span>
        <span>
          <strong>Commit Award winner</strong>
          <span className="commit-award-detail">One of 16 apps Buffer picked</span>
        </span>
      </span>
    </a>
  )
}
