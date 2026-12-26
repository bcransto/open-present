import type { BrowserContext, Page } from '@playwright/test';
import { FOLDER } from '../../helpers/fake-google.ts';
import type { FakeGoogle } from '../../helpers/fake-google.ts';

/**
 * Google, as a page of the app meets it in the render tests: none of it is the real one.
 *
 * Three things of Google's are stood in for.
 *
 * - Drive's API. Every request the page makes of it is sent to the fake
 *   (`tests/helpers/fake-google.ts`), which answers as Drive does and refuses
 *   what Drive refuses.
 * - The sign-in page. The page is sent straight back signed in, as it is for a
 *   teacher already signed in to Google who has agreed before. What a teacher
 *   sees and does on Google's own page is not stood in for. A sign-in that
 *   asks for what Google would not give, or to come back where the client does
 *   not list, is not sent back at all.
 * - Google's window for choosing in Drive. The script the app fetches for it is
 *   replaced by one with the same names and no window: what would be chosen in
 *   it is said by the test, with `choose`. So the app's own code that builds
 *   the window, shows it and reads the choice is run, and Google's is not. A
 *   file chosen is from then on one the app may see, as Google says of a file
 *   chosen in its window, and as cannot be shown here to be so.
 *
 * Whatever the page does that the real Google is not known to take is written in `untrue`,
 * which a test must find empty at its end.
 */

const API = 'https://www.googleapis.com';
/** The one thing of the teacher's the app may ask Google for: the files opened with it, and no others. */
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
/** A client's ID, as Google makes them: the number of its Google Cloud project, a dash, and the rest. */
const A_CLIENT = /^(\d+)-[a-z0-9]+\.apps\.googleusercontent\.com$/;

/** What the app's own code asked Google's window to show. */
export interface WindowShown {
  title: string;
  token: string;
  key: string;
  appId: string;
  views: Array<{ viewId: string; set: Record<string, unknown> }>;
}

export interface StandIn {
  /** Each time the page went to Google to sign in: the address it went to. */
  readonly signIns: URL[];
  /**
   * What Google's sign-in does with the next page sent to it: signs it in, signs it in with a token Drive then
   * will not take, or sends it back refused, with Google's word for why.
   */
  signInGives: 'token' | 'dead-token' | { refused: string };
  /** Each time Google's window for choosing in Drive was shown. */
  readonly windows: WindowShown[];
  /**
   * What the teacher chooses in Google's window: a file's or a folder's id, or `null` to close it without choosing.
   * Given as a promise that never ends, it is a window that never says what was chosen in it.
   */
  choose: (shown: WindowShown) => string | null | Promise<string | null>;
  /** Whether the script for Google's window can be fetched. */
  windowFetched: boolean;
  /** What the page did that the real Google is not known to take. */
  readonly untrue: string[];
  /** How many answers from Drive's API have been handed to a page. A test that waits for one to come waits on this. */
  answered: number;
}

/** An address under Drive's API that is no part of it: asked by `settled`, and answered here with nothing. */
const SETTLED = `${API}/__settled`;

/**
 * Waits until a page has asked of Google whatever it was about to ask. A test that says "and then nothing more
 * happens" says it after this, by counting what the stand-ins were asked, not after some length of time.
 *
 * The page is made to ask the stand-in a question of its own, twice over, and to wait for the answers. Whatever
 * the page had already been handed is dealt with before its own later question is, and what that sets going is
 * asked of the stand-ins before they answer this.
 */
export async function settled(page: Page): Promise<void> {
  for (let round = 0; round < 2; round++) await page.evaluate((url) => fetch(url).then(() => undefined), SETTLED);
}

/** Google's script for its window, as much as the app uses, with the choosing handed to the test. */
const WINDOW_SCRIPT = `(() => {
  const setters = ['setParent', 'setIncludeFolders', 'setSelectFolderEnabled', 'setEnableDrives', 'setMimeTypes', 'setFileIds'];
  class DocsView {
    constructor(viewId) {
      this.viewId = viewId;
      this.set = {};
      for (const name of setters) this[name] = (value) => ((this.set[name] = value), this);
    }
  }
  class PickerBuilder {
    constructor() {
      this.shown = { title: '', token: '', key: '', appId: '', views: [] };
    }
    addView(view) { this.shown.views.push({ viewId: view.viewId, set: view.set }); return this; }
    setOAuthToken(token) { this.shown.token = token; return this; }
    setDeveloperKey(key) { this.shown.key = key; return this; }
    setAppId(id) { this.shown.appId = id; return this; }
    setTitle(title) { this.shown.title = title; return this; }
    setCallback(callback) { this.callback = callback; return this; }
    build() {
      const { shown, callback } = this;
      return {
        setVisible: (visible) => {
          if (!visible) return;
          // Google's own tells of the window being ready before it tells of a choice.
          callback({ action: 'loaded' });
          void window.__googleWindow(shown).then((chosen) => callback(chosen ? { action: 'picked', docs: [chosen] } : { action: 'cancel' }));
        },
        dispose: () => {},
      };
    }
  }
  window.gapi = {
    load: (name, how) => {
      if (name !== 'picker') return how.onerror();
      window.google = {
        ...window.google,
        picker: {
          PickerBuilder,
          DocsView,
          ViewId: { DOCS: 'all', FOLDERS: 'folders' },
          Action: { PICKED: 'picked', CANCEL: 'cancel' },
          Response: { ACTION: 'action', DOCUMENTS: 'docs' },
          Document: { ID: 'id', NAME: 'name' },
        },
      };
      how.callback();
    },
  };
})();`;

