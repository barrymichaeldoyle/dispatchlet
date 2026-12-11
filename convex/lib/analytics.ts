/** Opaque account identity shared by browser and server; never an email or display name. */
export const analyticsId = (userId: string) => `account:${userId}`
