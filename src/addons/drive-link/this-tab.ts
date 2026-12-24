import type { Tab } from './tab';

/** The tab the app is in. */
export const thisTab: Tab = {
  kept: {
    getItem: (key) => sessionStorage.getItem(key),
    setItem: (key, value) => sessionStorage.setItem(key, value),
    removeItem: (key) => sessionStorage.removeItem(key),
  },
  forgetShared: (key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      // Without the browser's storage there is nothing of it to take away.
    }
  },
  address: () => location,
  leaveFor: (url) => location.assign(url),
  showAddress: (pathOnward) => history.replaceState(history.state, '', pathOnward),
  confirm: (question) => window.confirm(question),
  ask: (question, offered) => window.prompt(question, offered),
  nonce: () => crypto.randomUUID(),
  now: () => Date.now(),
};
