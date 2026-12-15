/**
 * Google's own window for choosing a file or a folder in Drive, shown over the app.
 *
 * Choosing a file there is also what lets the app read and save it: the token is for
 * the files the teacher has opened with OpenPresent, and a file chosen here is one.
 *
 * The window is Google's, fetched from Google when it is first wanted and not before.
 */

import { API_KEY, PROJECT_NUMBER } from './google';

const SCRIPT = 'https://apis.google.com/js/api.js';
const FOLDER = 'application/vnd.google-apps.folder';

/** What was chosen. */
export interface Chosen {
  id: string;
  name: string;
}

/** The window could not be shown, for a reason worth telling the teacher. `message` is fit to show. */
export class PickerError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'PickerError';
  }
}

// As much of Google's picker as is used here.
interface View {
  setParent(id: string): View;
  setIncludeFolders(included: boolean): View;
  setSelectFolderEnabled(enabled: boolean): View;
  setEnableDrives(enabled: boolean): View;
  setMimeTypes(types: string): View;
  setFileIds(ids: string): View;
  setLabel?(label: string): View;
}
interface Builder {
  addView(view: View): Builder;
  setOAuthToken(token: string): Builder;
  setDeveloperKey(key: string): Builder;
  setAppId(id: string): Builder;
  setTitle(title: string): Builder;
  setCallback(callback: (data: Record<string, unknown>) => void): Builder;
  build(): { setVisible(visible: boolean): void; dispose?(): void };
}
interface PickerApi {
  PickerBuilder: new () => Builder;
  DocsView: new (viewId?: string) => View;
  ViewId: { DOCS: string; FOLDERS: string };
  Action: { PICKED: string; CANCEL: string };
  Response: { ACTION: string; DOCUMENTS: string };
  Document: { ID: string; NAME: string };
}
type WithGoogle = { gapi?: { load(name: string, loaded: { callback(): void; onerror(): void; timeout: number; ontimeout(): void }): void }; google?: { picker?: PickerApi } };

let fetched: Promise<PickerApi> | null = null;

/** Fetches Google's picker, once. A fetch that fails is tried again the next time. */
function pickerApi(): Promise<PickerApi> {
  const here = window as unknown as WithGoogle;
  const failed = (): PickerError => new PickerError('Google’s window for choosing in Drive could not be fetched. Check the network, and try again.');
  fetched ??= new Promise<PickerApi>((resolve, reject) => {
    const loadPicker = (): void => {
      const done = (): void => (here.google?.picker ? resolve(here.google.picker) : reject(failed()));
      if (!here.gapi) reject(failed());
      else here.gapi.load('picker', { callback: done, onerror: () => reject(failed()), timeout: 15000, ontimeout: () => reject(failed()) });
    };
    if (here.gapi) return loadPicker();
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.onload = loadPicker;
    script.onerror = () => {
      script.remove();
      reject(failed());
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    fetched = null;
    throw error;
  });
  return fetched;
}

/** Shows the window with these views, and resolves to what was chosen, or `null` if it was closed without a choice. */
async function choose(token: string, title: string, views: (api: PickerApi) => View[]): Promise<Chosen | null> {
  const api = await pickerApi();
  return new Promise<Chosen | null>((resolve, reject) => {
    try {
      let builder = new api.PickerBuilder().setOAuthToken(token).setDeveloperKey(API_KEY).setAppId(PROJECT_NUMBER).setTitle(title);
      for (const view of views(api)) builder = builder.addView(view);
      const picker = builder
        .setCallback((data) => {
          const action = data[api.Response.ACTION];
          if (action !== api.Action.PICKED && action !== api.Action.CANCEL) return;
          picker.setVisible(false);
          picker.dispose?.();
          const first = action === api.Action.PICKED ? (data[api.Response.DOCUMENTS] as Record<string, unknown>[] | undefined)?.[0] : undefined;
          const id = first?.[api.Document.ID];
          const name = first?.[api.Document.NAME];
          resolve(typeof id === 'string' ? { id, name: typeof name === 'string' ? name : '' } : null);
        })
        .build();
      picker.setVisible(true);
    } catch (error) {
      reject(new PickerError('Google’s window for choosing in Drive could not be shown.', error));
    }
  });
}

/**
 * Asks the teacher to choose a lesson in Drive.
 *
 * @param token a token for the teacher's Drive, which must not have run out
 * @param only a file's ID, to show that file and no other: for a link to a lesson the app may not open until it is chosen
 */
export function chooseLesson(token: string, only?: string): Promise<Chosen | null> {
  return choose(token, only ? 'Choose the lesson to open it' : 'Open a lesson from Google Drive', (api) =>
    only
      ? [new api.DocsView(api.ViewId.DOCS).setFileIds(only)]
      : [
          new api.DocsView(api.ViewId.DOCS).setParent('root').setIncludeFolders(true),
          new api.DocsView(api.ViewId.DOCS).setEnableDrives(true).setIncludeFolders(true),
        ],
  );
}

/** Asks the teacher to choose a folder in Drive, to save a lesson in. */
export function chooseFolder(token: string, fileName: string): Promise<Chosen | null> {
  const folders = (api: PickerApi): View => new api.DocsView(api.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes(FOLDER);
  return choose(token, `Choose a folder for “${fileName}”`, (api) => [folders(api).setParent('root'), folders(api).setEnableDrives(true)]);
}