/**
 * Sends what the pages of a browser ask of Google to the stand-ins. Call before a page is opened.
 *
 * @param app the app's address, which is the one place the stand-in sign-in sends a page back to, as Google's sends it only where the client lists
 */
export async function throughFakeGoogle(context: BrowserContext, google: FakeGoogle, app: string): Promise<StandIn> {
  const standIn: StandIn = { signIns: [], signInGives: 'token', windows: [], choose: () => null, windowFetched: true, untrue: [], answered: 0 };

  await context.route(`${API}/**`, async (route) => {
    const request = route.request();
    const origin = request.headers()['origin'] ?? '*';
    const cors = {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': 'DELETE,GET,HEAD,OPTIONS,PATCH,POST,PUT',
      // That a page may send a folder's resource key is taken from Google's guide to making files, which says to: no guide speaks of browsers.
      'access-control-allow-headers': 'authorization,content-type,x-upload-content-type,x-upload-content-length,x-goog-drive-resource-keys',
      'access-control-expose-headers': 'date,location',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (request.url() === SETTLED) return route.fulfill({ status: 204, headers: cors });
    const headers = { ...request.headers() };
    delete headers['host'];
    const body = request.postDataBuffer();
    let answer: Response;
    try {
      answer = await fetch(request.url().replace(API, google.endpoints.drive), { method: request.method(), headers, body: body ? new Uint8Array(body) : undefined, redirect: 'manual' });
    } catch {
      return route.abort('connectionfailed');
    }
    const given: Record<string, string> = { ...cors };
    answer.headers.forEach((value, key) => {
      // The address to send an upload to is the fake's, and is Google's as the page sees it.
      given[key] = key === 'location' ? value.replace(google.endpoints.drive, API) : value;
    });
    delete given['content-length'];
    await route.fulfill({ status: answer.status, headers: given, body: Buffer.from(await answer.arrayBuffer()) });
    standIn.answered += 1;
  });

  // The project of the client that last signed in. A file chosen in Google's window is the app's to see only when the window is given that project.
  let project = '';
  await context.route('https://accounts.google.com/**', async (route) => {
    const asked = new URL(route.request().url());
    const query = asked.searchParams;
    const back = query.get('redirect_uri') ?? '';
    standIn.signIns.push(asked);
    if (A_CLIENT.test(query.get('client_id') ?? '')) project = A_CLIENT.exec(query.get('client_id')!)![1]!;
    const wrong =
      query.get('scope') !== SCOPE ? `the scope ${query.get('scope')}`
      : !A_CLIENT.test(query.get('client_id') ?? '') ? `the client ${query.get('client_id')}`
      : query.get('response_type') !== 'token' ? `the response type ${query.get('response_type')}`
      : back !== app ? `to come back to ${back}`
      : null;
    if (wrong) {
      standIn.untrue.push(`The sign-in asked for ${wrong}.`);
      return route.fulfill({ status: 400, contentType: 'text/plain', body: 'Error 400' });
    }
    const gives = standIn.signInGives;
    const state = query.get('state') ?? '';
    const answer =
      typeof gives === 'object'
        ? new URLSearchParams({ error: gives.refused, state })
        : new URLSearchParams({ access_token: gives === 'token' ? google.accessToken() : 'a-token-drive-will-not-take', token_type: 'Bearer', expires_in: '3600', state });
    await route.fulfill({ status: 302, headers: { location: `${back}#${answer}` } });
  });

  await context.route('https://apis.google.com/**', (route) =>
    standIn.windowFetched ? route.fulfill({ status: 200, contentType: 'text/javascript', body: WINDOW_SCRIPT }) : route.abort('connectionfailed'),
  );
  await context.exposeBinding('__googleWindow', async (_source, shown: WindowShown) => {
    standIn.windows.push(shown);
    // What Google's window does with a token that has run out, or with no key, is not known here, so nothing is chosen in it.
    const unknown = !google.takes(shown.token) ? 'a token Google would not take' : shown.key === '' ? 'no key' : shown.appId !== project ? 'another project than the one signed in to' : null;
    if (unknown) {
      standIn.untrue.push(`Google’s window was shown with ${unknown}.`);
      return null;
    }
    const id = await standIn.choose(shown);
    if (id === null) return null;
    const file = google.files.get(id);
    const offered = shown.views.some(({ viewId, set }) => {
      const only = typeof set.setFileIds === 'string' ? set.setFileIds.split(',') : null;
      if (only) return only.includes(id);
      const isFolder = file?.mimeType === FOLDER;
      // A view of folders offers folders alone. A view of everything offers a folder only to be looked into.
      return viewId === 'folders' ? isFolder && set.setSelectFolderEnabled === true : !isFolder;
    });
    if (!file || file.trashed || !offered) {
      standIn.untrue.push(`The test chose ${id} in Google’s window, which did not offer it.`);
      return null;
    }
    // Choosing it in Google's window is what lets the app see it.
    file.visible = true;
    return { id: file.id, name: file.name };
  });
  return standIn;
}
