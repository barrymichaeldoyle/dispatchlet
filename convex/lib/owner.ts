/** Whether this is the owner's account: the address in OWNER_EMAIL, or the alert address. */
export function isOwner(email: string | undefined | null): boolean {
  const owner = (
    process.env.OWNER_EMAIL ??
    process.env.ALERT_EMAIL ??
    'barry@dispatchlet.com'
  ).toLowerCase()
  return Boolean(email) && email!.toLowerCase() === owner
}
