/**
 * What Google knows the app by, for signing in to Drive.
 *
 * The client is "OpenPresent", in the school's Google Cloud project. Its ID is
 * not a secret: it says which app is asking, and Google only sends a sign-in
 * back to the addresses the client lists.
 */

export const CLIENT_ID = '416243307203-3j9h11sn2qh4et7rngfr47liqjfg9cae.apps.googleusercontent.com';

/**
 * The files the teacher opens with OpenPresent from Drive, to read and to save, and no others.
 * Drive gives that only to the app it lists under Open with, so this client and the Drive
 * app's settings have to be in the same Google Cloud project.
 */
export const SCOPE = 'https://www.googleapis.com/auth/drive.file';

/** The school's Google domain, so that Google offers its accounts first. Only they can sign in to the client. */
export const DOMAIN = 'carlisle.k12.ma.us';

/**
 * The Google Cloud project's number, which the window for choosing in Drive is given: a file chosen
 * there is then one the app may open. It is the number the client's ID starts with.
 */
export const PROJECT_NUMBER = '416243307203';

/**
 * The key for Google's window for choosing in Drive. It is not a secret either: it works only from
 * the app's own address, and only for that window.
 */
export const API_KEY = 'AIzaSyCn-VbhbotQf_PiZMnGcVk_apVlMmgU9FU';
