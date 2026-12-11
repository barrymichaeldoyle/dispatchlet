import { Avatar } from './nav-icons'

export function SidebarIdentity({
  name,
  email,
  image,
  hideEmail,
}: {
  name: string | null
  email: string | null
  image: string | null
  hideEmail: boolean
}) {
  const displayName = hideEmail
    ? name && !name.includes('@')
      ? name
      : 'Your account'
    : (name ?? email ?? 'Signed in with Buffer')
  return (
    <div className="app-side-who">
      <Avatar src={image} size={36}>
        <span className="app-avatar-initial" aria-hidden="true">
          {displayName.trim().charAt(0).toUpperCase()}
        </span>
      </Avatar>
      <div className="app-side-who-text">
        <span className="app-side-name">{displayName}</span>
        {!hideEmail && name && email ? (
          <span className="app-side-small" title={email}>
            {email}
          </span>
        ) : null}
      </div>
    </div>
  )
}
