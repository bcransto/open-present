/**
 * What Google knows the app by, for signing in to Drive.
 *
 * The client is "OpenPresent", in the school's Google Cloud project. Its ID is
 * not a secret: it says which app is asking, and Google only sends a sign-in
 * back to the addresses the client lists.
 */

export const CLIENT_ID = '416243307203-3j9h11sn2qh4et7rngfr47liqjfg9cae.apps.googleusercontent.com';

/** Drive files' names and folders, and never what is in them. */
export const SCOPE = 'https://www.googleapis.com/auth/drive.metadata.readonly';

/** The school's Google domain, so that Google offers its accounts first. Only they can sign in to the client. */
export const DOMAIN = 'carlisle.k12.ma.us';
